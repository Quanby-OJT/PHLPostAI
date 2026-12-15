"""Send the end-to-end question set through one arm of the PHLPost RAG service (task 3.2).

An arm is an embedder (openai | bge-m3-padded) plus a translate setting (on | off). The RAG service
for that arm is started by the user (see docs/e2e-run-guide-windows.md); this module only talks HTTP
to it, writes one JSONL record per question and run, and refuses to continue when the service reports
a different setup than the arm declares (embedder, translate switch, profile, cache, rerank, model).

Standard library only, so the script runs in any Python 3.12+ on the user's machine.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import time
import urllib.error
import urllib.request
from dataclasses import dataclass, field
from pathlib import Path

from .common import LANGUAGES, canonical_hash, chunk_id, load_json

EMBEDDER_MODELS = {"openai": "text-embedding-3-large", "bge-m3-padded": "BAAI/bge-m3+pad1536"}
PILOT_QUOTA = {"en": 2, "fil": 2, "ceb": 3, "ilo": 3}  # ceb and ilo are the weakest languages
SERVICE_PERMISSIONS = ["eval.runs.execute"]


class RunError(RuntimeError):
    pass


class SetupError(RunError):
    """The service runs a different setup than the arm declares: stop, record nothing."""


class ServiceError(RunError):
    """One request failed: recorded on that question, the run goes on."""


# ---------------------------------------------------------------- arms

@dataclass(frozen=True)
class Arm:
    embedder: str
    translate: bool

    def __post_init__(self):
        if self.embedder not in EMBEDDER_MODELS:
            raise ValueError(f"embedder must be one of {sorted(EMBEDDER_MODELS)}")

    @property
    def id(self) -> str:
        return f"{self.embedder}__{'translated' if self.translate else 'untranslated'}"

    @property
    def embedding_model(self) -> str:
        return EMBEDDER_MODELS[self.embedder]


@dataclass
class Expect:
    """What every response must confirm, else the run stops."""
    arm: Arm
    model: str = "gpt-4o-mini"
    rag_profile: str = "baseline"
    top_k: int | None = None  # recorded from the first response when None
    seen: dict = field(default_factory=dict)

    def check(self, trace: dict, retrieve_only: bool, answer_model: str | None) -> None:
        problems = []
        if trace.get("embeddingModel") != self.arm.embedding_model:
            problems.append(f"embedding model {trace.get('embeddingModel')!r}, arm says {self.arm.embedding_model!r}")
        if retrieve_only:
            if self.arm.translate:
                problems.append("retrieval-only runs never translate; use an untranslated arm")
        else:
            if trace.get("translateQuery") is not self.arm.translate:
                problems.append(f"translate switch is {trace.get('translateQuery')!r}, arm says {self.arm.translate!r}")
            if trace.get("ragProfile") != self.rag_profile:
                problems.append(f"profile {trace.get('ragProfile')!r}, expected {self.rag_profile!r}")
            if trace.get("cacheEnabled") is not False:
                problems.append("the response cache is on; set CACHE_ENABLED=false")
            if trace.get("rerankEnabled") is not False:
                problems.append("reranking is on; this eval keeps it off")
            if answer_model is not None and answer_model != self.model:
                problems.append(f"answered by {answer_model!r}, expected the pinned {self.model!r}")
        k = trace.get("retrievalTopK")
        if self.top_k is None:
            self.top_k = k
        elif k != self.top_k:
            problems.append(f"top-k changed from {self.top_k} to {k}")
        if problems:
            raise SetupError("; ".join(problems))
        self.seen = {k: trace.get(k) for k in ("ragProfile", "ragMode", "retrievalTopK", "cacheEnabled",
                                              "rerankEnabled", "embeddingModel", "translateQuery")}


# ---------------------------------------------------------------- service client

def mint_token(secret: str, ttl: int = 600, now: float | None = None) -> str:
    """HS256 service JWT the RAG service accepts (sub, exp, permissions, actorType)."""
    def b64(b: bytes) -> bytes:
        return base64.urlsafe_b64encode(b).rstrip(b"=")
    t = int(now if now is not None else time.time())
    header = b64(json.dumps({"alg": "HS256", "typ": "JWT"}, separators=(",", ":")).encode())
    body = b64(json.dumps({"sub": "e2e-eval", "exp": t + ttl, "iat": t, "permissions": SERVICE_PERMISSIONS,
                           "actorType": "service"}, separators=(",", ":")).encode())
    sig = b64(hmac.new(secret.encode(), header + b"." + body, hashlib.sha256).digest())
    return b".".join([header, body, sig]).decode()


class Service:
    def __init__(self, base_url: str, secret: str, timeout: float = 120.0):
        self.base, self.secret, self.timeout = base_url.rstrip("/"), secret, timeout

    def post(self, path: str, payload: dict) -> dict:
        req = urllib.request.Request(
            self.base + path, data=json.dumps(payload).encode(), method="POST",
            headers={"content-type": "application/json", "authorization": f"Bearer {mint_token(self.secret)}"})
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as r:
                return json.loads(r.read())
        except urllib.error.HTTPError as e:
            raise ServiceError(f"{path}: HTTP {e.code}: {e.read()[:300].decode(errors='replace')}") from e
        except (urllib.error.URLError, TimeoutError) as e:
            raise ServiceError(f"{path}: {e}") from e


# ---------------------------------------------------------------- questions and pilot

def load_questions(path: Path) -> dict:
    qset = load_json(path)
    if canonical_hash(qset["questions"]) != qset["content_hash"]:
        raise RunError(f"{path}: content_hash does not match the questions; rebuild the file")
    return qset


def select_pilot(questions: list[dict], quota: dict[str, int] = PILOT_QUOTA) -> list[str]:
    """Deterministic pilot ids: per language the questions with the smallest sha256(id) first."""
    picked = []
    for lang in LANGUAGES:
        pool = sorted((q for q in questions if q["language"] == lang),
                      key=lambda q: hashlib.sha256(q["id"].encode()).hexdigest())
        picked += [q["id"] for q in pool[: quota.get(lang, 0)]]
    return picked


# app/reply_language.py RETRIEVAL_HINTS: the customer path appends this to every postal-id retrieval query
# (after translation, if any). /retrieve does not know the reply rules, so retrieval-only runs add it here.
POSTAL_ID_HINT = "Postal ID application requirements"


def retrieval_only_query(q: dict) -> str:
    """The query the chat path sends to retrieval when translation is off."""
    return f"{q['question']} ({POSTAL_ID_HINT})" if q["use_case"] == "postal-id" else q["question"]


def chat_payload(q: dict) -> dict:
    """The request the customer path sends: reply and query language, Postal ID reply rules, no persistence."""
    payload = {"query": q["question"], "persist": False, "freshEvaluation": True,
               "language": q["language"], "queryLanguage": q["language"]}
    if q["use_case"] == "postal-id":
        payload["replyRules"] = "postal-id"
    return payload


# ---------------------------------------------------------------- records

def read_records(path: Path) -> dict[str, dict]:
    """Latest line per question id (a later line replaces an earlier error)."""
    out: dict[str, dict] = {}
    if Path(path).exists():
        for line in Path(path).read_text(encoding="utf-8").splitlines():
            if line.strip():
                r = json.loads(line)
                out[r["question_id"]] = r
    return out


def build_record(q: dict, resp: dict, *, arm: Arm, run_id: str, mode: str, by_text: dict[str, str],
                 snapshot_hash: str, question_hash: str, latency_s: float) -> dict:
    trace = resp.get("evalTrace") or {}
    if mode == "retrieve":
        chunks = [{"id": c.get("contentHash"), "score": c.get("score")} for c in resp.get("chunks", [])]
    else:
        chunks = [{"id": by_text.get(chunk_id(c.get("content", ""))), "score": c.get("similarity")}
                  for c in resp.get("retrievedChunks", [])]
    ids = [c["id"] for c in chunks]
    expected = q["expected_chunk_ids"]
    rec = {
        "record_id": f"{arm.id}:{run_id}:{q['id']}", "arm": arm.id, "embedder": arm.embedder,
        "translate": arm.translate, "padded": arm.embedder == "bge-m3-padded", "run_id": run_id, "mode": mode,
        "question_id": q["id"], "language": q["language"], "use_case": q["use_case"], "question": q["question"],
        "expected_chunk_ids": expected, "retrieved_chunk_ids": ids, "retrieved_scores": [c["score"] for c in chunks],
        "unknown_retrieved": sum(1 for i in ids if i is None),
        "source_in_context": any(e in ids for e in expected),
        "source_rank": next((i + 1 for i, x in enumerate(ids) if x in expected), None),
        "retrieval_query": trace.get("retrievalQuery") if mode == "chat" else retrieval_only_query(q),
        "chunk_snapshot_hash": snapshot_hash, "question_set_hash": question_hash,
        "latency_s": round(latency_s, 3), "error": None,
    }
    if mode == "chat":
        rec.update({
            "answer": resp.get("answer"), "is_idk": bool(resp.get("isIDontKnow")), "degraded": bool(resp.get("degraded")),
            "confidence": resp.get("confidence"), "retrieval_score": resp.get("retrievalScore"),
            "model": resp.get("model"), "provider": resp.get("provider"), "token_usage": resp.get("tokenUsage"),
            "translation_applied": trace.get("translationApplied"), "translation_usage": trace.get("translationUsage"),
            "translation_model": trace.get("translationModel"),
            "citations": [c.get("chunkId") for c in resp.get("citations", [])],
        })
    return rec


def run_arm(*, service: Service, arm: Arm, questions: dict, chunks: dict, corpus_stamp: dict, out_dir: Path,
            run_id: str, mode: str = "chat", only_ids: list[str] | None = None, expect: Expect | None = None,
            progress=print) -> Path:
    """Write <out_dir>/<arm>/<run_id>-<mode>.jsonl, resuming where an earlier call stopped."""
    if mode not in ("chat", "retrieve"):
        raise ValueError("mode must be chat or retrieve")
    if corpus_stamp.get("chunk_snapshot_hash") != chunks["snapshot_hash"]:
        raise RunError("the loaded corpus is not this chunk snapshot")
    if corpus_stamp.get("embedding_model") != arm.embedding_model:
        raise RunError(f"the corpus was embedded with {corpus_stamp.get('embedding_model')!r}, not {arm.embedding_model!r}")
    if questions["chunk_snapshot_hash"] != chunks["snapshot_hash"]:
        raise RunError("the question set was built for a different chunk snapshot")
    expect = expect or Expect(arm)
    by_text = {chunk_id(c["text"]): c["id"] for c in chunks["chunks"]}
    qs = [q for q in questions["questions"] if only_ids is None or q["id"] in only_ids]
    if only_ids is not None and len(qs) != len(set(only_ids)):
        raise RunError("some requested question ids are not in the question set")
    arm_dir = Path(out_dir) / arm.id
    arm_dir.mkdir(parents=True, exist_ok=True)
    path = arm_dir / f"{run_id}-{mode}.jsonl"
    qmap = {q["id"]: q for q in questions["questions"]}
    # a retrieval-only record counts only if it was made with the query this version sends (older ones are redone)
    done = {k for k, r in read_records(path).items() if not r.get("error")
            and (mode == "chat" or r.get("retrieval_query") == retrieval_only_query(qmap[k]))}
    qhash = questions["content_hash"]
    with path.open("a", encoding="utf-8") as fh:
        for i, q in enumerate(qs, 1):
            if q["id"] in done:
                continue
            t0 = time.time()
            try:
                if mode == "chat":
                    resp = service.post("/internal/chat", chat_payload(q))
                else:
                    resp = service.post("/internal/retrieve", {"query": retrieval_only_query(q)})
                expect.check(resp.get("evalTrace") or {}, mode == "retrieve", resp.get("model"))
                rec = build_record(q, resp, arm=arm, run_id=run_id, mode=mode, by_text=by_text,
                                   snapshot_hash=chunks["snapshot_hash"], question_hash=qhash,
                                   latency_s=time.time() - t0)
            except ServiceError as e:
                rec = {"record_id": f"{arm.id}:{run_id}:{q['id']}", "arm": arm.id, "run_id": run_id, "mode": mode,
                       "question_id": q["id"], "language": q["language"], "error": str(e)[:500]}
            fh.write(json.dumps(rec, ensure_ascii=False) + "\n")
            fh.flush()
            progress(f"[{arm.id} {run_id} {mode}] {i}/{len(qs)} {q['id']}" + (f"  ERROR {rec['error']}" if rec["error"] else ""))
    meta = {"arm": arm.id, "embedder": arm.embedder, "embedding_model": arm.embedding_model, "translate": arm.translate,
            "padded": arm.embedder == "bge-m3-padded", "pinned_model": expect.model, "service_setup": expect.seen,
            "corpus": corpus_stamp, "chunk_snapshot_hash": chunks["snapshot_hash"], "question_set_hash": qhash,
            "question_set_version": questions["version"], "questions_in_run": len(qs),
            "provisional_notice": questions["provisional_notice"]}
    (arm_dir / "arm.json").write_text(json.dumps(meta, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return path
