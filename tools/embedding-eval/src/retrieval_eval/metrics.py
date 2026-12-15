"""Retrieval metrics: hit rate, MRR, precision@k, recall@k (task 3.1), Hit@1 and nDCG@k
(add-reranker-eval task 1.2).

Definitions, per question, over the top-k ranked chunk ids and the set of expected ids:
  hit@k        1 if any expected chunk is in the top k, else 0
  rr@k         1/rank of the first expected chunk within the top k, else 0 (mean = MRR@k)
  precision@k  expected chunks in top k / k
  recall@k     expected chunks in top k / number of expected chunks
  ndcg@k       DCG / ideal DCG with binary relevance: DCG = sum over expected chunks at
               rank r <= k of 1/log2(r + 1); the ideal DCG puts min(k, number expected)
               expected chunks at ranks 1, 2, ...  1.0 means every expected chunk that fits
               in k is at the very top.
  hit@1        1 if the first-ranked chunk is expected, else 0. It does not depend on k
               and is reported under the key `hit1` for every k.
Scores are means over questions. The rank list is truncated to k first; a ranking
shorter than k still divides precision by k. A chunk id repeated in a ranking counts
once, at its first rank.
"""
from __future__ import annotations

import math
from collections import defaultdict

KS = (5, 10)
METRIC_KEYS = ("hit", "mrr", "precision", "recall", "ndcg", "hit1")


def hit_at_1(ranked: list[str], expected: set[str] | list[str]) -> float:
    return 1.0 if ranked and ranked[0] in set(expected) else 0.0


def ndcg_at_k(ranked: list[str], expected: set[str] | list[str], k: int) -> float:
    expected = set(expected)
    seen: set[str] = set()
    dcg = 0.0
    for i, cid in enumerate(ranked[:k]):
        if cid in expected and cid not in seen:
            seen.add(cid)
            dcg += 1.0 / math.log2(i + 2)
    ideal = sum(1.0 / math.log2(i + 2) for i in range(min(k, len(expected))))
    return dcg / ideal if ideal else 0.0


def question_metrics(ranked: list[str], expected: set[str] | list[str], k: int) -> dict[str, float]:
    expected = set(expected)
    if not expected:
        raise ValueError("question has no expected chunk")
    top = ranked[:k]
    found = [i for i, cid in enumerate(top) if cid in expected]
    # a chunk id repeated in a ranking must not be counted twice
    n_rel = len({cid for cid in top if cid in expected})
    return {
        "hit": 1.0 if found else 0.0,
        "mrr": 1.0 / (found[0] + 1) if found else 0.0,
        "precision": n_rel / k,
        "recall": n_rel / len(expected),
        "ndcg": ndcg_at_k(ranked, expected, k),
        "hit1": hit_at_1(ranked, expected),
    }


def aggregate(rows: list[dict[str, float]]) -> dict[str, float | int]:
    if not rows:
        return {"n": 0}
    out: dict[str, float | int] = {"n": len(rows)}
    for key in METRIC_KEYS:
        out[key] = sum(r[key] for r in rows) / len(rows)
    return out


def evaluate(rankings: dict[str, list[str]], questions: list[dict], ks=KS) -> dict[int, dict[str, float | int]]:
    """Overall metrics for every k. `rankings` maps question id to ranked chunk ids."""
    return {k: aggregate([question_metrics(rankings[q["id"]], q["expected_chunk_ids"], k) for q in questions])
            for k in ks}


def evaluate_grouped(rankings: dict[str, list[str]], questions: list[dict], group_fn, ks=KS):
    """Metrics per group; group_fn(question) returns one key or a list of keys."""
    buckets: dict[tuple, list[dict]] = defaultdict(list)
    for q in questions:
        keys = group_fn(q)
        for key in (keys if isinstance(keys, list) else [keys]):
            buckets[key].append(q)
    return {key: evaluate(rankings, qs, ks) for key, qs in sorted(buckets.items())}
