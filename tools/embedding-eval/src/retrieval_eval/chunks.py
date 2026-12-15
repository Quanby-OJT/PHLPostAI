"""Build the chunk snapshot from a knowledge source file (task 2.3).

The source is YAML: a list of articles, each with sections. Every section becomes
one chunk whose id is the sha256 of its normalized text, so ids are stable across
builds and match the content-hash keying used by the PHLPost golden set.

Several sources can be combined into one snapshot (add-reranker-eval task 1.1):
version 2 is knowledge.yaml plus distractors.yaml. A source with `distractor: true`
marks its chunks as distractors; no question may expect them. A snapshot built
with a `version` records it; version 1 (data/chunks.json) has none, so its file
and hash stay exactly as they were.
"""
from __future__ import annotations

from pathlib import Path

import yaml

from .common import canonical_hash, chunk_id, normalize_text


def build_snapshot(source_paths: Path | list[Path], version: str | None = None) -> dict:
    if isinstance(source_paths, (str, Path)):
        source_paths = [source_paths]
    chunks, origins = [], []
    for path in source_paths:
        src = yaml.safe_load(Path(path).read_text(encoding="utf-8"))
        origins.append(src.get("source", "synthetic"))
        distractor = bool(src.get("distractor", False))
        for article in src["articles"]:
            for section in article["sections"]:
                text = normalize_text(section["text"])
                chunk = {
                    "id": chunk_id(text),
                    "key": f'{article["key"]}.{section["key"]}' if section.get("key") else article["key"],
                    "language": section.get("language", article["language"]),
                    "use_case": article["use_case"],
                    "title": section.get("title", article.get("title", "")),
                    "text": text,
                }
                if distractor:
                    chunk["distractor"] = True
                chunks.append(chunk)
    chunks.sort(key=lambda c: c["key"])
    keys = [c["key"] for c in chunks]
    dup = {k for k in keys if keys.count(k) > 1}
    if dup:
        raise ValueError(f"duplicate chunk keys: {sorted(dup)}")
    ids = [c["id"] for c in chunks]
    if len(set(ids)) != len(ids):
        raise ValueError("two chunks have identical text")
    snap = {
        "snapshot_hash": canonical_hash([{k: c[k] for k in ("id", "language", "text")} for c in chunks]),
        # one synthetic source makes the whole snapshot synthetic
        "source": "synthetic" if "synthetic" in origins else origins[0],
        "chunks": chunks,
    }
    if version is not None:
        snap = {"version": str(version), **snap}
    return snap
