"""Dataset validator (task 2.2).

Checks schema, coverage, expected chunks, personal-data patterns and the version
hash. Returns a list of human-readable errors; an empty list means valid.
"""
from __future__ import annotations

import re
from collections import Counter

import jsonschema

from .common import LANGUAGES, MIN_PER_LANGUAGE, USE_CASES, load_schema
from .dataset import questions_hash

# Personal-data patterns. Deliberately broad: a false positive costs a reword,
# a false negative leaks data.
PII_PATTERNS = {
    "email address": re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+"),
    "phone number": re.compile(
        r"(?:\+?63[\s-]?|\b0)9\d{2}[\s-]?\d{3}[\s-]?\d{4}\b"   # PH mobile
        r"|\(0\d{1,2}\)\s?\d{3,4}[\s-]?\d{4}"                  # PH landline (02) 1234 5678
        r"|\b\d{3}[\s-]\d{3,4}[\s-]\d{4}\b"),                  # generic grouped number
    "tracking number": re.compile(r"\b[A-Z]{2}\s?\d{3}\s?\d{3}\s?\d{3}\s?[A-Z]{2}\b"),  # UPU S10
    "long digit sequence": re.compile(r"\d{10,}"),
}


def find_pii(text: str) -> list[str]:
    return [name for name, pat in PII_PATTERNS.items() if pat.search(text)]


def _schema_errors(obj, schema_name: str, label: str) -> list[str]:
    validator = jsonschema.Draft202012Validator(load_schema(schema_name),
                                                format_checker=jsonschema.FormatChecker())
    return [f"{label} schema: {'/'.join(map(str, e.absolute_path)) or '<root>'}: {e.message}"
            for e in sorted(validator.iter_errors(obj), key=lambda e: list(map(str, e.absolute_path)))]


def validate_snapshot(snapshot: dict) -> list[str]:
    errors = _schema_errors(snapshot, "chunks.schema.json", "chunks")
    for c in snapshot.get("chunks", []):
        for kind in find_pii(c.get("text", "")):
            errors.append(f"personal data: chunk {c.get('key')} contains a {kind}")
    return errors


def validate_dataset(dataset: dict, snapshot: dict, min_per_language: int = MIN_PER_LANGUAGE) -> list[str]:
    errors = _schema_errors(dataset, "dataset.schema.json", "dataset")
    if errors:
        return errors  # structural problems make further checks unreliable
    qs = dataset["questions"]
    chunks = {c["id"]: c for c in snapshot["chunks"]}

    # ids
    for qid, n in Counter(q["id"] for q in qs).items():
        if n > 1:
            errors.append(f"duplicate question id {qid}")

    # coverage
    per_lang = Counter(q["language"] for q in qs)
    for lang in LANGUAGES:
        if per_lang[lang] < min_per_language:
            errors.append(f"coverage: {lang} has {per_lang[lang]} questions, needs {min_per_language}")
    cells = Counter((q["language"], q["use_case"]) for q in qs)
    for lang in LANGUAGES:
        for uc in USE_CASES:
            if cells[(lang, uc)] == 0:
                errors.append(f"coverage: no question for {lang} x {uc}")
    cs = Counter(q["language"] for q in qs if q["code_switched"])
    for lang in LANGUAGES:
        if cs[lang] == 0:
            errors.append(f"coverage: no code-switched question for {lang}")

    # expected chunks
    for q in qs:
        if not q["expected_chunk_ids"]:
            errors.append(f"{q['id']}: no expected chunk")
        if len(q["chunk_languages"]) != len(q["expected_chunk_ids"]):
            errors.append(f"{q['id']}: chunk_languages has {len(q['chunk_languages'])} entries "
                          f"for {len(q['expected_chunk_ids'])} expected chunks")
        for cid, lang in zip(q["expected_chunk_ids"], q["chunk_languages"]):
            if cid not in chunks:
                errors.append(f"{q['id']}: expected chunk {cid[:12]}… is not in the snapshot")
            elif chunks[cid].get("distractor"):
                errors.append(f"{q['id']}: expects distractor chunk {chunks[cid]['key']}; distractors must stay unexpected")
            elif chunks[cid]["language"] != lang:
                errors.append(f"{q['id']}: chunk {chunks[cid]['key']} is {chunks[cid]['language']}, "
                              f"recorded as {lang}")

    # personal data
    for q in qs:
        for kind in find_pii(q["question"]):
            errors.append(f"personal data: {q['id']} contains a {kind}")

    # version hash
    if dataset["chunk_snapshot_hash"] != snapshot["snapshot_hash"]:
        errors.append("hash: dataset was built against a different chunk snapshot")
    actual = questions_hash(qs)
    if dataset["content_hash"] != actual:
        errors.append(f"hash: content_hash is stale (recorded {dataset['content_hash'][:12]}…, "
                      f"actual {actual[:12]}…); rebuild and bump the version")
    return errors
