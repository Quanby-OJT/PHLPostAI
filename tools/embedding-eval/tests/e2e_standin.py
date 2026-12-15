"""Stand-in answer records and a stand-in judge for the group 4 tests (no service, no model).

Answers start with OK or BAD (BAD may also be a wrong "I don't know" or a wrong language), and the stand-in
judge reads that marker from the exported item, which never names the arm.
"""
from __future__ import annotations

import json
from pathlib import Path

from retrieval_eval.common import DATA_DIR, load_json
from retrieval_eval.e2e_run import load_questions

CHUNKS = load_json(DATA_DIR / "v2" / "chunks.json")
QS = load_questions(DATA_DIR / "e2e" / "questions.json")
OTHER = [c["id"] for c in CHUNKS["chunks"] if c["id"] not in {e for q in QS["questions"] for e in q["expected_chunk_ids"]}][:4]
LANGS = ("en", "fil", "ceb", "ilo")


def indexed(questions=QS["questions"]):
    """(question, index within its language) in id order."""
    out = []
    for lang in LANGS:
        for i, q in enumerate(sorted((q for q in questions if q["language"] == lang), key=lambda q: q["id"])):
            out.append((q, i))
    return out


def _rec(arm, embedder, translate, run, mode, q, *, ok, src=True, idk=False, bad_lang=False, translated_ids=False):
    exp = q["expected_chunk_ids"]
    ids = (exp + OTHER[:2]) if src else OTHER[:3]
    if translated_ids:
        ids = OTHER[:1] + ids          # a different ordered list
    r = {"record_id": f"{arm}:{run}:{q['id']}", "arm": arm, "embedder": embedder, "translate": translate, "padded": embedder != "openai",
         "run_id": run, "mode": mode, "question_id": q["id"], "language": q["language"], "use_case": q["use_case"],
         "question": q["question"], "expected_chunk_ids": exp, "retrieved_chunk_ids": ids,
         "retrieved_scores": [0.9 - 0.1 * i for i in range(len(ids))], "unknown_retrieved": 0,
         "source_in_context": any(e in ids for e in exp), "source_rank": None,
         "retrieval_query": q["question"] if not translate or q["language"] == "en" else "ENGLISH: " + q["question"],
         "chunk_snapshot_hash": CHUNKS["snapshot_hash"], "question_set_hash": QS["content_hash"], "latency_s": 1.0, "error": None}
    if mode == "chat":
        text = "IDK. I do not know." if idk else ("OK " if ok else "BAD ") + ("LANG " if bad_lang else "") + "answer to " + q["id"]
        r.update({"answer": text, "is_idk": idk, "degraded": False, "confidence": 0.8, "retrieval_score": 0.8, "model": "gpt-4o-mini",
                  "provider": "openai", "token_usage": {"promptTokens": 800, "completionTokens": 30, "totalTokens": 830},
                  "translation_applied": bool(translate and q["language"] != "en"),
                  "translation_usage": None, "translation_model": None, "citations": []})
    return r


def _arm_meta(arm, embedder, translate, n, **kw):
    m = {"arm": arm, "embedder": embedder, "embedding_model": "x", "translate": translate, "padded": embedder != "openai",
         "pinned_model": "gpt-4o-mini", "service_setup": {"ragProfile": "baseline", "cache": False},
         "corpus": {}, "chunk_snapshot_hash": CHUNKS["snapshot_hash"], "question_set_hash": QS["content_hash"],
         "question_set_version": QS["version"], "questions_in_run": n}
    m.update(kw)
    return m


def write_arm(runs, embedder, translate, passfn, *, run_ids=("r1",), mode="chat", srcfn=None, idkfn=None, langfn=None,
              changedfn=None, only=None, meta=None):
    arm = f"{embedder}__{'translated' if translate else 'untranslated'}"
    d = Path(runs) / arm
    d.mkdir(parents=True, exist_ok=True)
    rows = [(q, i) for q, i in indexed() if only is None or q["id"] in only]
    for run in run_ids:
        lines = [json.dumps(_rec(arm, embedder, translate, run, mode, q,
                                 ok=passfn(embedder, q, i), src=(srcfn(embedder, q, i) if srcfn else True),
                                 idk=bool(idkfn and idkfn(embedder, q, i)), bad_lang=bool(langfn and langfn(embedder, q, i)),
                                 translated_ids=bool(changedfn and changedfn(embedder, q, i))), ensure_ascii=False) for q, i in rows]
        (d / f"{run}-{mode}.jsonl").write_text("\n".join(lines) + "\n", encoding="utf-8")
    (d / "arm.json").write_text(json.dumps(_arm_meta(arm, embedder, translate, len(rows), **(meta or {}))), encoding="utf-8")


def standin_judge(item: dict) -> dict:
    a = item["answer"]
    ok = a.startswith("OK")
    return {"item_id": item["item_id"], "grounded": ok or a.startswith("IDK"), "behaviour_correct": ok,
            "language_correct": "LANG" not in a, "score": 1.0 if ok else 0.0}


def judge_all(judging: Path, *, judge=standin_judge, skip=()):
    """Write judgments for every exported item the way a judge would, and return the file path."""
    out = []
    for f in sorted((Path(judging) / "judge").glob("items-*.jsonl")):
        for line in f.read_text(encoding="utf-8").splitlines():
            it = json.loads(line)
            if it["item_id"] not in skip:
                out.append(judge(it))
    p = Path(judging) / "judgments-in.jsonl"
    p.write_text("".join(json.dumps(j) + "\n" for j in out), encoding="utf-8")
    return p
