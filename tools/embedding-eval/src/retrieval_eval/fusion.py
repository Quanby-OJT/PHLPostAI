"""Reciprocal rank fusion (task 3.7).

score(d) = sum_i w_i / (rrf_k + rank_i(d)), rank starting at 1.
Defaults mirror the PHLPost repo: an even 50/50 split.
Confirmed against the PHLPost repo (dev branch, apps/rag/app/config.py and retrieval.py): RRF_K default 60,
vector and keyword weights 0.5 each. The repo feeds a candidate pool of 20 per arm into the fusion
(RETRIEVAL_CANDIDATE_POOL); this tool keeps 50 per arm.
"""
from __future__ import annotations

DEFAULT_WEIGHTS = (0.5, 0.5)
DEFAULT_RRF_K = 60


def rrf(rankings: list[list[str]], weights=DEFAULT_WEIGHTS, rrf_k: int = DEFAULT_RRF_K) -> list[str]:
    if len(rankings) != len(weights):
        raise ValueError(f"{len(rankings)} rankings but {len(weights)} weights")
    scores: dict[str, float] = {}
    first_seen: dict[str, int] = {}
    for w, ranking in zip(weights, rankings):
        seen = set()
        for rank, cid in enumerate(ranking, start=1):
            if cid in seen:
                continue
            seen.add(cid)
            scores[cid] = scores.get(cid, 0.0) + w / (rrf_k + rank)
            first_seen.setdefault(cid, len(first_seen))
    # ties broken by first appearance, so results are deterministic
    return sorted(scores, key=lambda c: (-scores[c], first_seen[c]))
