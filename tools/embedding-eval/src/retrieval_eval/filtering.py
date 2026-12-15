"""Drop questions that no candidate can retrieve (task 2.5).

Input is the retrieval output of every candidate: {candidate: {question_id: [ranked chunk ids]}}.
A question is kept if at least one candidate has at least one expected chunk in its top k.
Candidates that failed (not evaluated) must not be passed in, or every question they
missed would look unretrievable. Dropped questions are recorded in the dataset, never
silently removed, and the dataset gets a new hash and version.
"""
from __future__ import annotations

from .dataset import questions_hash


def drop_unretrievable(dataset: dict, results: dict[str, dict[str, list[str]]], k: int = 10) -> dict:
    if not results:
        raise ValueError("no candidate results given; refusing to drop every question")
    kept, dropped = [], list(dataset.get("dropped", []))
    for q in dataset["questions"]:
        expected = set(q["expected_chunk_ids"])
        hit = any(expected & set(ranked.get(q["id"], [])[:k]) for ranked in results.values())
        if hit:
            kept.append(q)
        else:
            dropped.append({"id": q["id"], "language": q["language"], "use_case": q["use_case"]})
    out = dict(dataset)
    out["questions"] = kept
    out["dropped"] = dropped
    out["content_hash"] = questions_hash(kept)
    if len(kept) != len(dataset["questions"]):
        out["version"] = f"{dataset['version']}+filtered-k{k}"
    return out
