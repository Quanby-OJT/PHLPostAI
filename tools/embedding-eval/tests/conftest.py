import copy

import pytest

from retrieval_eval.common import LANGUAGES, USE_CASES, canonical_hash, chunk_id
from retrieval_eval.dataset import questions_hash


def make_snapshot():
    chunks = []
    for lang in LANGUAGES:
        for uc in USE_CASES:
            text = f"Synthetic {uc} article written in {lang}."
            chunks.append({"id": chunk_id(text), "key": f"{uc}.{lang}", "language": lang,
                           "use_case": uc, "title": uc, "text": text})
    return {"snapshot_hash": canonical_hash([{k: c[k] for k in ("id", "language", "text")} for c in chunks]),
            "source": "synthetic", "chunks": chunks}


def make_dataset(snapshot, per_language=32):
    by_key = {c["key"]: c for c in snapshot["chunks"]}
    qs = []
    for lang in LANGUAGES:
        for i in range(per_language):
            uc = USE_CASES[i % len(USE_CASES)]
            keys = [f"{uc}.en"] + ([f"{uc}.{lang}"] if lang != "en" else [])
            qs.append({"id": f"{lang}-{uc}-{i:03d}", "question": f"Question {i} about {uc} in {lang}?",
                       "language": lang, "use_case": uc, "code_switched": i == 0,
                       "expected_chunk_ids": [by_key[k]["id"] for k in keys],
                       "chunk_languages": [by_key[k]["language"] for k in keys],
                       "source": "test", "review": {"status": "unreviewed"}})
    return {"version": "test-1", "content_hash": questions_hash(qs),
            "chunk_snapshot_hash": snapshot["snapshot_hash"], "questions": qs}


def rehash(ds):
    ds["content_hash"] = questions_hash(ds["questions"])
    return ds


@pytest.fixture
def snapshot():
    return make_snapshot()


@pytest.fixture
def dataset(snapshot):
    return make_dataset(snapshot)
