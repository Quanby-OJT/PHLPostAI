"""Score calibration for rerankers (add-reranker-eval group 4).

The PHLPost assistant turns the TOP rerank score into its Confidence (CNV-3) and hands the chat to a person when
Confidence is below `confidenceThreshold` (default 0.7). This module asks, per reranker: what do the raw top scores
look like, what does the repo's mapping do to them, and where would a threshold have to sit? It is advice only; no
repo setting is touched.

The repo's rule (apps/rag/app/generation.py `top_retrieval_score`, read on branch `dev`, 7812555), copied exactly:

    top = max(rerankScore of the retrieved chunks)
    return top if 0.0 <= top <= 1.0 else 1.0 / (1.0 + math.exp(-top))

and then Confidence = that value x groundedness (0 or 1). Groundedness is a property of the generated answer and is
NOT modelled here, so every figure below is the retrieval part of Confidence only, an upper bound for it. The handoff
test is `confidence < threshold`, so "below the threshold" means strictly below.
"""
from __future__ import annotations

import math

import numpy as np

THRESHOLDS = (0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.95)
DEFAULT_THRESHOLD = 0.7
# Starting points for the advisory range; they are judgement calls, not findings, and the report says so.
MAX_CORRECT_BELOW = 0.20     # keep at least 80% of correct top results above the threshold
MAX_WRONG_ABOVE = 0.50       # let through at most half of the wrong top results
GRID = tuple(round(i / 100, 2) for i in range(1, 100))


def repo_mapping(top: float) -> float:
    """The repo's mapping of a top rerank score to a 0 to 1 retrieval strength, exactly as written there.

    `math.exp(-top)` overflows for top below about -709; the repo would raise there, this returns 0.0 instead (a
    real reranker never produces such a score, and a crash would only hide the result).
    """
    if 0.0 <= top <= 1.0:
        return float(top)
    try:
        return 1.0 / (1.0 + math.exp(-top))
    except OverflowError:
        return 0.0


def top_records(scores: dict[str, dict[str, float]], rankings: dict[str, list[str]], questions: list[dict]) -> dict:
    """Per question: the top raw score, the chunk it belongs to, whether that chunk is an expected one, and the
    repo's Confidence input for it. The top chunk is the first of the reranked list (ties keep first-stage order)."""
    out = {}
    for q in questions:
        s = scores[q["id"]]
        top_id = rankings[q["id"]][0]
        top_raw = max(s.values())
        out[q["id"]] = {"top_raw": top_raw, "top_id": top_id, "top_correct": top_id in set(q["expected_chunk_ids"]),
                        "mapped": repo_mapping(top_raw)}
    return out


def straddles(raw: list[float]) -> bool:
    """True when some scores lie inside [0, 1] (used as is) and some outside (sigmoid): the mapping then treats
    the same model's scores in two different ways."""
    inside = [0.0 <= x <= 1.0 for x in raw]
    return any(inside) and not all(inside)


def describe(values: list[float]) -> dict:
    if not values:
        return {"n": 0}
    a = np.asarray(values, dtype=np.float64)
    q = np.percentile(a, [25, 50, 75])
    return {"n": len(a), "min": float(a.min()), "p25": float(q[0]), "median": float(q[1]), "p75": float(q[2]),
            "max": float(a.max()), "mean": float(a.mean()), "std": float(a.std())}


def distributions(records: dict) -> dict:
    """Raw and mapped top-score statistics for all questions, for correct top results and for wrong ones."""
    out = {}
    for view in ("top_raw", "mapped"):
        every = [r[view] for r in records.values()]
        out[view] = {"all": describe(every),
                     "correct": describe([r[view] for r in records.values() if r["top_correct"]]),
                     "wrong": describe([r[view] for r in records.values() if not r["top_correct"]])}
    return out


def threshold_sweep(records: dict, thresholds=THRESHOLDS) -> list[dict]:
    """For each threshold: correct top results below it (answered "not sure") and wrong ones at or above it
    (let through), as counts and shares of their own group."""
    correct = [r["mapped"] for r in records.values() if r["top_correct"]]
    wrong = [r["mapped"] for r in records.values() if not r["top_correct"]]
    rows = []
    for t in thresholds:
        c_below = sum(1 for m in correct if m < t)
        w_above = sum(1 for m in wrong if m >= t)
        rows.append({"threshold": t, "correct_below": c_below, "correct_total": len(correct),
                     "correct_below_share": c_below / len(correct) if correct else float("nan"),
                     "wrong_through": w_above, "wrong_total": len(wrong),
                     "wrong_through_share": w_above / len(wrong) if wrong else float("nan")})
    return rows


def auc(records: dict) -> float:
    """Probability that a correct top result has a higher raw score than a wrong one (ties count half). It does not
    depend on the score scale, so it compares rerankers whose scores are not comparable. NaN with no wrong or no
    correct top results."""
    pos = [r["top_raw"] for r in records.values() if r["top_correct"]]
    neg = [r["top_raw"] for r in records.values() if not r["top_correct"]]
    if not pos or not neg:
        return float("nan")
    wins = sum((p > n) + 0.5 * (p == n) for p in pos for n in neg)
    return wins / (len(pos) * len(neg))


def suggest_range(records: dict, max_correct_below: float = MAX_CORRECT_BELOW,
                  max_wrong_above: float = MAX_WRONG_ABOVE) -> dict:
    """Threshold range on a 0.01 grid where at most `max_correct_below` of correct top results fall below the
    threshold and at most `max_wrong_above` of wrong ones are let through. `low`/`high` are None when no grid
    value qualifies, and `reason` says why."""
    sweep = {r["threshold"]: r for r in threshold_sweep(records, GRID)}
    ok = [t for t, r in sweep.items()
          if r["correct_total"] and r["wrong_total"]
          and r["correct_below_share"] <= max_correct_below and r["wrong_through_share"] <= max_wrong_above]
    if not any(r["correct_total"] for r in sweep.values()) or not any(r["wrong_total"] for r in sweep.values()):
        return {"low": None, "high": None, "reason": "needs both correct and wrong top results to compare"}
    if not ok:
        return {"low": None, "high": None,
                "reason": "no threshold keeps correct answers and stops wrong ones at the stated limits: "
                          "the scores do not separate them well enough"}
    return {"low": min(ok), "high": max(ok), "reason": ""}


def calibrate(records: dict, scores: dict | None = None) -> dict:
    """Everything the report needs for one reranker, from its stored top-score records (and, when available, all
    candidate scores)."""
    raw = [r["top_raw"] for r in records.values()]
    every = [v for s in (scores or {}).values() for v in s.values()]
    return {"records": records, "straddles": straddles(raw),
            "share_inside_unit": float(np.mean([0.0 <= x <= 1.0 for x in raw])) if raw else float("nan"),
            "candidate_scores_inside_unit": float(np.mean([0.0 <= x <= 1.0 for x in every])) if every else float("nan"),
            "distributions": distributions(records), "sweep": threshold_sweep(records), "auc": auc(records),
            "suggested_range": suggest_range(records)}
