"""Build the dataset from question drafts (task 2.4/2.5).

Drafts reference chunks by key; the build resolves keys to content-hash ids,
records each expected chunk's language, and marks every question `unreviewed`
unless the draft carries a complete review record.

When the chunk snapshot carries a version (snapshot 2 and later), the dataset
version becomes `<drafts version>+chunks.<snapshot version>`, e.g. `0.1.0+chunks.2`:
same questions and expected chunks, but a different corpus, so results on the two
are never confused. `content_hash` covers the questions only and therefore stays
equal; `chunk_snapshot_hash` tells the corpora apart.
"""
from __future__ import annotations

from pathlib import Path

import yaml

from .common import canonical_hash


def questions_hash(questions: list[dict]) -> str:
    return canonical_hash(questions)


def build_dataset(drafts_path: Path, snapshot: dict, previous: dict | None = None) -> dict:
    drafts = yaml.safe_load(Path(drafts_path).read_text(encoding="utf-8"))
    by_key = {c["key"]: c for c in snapshot["chunks"]}
    counters: dict[tuple[str, str], int] = {}
    questions = []
    for d in drafts["questions"]:
        lang, uc = d["language"], d["use_case"]
        counters[(lang, uc)] = counters.get((lang, uc), 0) + 1
        missing = [k for k in d["chunks"] if k not in by_key]
        if missing:
            raise KeyError(f"draft {d['question']!r} references unknown chunk keys {missing}")
        review = d.get("review") or {"status": "unreviewed"}
        questions.append({
            "id": d.get("id") or f"{lang}-{uc}-{counters[(lang, uc)]:03d}",
            "question": d["question"].strip(),
            "language": lang,
            "use_case": uc,
            "code_switched": bool(d.get("code_switched", False)),
            "expected_chunk_ids": [by_key[k]["id"] for k in d["chunks"]],
            "chunk_languages": [by_key[k]["language"] for k in d["chunks"]],
            "source": d.get("source", drafts.get("source", "unknown")),
            "review": review,
        })
    h = questions_hash(questions)
    version = str(drafts["version"])
    if snapshot.get("version"):
        version = f"{version}+chunks.{snapshot['version']}"
    if previous and previous.get("version") == version and previous.get("content_hash") != h:
        raise ValueError(
            f"questions changed but version is still {version!r}: bump `version` in {drafts_path}")
    return {"version": version, "content_hash": h,
            "chunk_snapshot_hash": snapshot["snapshot_hash"], "questions": questions}
