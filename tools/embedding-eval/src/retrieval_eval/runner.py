"""Runner: rankings per method and per-candidate failure handling (tasks 3.2 to 3.8)."""
from __future__ import annotations

import traceback

import numpy as np

from .adapters import BgeM3Adapter, Candidate
from .bm25 import BM25
from .fusion import DEFAULT_WEIGHTS, rrf
from .metrics import KS, evaluate

TOP = 50  # ranking depth kept per question


def dense_rankings(cand: Candidate, chunks: list[dict], questions: list[dict], top: int = TOP) -> dict[str, list[str]]:
    """Rank chunks per question by cosine similarity (vectors are L2-normalized by the adapters).

    For BGE-M3 in dense+sparse mode the score is 0.4*dense + 0.2*sparse.
    """
    ids = [c["id"] for c in chunks]
    score_matrix = getattr(cand, "score_matrix", None)       # multi-vector candidates score pairs themselves
    if score_matrix is not None:
        sims = score_matrix([q["question"] for q in questions], [c["text"] for c in chunks],
                            [c.get("title", "") for c in chunks])
        sparse_d = None
    else:
        docs = cand.embed_documents([c["text"] for c in chunks], [c.get("title", "") for c in chunks])
        qs = cand.embed_queries([q["question"] for q in questions])
        if docs.shape[1] != cand.vector_size or qs.shape[1] != cand.vector_size:
            raise ValueError(f"vector size {docs.shape[1]} does not match the adapter's {cand.vector_size}")
        sims = qs @ docs.T
        sparse_d = cand.sparse_documents([c["text"] for c in chunks])
    if sparse_d is not None:
        sparse_q = cand.sparse_queries([q["question"] for q in questions])
        wd, ws = BgeM3Adapter.WEIGHTS
        sims = wd * sims + ws * np.array([[BgeM3Adapter.sparse_score(q, d) for d in sparse_d] for q in sparse_q])
    out = {}
    for i, q in enumerate(questions):
        order = sorted(range(len(ids)), key=lambda j: (-float(sims[i, j]), j))[:top]
        out[q["id"]] = [ids[j] for j in order]
    return out


def bm25_rankings(chunks, questions, top: int = TOP) -> dict[str, list[str]]:
    bm = BM25([c["id"] for c in chunks], [c["text"] for c in chunks])
    return {q["id"]: bm.rank(q["question"], top) for q in questions}


def postgres_rankings(pg, config: str, questions, top: int = TOP) -> dict[str, list[str]]:
    return {q["id"]: pg.rank(config, q["question"], top) for q in questions}


def fuse(dense: dict[str, list[str]], keyword: dict[str, list[str]], weights=DEFAULT_WEIGHTS,
         top: int = TOP) -> dict[str, list[str]]:
    return {qid: rrf([dense[qid], keyword.get(qid, [])], weights)[:top] for qid in dense}


def _meta(cand) -> dict:
    """Licence and hosting facts for the report (task 4.3)."""
    return {"license": getattr(cand, "license", "unknown"), "hosted": not getattr(cand, "local", True),
            "non_commercial": bool(getattr(cand, "non_commercial", False))}


def run_candidate(cand: Candidate, chunks: list[dict], questions: list[dict], keyword: dict[str, dict] | None = None,
                  ks=KS) -> dict:
    """Score one candidate. Any failure yields status `not_evaluated` with the error.

    A failed candidate is never scored zero and never silently omitted: callers get a
    result dict for it either way, with no `metrics` key when it failed.
    """
    try:
        cand.load()
        dense = dense_rankings(cand, chunks, questions)
        methods = {"dense": dense}
        for kw_name, kw in (keyword or {}).items():
            methods[f"dense+{kw_name}"] = fuse(dense, kw)
        return {"candidate": cand.name, **_meta(cand), "status": "evaluated", "config": cand.config(),
                "vector_size": cand.vector_size, "rankings": methods,
                "metrics": {m: evaluate(r, questions, ks) for m, r in methods.items()}}
    except Exception as e:  # noqa: BLE001 - every failure must be reported, not raised
        return {"candidate": getattr(cand, "name", type(cand).__name__), **_meta(cand), "status": "not_evaluated",
                "error": f"{type(e).__name__}: {e}", "traceback": traceback.format_exc(limit=5)}
