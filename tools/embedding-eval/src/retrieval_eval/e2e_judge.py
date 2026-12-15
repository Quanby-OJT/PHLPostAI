"""Blind judging export and judgment import for the end-to-end embedder comparison (tasks 4.1, 4.2).

The export holds, per answer record, only what a judge needs: question, reference answer, source chunk,
the numbered context the assistant saw, and the answer. No field names the embedder, the translate setting,
the run or the record; scores and token counts are left out because their scales differ per embedder.
Items are shuffled and numbered after shuffling. A private key file maps items back to records.
About 10% of the records are exported a second time, under a new item id, to measure judging consistency.
"""
from __future__ import annotations

import hashlib
import json
import math
import random
import re
from pathlib import Path

from .common import PROJECT_ROOT, canonical_hash, chunk_id, load_json
from .e2e_cost import load_arm

RUBRIC_PATH = PROJECT_ROOT / "docs" / "e2e-judging-rubric.md"
DUPLICATE_SHARE = 0.10          # at least this share of records is exported twice
FIELDS = ("grounded", "behaviour_correct", "language_correct")
ITEM_KEYS = ("item_id", "language", "code_switched", "question", "expected_behaviour", "reference_answer",
             "reference_language", "source_chunks", "context", "answer")
JUDGMENT_KEYS = {"item_id", "grounded", "behaviour_correct", "language_correct", "score", "note"}
REQUIRED_KEYS = JUDGMENT_KEYS - {"note"}
MAX_NOTE = 300
_LEAK = re.compile(r"openai|bge|embedding|padded", re.I)


JUDGE_INSTRUCTIONS = """# How to judge this folder

You are the judge. Work only inside this folder.

1. Read RUBRIC.md completely.
2. For each items-NNN.jsonl, read the items one by one and write judgments-NNN.jsonl next to it:
   one JSON object per line, exactly the keys in RUBRIC.md, for every item and nothing else.
3. Judge each item on what it shows (question, reference answer, source chunk, numbered context, answer).
   Do not try to work out how an answer was produced, and do not open any file outside this folder.
4. Some items are repeats of others on purpose. Judge each on its own and do not look for the twin.
5. When all files are done, count the lines: judgments must equal items, file by file.

Then the project owner imports the judgments with `python scripts/e2e_judge.py import --runs <runs> <this folder>`.
"""


class JudgeError(ValueError):
    pass


def passes(j: dict) -> bool:
    return all(j[f] is True for f in FIELDS)


# ---------------------------------------------------------------- records

def collect_chat_records(runs_dir: Path) -> dict[str, dict]:
    """Every chat record (any arm, any run) under the runs folder, keyed by record_id. Errors are kept."""
    out = {}
    for arm_dir in sorted(p for p in Path(runs_dir).iterdir() if p.is_dir() and (p / "arm.json").exists()):
        arm = load_arm(runs_dir, arm_dir.name)
        for (run_id, mode), recs in arm["runs"].items():
            if mode == "chat":
                for r in recs.values():
                    out[r["record_id"]] = r
    return out


def answer_sha(r: dict) -> str:
    return hashlib.sha256((r.get("answer") or "").encode("utf-8")).hexdigest()


def _item(item_id: str, rec: dict, q: dict, chunks: dict[str, dict]) -> dict:
    def ch(cid):
        c = chunks.get(cid)
        return {"title": c["title"], "text": c["text"], "language": c["language"]} if c else {"title": "", "text": "(unknown chunk)", "language": ""}
    return {
        "item_id": item_id, "language": q["language"], "code_switched": bool(q.get("code_switched")),
        "question": q["question"], "expected_behaviour": q["expected_behaviour"],
        "reference_answer": q["reference_answer"], "reference_language": q.get("reference_language", "en"),
        "source_chunks": [ch(c) for c in q["expected_chunk_ids"]],
        "context": [{"n": i + 1, **ch(c)} for i, c in enumerate(rec["retrieved_chunk_ids"])],
        "answer": rec["answer"],
    }


def export_items(runs_dir: Path, out_dir: Path, questions: dict, chunks: dict, *, rule_hash: str,
                 seed: int = 20261211, batch_size: int = 40, judge_runs: list[str] | None = None) -> dict:
    """Write <out_dir>/judge/items-NNN.jsonl (+ RUBRIC.md) and <out_dir>/private/key.json."""
    recs = {k: r for k, r in collect_chat_records(runs_dir).items() if not r.get("error")
            and (judge_runs is None or r["run_id"] in judge_runs)}
    if not recs:
        raise JudgeError("no answer records to export")
    qmap = {q["id"]: q for q in questions["questions"]}
    cmap = {c["id"]: c for c in chunks["chunks"]}
    for r in recs.values():
        if r["question_id"] not in qmap:
            raise JudgeError(f"record {r['record_id']} is for a question that is not in the question set")
        if r.get("question_set_hash") != questions["content_hash"] or r.get("chunk_snapshot_hash") != chunks["snapshot_hash"]:
            raise JudgeError(f"record {r['record_id']} was made for a different question set or chunk snapshot")
    rng = random.Random(seed)
    ids = sorted(recs)
    n_dup = math.ceil(DUPLICATE_SHARE * len(ids))
    dups = set(rng.sample(ids, n_dup))
    entries = [(rid, False) for rid in ids] + [(rid, True) for rid in sorted(dups)]
    rng.shuffle(entries)
    items, key_items, warnings = [], {}, []
    for i, (rid, is_dup) in enumerate(entries, 1):
        item_id = f"item-{i:04d}"
        it = _item(item_id, recs[rid], qmap[recs[rid]["question_id"]], cmap)
        assert tuple(it) == ITEM_KEYS
        if _LEAK.search(it["answer"] or ""):
            warnings.append(f"{item_id}: the answer text mentions a word that could reveal the setup")
        items.append(it)
        key_items[item_id] = {"record_id": rid, "second_pass": is_dup, "answer_sha": answer_sha(recs[rid])}
    out_dir = Path(out_dir)
    jdir, pdir = out_dir / "judge", out_dir / "private"
    jdir.mkdir(parents=True, exist_ok=True)
    pdir.mkdir(parents=True, exist_ok=True)
    for old in jdir.glob("items-*.jsonl"):
        old.unlink()
    files = []
    for b in range(0, len(items), batch_size):
        f = jdir / f"items-{b // batch_size + 1:03d}.jsonl"
        f.write_text("".join(json.dumps(x, ensure_ascii=False) + "\n" for x in items[b:b + batch_size]), encoding="utf-8")
        files.append(f.name)
    (jdir / "RUBRIC.md").write_text(RUBRIC_PATH.read_text(encoding="utf-8"), encoding="utf-8")
    (jdir / "JUDGE-INSTRUCTIONS.md").write_text(JUDGE_INSTRUCTIONS, encoding="utf-8")
    key = {"version": 1, "seed": seed, "rule_hash": rule_hash, "question_set_hash": questions["content_hash"],
           "chunk_snapshot_hash": chunks["snapshot_hash"], "records": len(ids), "second_pass_items": n_dup,
           "judge_runs": sorted(judge_runs) if judge_runs else None,
           "items": key_items, "files": files,
           "note": "PRIVATE. Maps item ids to records and arms. The judge must not read this file."}
    (pdir / "key.json").write_text(json.dumps(key, indent=2) + "\n", encoding="utf-8")
    return {"items": len(items), "records": len(ids), "second_pass": n_dup, "files": files, "warnings": warnings,
            "key": str(pdir / "key.json")}


# ---------------------------------------------------------------- judgments

def validate_judgment(j, line: str) -> list[str]:
    if not isinstance(j, dict):
        return [f"{line}: not a JSON object"]
    errs = []
    extra, missing = set(j) - JUDGMENT_KEYS, REQUIRED_KEYS - set(j)
    if extra:
        errs.append(f"{line}: unknown key(s) {sorted(extra)}")
    if missing:
        errs.append(f"{line}: missing key(s) {sorted(missing)}")
    if not isinstance(j.get("item_id"), str):
        errs.append(f"{line}: item_id must be a string")
    for f in FIELDS:
        if f in j and not isinstance(j[f], bool):
            errs.append(f"{line}: {f} must be true or false")
    s = j.get("score")
    if "score" in j and (isinstance(s, bool) or not isinstance(s, (int, float)) or not 0 <= s <= 1 or s != s):
        errs.append(f"{line}: score must be a number from 0 to 1")
    n = j.get("note")
    if n is not None and (not isinstance(n, str) or len(n) > MAX_NOTE):
        errs.append(f"{line}: note must be text of at most {MAX_NOTE} characters")
    return errs


def read_judgment_files(paths: list[Path]) -> tuple[dict[str, dict], list[str]]:
    files: list[Path] = []
    for p in paths:
        p = Path(p)
        files += sorted(p.glob("*.jsonl")) if p.is_dir() else [p]
    out, errs = {}, []
    for f in files:
        for n, line in enumerate(f.read_text(encoding="utf-8").splitlines(), 1):
            if not line.strip():
                continue
            where = f"{f.name}:{n}"
            try:
                j = json.loads(line)
            except json.JSONDecodeError as e:
                errs.append(f"{where}: not valid JSON ({e.msg})")
                continue
            e = validate_judgment(j, where)
            errs += e
            if not e:
                if j["item_id"] in out:
                    errs.append(f"{where}: item {j['item_id']} is judged more than once")
                out[j["item_id"]] = j
    if not files:
        errs.append("no judgment files found")
    return out, errs


def import_judgments(judging_dir: Path, paths: list[Path]) -> dict:
    """Validate judgment files against the key and merge them into <judging_dir>/judgments.json."""
    key = load_json(Path(judging_dir) / "private" / "key.json")
    found, errs = read_judgment_files(paths)
    for item_id in found:
        if item_id not in key["items"]:
            errs.append(f"{item_id}: not an item of this export")
    if errs:
        raise JudgeError("judgments rejected, nothing imported:\n  " + "\n  ".join(errs[:40])
                         + (f"\n  ... and {len(errs) - 40} more" if len(errs) > 40 else ""))
    store_path = Path(judging_dir) / "judgments.json"
    store = load_json(store_path) if store_path.exists() else {"version": 1, "primary": {}, "second": {}}
    for item_id, j in found.items():
        meta = key["items"][item_id]
        slot = store["second" if meta["second_pass"] else "primary"]
        slot[meta["record_id"]] = {k: j[k] for k in (*FIELDS, "score")} | ({"note": j["note"]} if j.get("note") else {})
    store_path.write_text(json.dumps(store, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    missing = sorted(i for i, m in key["items"].items()
                     if m["record_id"] not in store["second" if m["second_pass"] else "primary"])
    return {"imported": len(found), "missing": missing, "total": len(key["items"])}


def load_judging(judging_dir: Path) -> tuple[dict, dict]:
    d = Path(judging_dir)
    if not (d / "private" / "key.json").exists():
        raise JudgeError(f"{d}: no private/key.json; run the export first")
    store = load_json(d / "judgments.json") if (d / "judgments.json").exists() else {"primary": {}, "second": {}}
    return load_json(d / "private" / "key.json"), store


def agreement(store: dict) -> dict:
    """Agreement between the first and second pass on the records that were judged twice."""
    pairs = [(store["primary"][r], j) for r, j in store["second"].items() if r in store["primary"]]
    n = len(pairs)
    if not n:
        return {"n": 0}
    out = {"n": n, "pass": sum(passes(a) == passes(b) for a, b in pairs) / n,
           "mean_score_gap": sum(abs(a["score"] - b["score"]) for a, b in pairs) / n}
    for f in FIELDS:
        out[f] = sum(a[f] == b[f] for a, b in pairs) / n
    return out


def key_fingerprint(key: dict) -> str:
    return canonical_hash({"items": key["items"], "rule_hash": key["rule_hash"]})[:12]
