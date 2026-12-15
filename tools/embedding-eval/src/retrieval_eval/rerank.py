"""Reranker interface and rerank stage (add-reranker-eval tasks 2.1 and 2.2).

A reranker scores (query, passage) pairs. The stage takes the ranked list of one named
first stage, keeps its top `window` chunks as the candidate pool, scores every pair and
reorders the pool by score (ties keep the first-stage order). Chunks below the window
keep their first-stage order after the pool. Every reranker sees identical candidates.

Scores are cached per (reranker config, first stage, window, dataset version and hashes),
so a repeat run reads the cache and a changed model, prompt, first stage or dataset never
reuses old scores. A failing reranker returns `not_evaluated` with its error; it is never
scored zero and never dropped.
"""
from __future__ import annotations

import hashlib
import json
import time
import traceback
from abc import ABC, abstractmethod
from pathlib import Path

import numpy as np

from .common import PROJECT_ROOT, canonical_hash
from .metrics import KS, evaluate

DEFAULT_CACHE = PROJECT_ROOT / "cache" / "rerank"
DEFAULT_WINDOW = 20
FUSION_WEIGHTS = (0.25, 0.5, 0.75)   # weight on the first-stage rank; the rest goes to the reranker's rank
FUSION_K = 60                        # reciprocal-rank constant, the same as the repo's RRF_K
SAVE_EVERY = 8               # questions between saves of the partial score file
ALL_RERANKERS: dict = {}     # name -> factory; group 3 registers the real adapters, plugins can add more


class Reranker(ABC):
    name: str
    local: bool = True
    license: str = "unknown"
    non_commercial: bool = False
    remote_code: bool = False           # needs trust_remote_code: must refuse to load without a reviewed pinned commit
    # "unreviewed": licence text not read; "card": licence taken from the model card only; "reviewed": licence file read
    license_review: str = "unreviewed"
    license_note: str = ""
    input_limit: int | None = None      # max tokens per (query, passage) pair, recorded in the run record

    @abstractmethod
    def load(self) -> None: ...

    def unload(self) -> None:
        """Drop the loaded model so its memory can be freed. The stage calls this after every reranker, also after
        a failure. The default clears the usual attributes; an adapter holding anything else overrides it."""
        for attr in ("model", "tokenizer"):
            if hasattr(self, attr):
                setattr(self, attr, None)

    @abstractmethod
    def score_pairs(self, pairs: list[tuple[str, str]]) -> np.ndarray:
        """Raw relevance scores, one per (query, passage) pair, higher is more relevant. Must be finite."""

    @abstractmethod
    def config(self) -> dict:
        """Model id, revision, precision, prompt or instruction text: everything that changes the scores."""


def hardware_info() -> dict:
    """The machine the timings were taken on. Works without torch (then there is no GPU entry)."""
    import platform
    info = {"platform": platform.platform(), "cpu": platform.processor() or platform.machine(), "gpu": None,
            "gpu_memory_gib": None, "torch": None, "cuda": None}
    try:
        import torch
        info["torch"], info["cuda"] = torch.__version__, torch.version.cuda
        if torch.cuda.is_available():
            props = torch.cuda.get_device_properties(0)
            info["gpu"], info["gpu_memory_gib"] = props.name, round(props.total_memory / 2**30, 1)
    except ImportError:
        pass
    return info


def _gpu_peak_reset() -> None:
    try:
        import torch
        if torch.cuda.is_available():
            torch.cuda.reset_peak_memory_stats()
    except ImportError:
        pass


def _gpu_peak_gib() -> float | None:
    try:
        import torch
        if torch.cuda.is_available():
            return round(torch.cuda.max_memory_allocated() / 2**30, 2)
    except ImportError:
        pass
    return None


def _plain_progress(iterable, desc: str, total: int | None, initial: int = 0):
    """tqdm-like fallback when tqdm is not installed: a line on stderr about every 5 percent, with elapsed time and ETA."""
    import sys
    t0, step = time.perf_counter(), max(1, (total or 20) // 20)
    for i, item in enumerate(iterable, start=initial + 1):
        yield item
        if total and (i % step == 0 or i == total):
            el = time.perf_counter() - t0
            done = i - initial
            eta = el / done * (total - i) if done else 0.0
            print(f"{desc}: {i}/{total} ({i / total:.0%}) elapsed {el:.0f}s, about {eta:.0f}s left", file=sys.stderr, flush=True)


def make_progress(enabled: bool = True):
    """A `progress(iterable, desc, total, initial)` function: a tqdm bar when tqdm is installed (the `models` extra brings
    it), the plain fallback otherwise, and a pass-through when disabled (tests)."""
    def progress(iterable, desc: str = "", total: int | None = None, initial: int = 0):
        if not enabled:
            return iterable
        try:
            from tqdm import tqdm
        except ImportError:
            return _plain_progress(iterable, desc, total, initial)
        return tqdm(iterable, desc=desc, total=total, initial=initial, unit="query", dynamic_ncols=True)
    return progress


def release_memory() -> None:
    """Collect garbage and hand cached GPU memory back, so the next model starts from a clean slate."""
    import gc
    gc.collect()
    try:
        import torch
        if torch.cuda.is_available():
            torch.cuda.empty_cache()
    except ImportError:
        pass


def first_stage_rankings(results: dict, first_stage: str) -> dict[str, list[str]]:
    """`first_stage` is `<candidate>:<method>`, e.g. `bge-m3-dense:dense`, or `keyword:<name>`."""
    cand, _, method = first_stage.partition(":")
    if cand == "keyword":
        table = results.get("keyword_rankings", {})
        if method not in table:
            raise KeyError(f"unknown keyword first stage {method!r}; have {sorted(table)}")
        return table[method]
    table = results.get("rankings", {}).get(cand)
    if table is None:
        raise KeyError(f"first stage {cand!r} was not evaluated; have {sorted(results.get('rankings', {}))}")
    if method not in table:
        raise KeyError(f"first stage {cand!r} has no method {method!r}; have {sorted(table)}")
    return table[method]


def rerank_order(candidates: list[str], scores: list[float]) -> list[str]:
    """Order by score descending; equal scores keep the first-stage order."""
    order = sorted(range(len(candidates)), key=lambda i: (-float(scores[i]), i))
    return [candidates[i] for i in order]


def fuse_order(pool: list[str], scores: list[float], weight: float, k: int = FUSION_K) -> list[str]:
    """Blend the first-stage rank with the reranker's rank (weighted reciprocal-rank fusion).

    Only ranks are used, so the reranker's score scale (logits, cosine, 0..1) does not matter. `weight` is the share of
    the first stage; 0 equals pure reranking and 1 equals no reranking. Ties keep the first-stage order."""
    rerank_pos = {cid: n for n, cid in enumerate(rerank_order(pool, scores), start=1)}
    def blended(i):
        return weight / (k + i + 1) + (1 - weight) / (k + rerank_pos[pool[i]])
    order = sorted(range(len(pool)), key=lambda i: (-blended(i), i))
    return [pool[i] for i in order]


def cache_key(reranker: Reranker, first_stage: str, window: int, dataset_meta: dict) -> str:
    return canonical_hash({"reranker": reranker.name, "config": reranker.config(), "first_stage": first_stage,
                           "window": window,
                           "dataset": {k: dataset_meta.get(k) for k in ("version", "content_hash", "chunk_snapshot_hash")}})


def _cache_path(cache_dir: Path, key: str) -> Path:
    return Path(cache_dir) / f"{key}.json"


def run_reranker(reranker: Reranker, chunks: list[dict], questions: list[dict], first: dict[str, list[str]],
                 first_stage: str, window: int = DEFAULT_WINDOW, dataset_meta: dict | None = None,
                 cache_dir: Path | None = DEFAULT_CACHE, ks=KS, progress=None) -> dict:
    """Rerank one first stage with one reranker. Returns a result dict; never raises for model errors.

    `progress(iterable, desc, total, initial)` wraps the per-question loop (see `make_progress`). Scores are saved to a
    `<key>.partial.json` next to the cache every `SAVE_EVERY` questions, so a stopped run resumes where it stopped."""
    meta = {"reranker": getattr(reranker, "name", type(reranker).__name__), "first_stage": first_stage,
            "window": window, "license": getattr(reranker, "license", "unknown"),
            "hosted": not getattr(reranker, "local", True),
            "non_commercial": bool(getattr(reranker, "non_commercial", False)),
            "remote_code": bool(getattr(reranker, "remote_code", False)),
            "license_review": getattr(reranker, "license_review", "unreviewed"),
            "license_note": getattr(reranker, "license_note", ""),
            "input_limit": getattr(reranker, "input_limit", None)}
    try:
        if window < 1:
            raise ValueError("window must be at least 1")
        by_id = {c["id"]: c for c in chunks}
        dataset_meta = dataset_meta or {}
        key = cache_key(reranker, first_stage, window, dataset_meta)
        path = _cache_path(cache_dir, key) if cache_dir else None
        cached = json.loads(path.read_text(encoding="utf-8")) if path and path.exists() else None
        # A cached score set only counts when it was made for exactly the candidates in today's window: a first stage
        # recomputed on other hardware can differ slightly at the edge of the window.
        def same_pool(saved: dict, q: dict) -> bool:
            return q["id"] in saved and set(saved[q["id"]]) == set(first[q["id"]][:window])
        cache_hit = cached is not None and all(same_pool(cached["scores"], q) for q in questions)

        scores: dict[str, dict[str, float]] = {}
        seconds: dict[str, float] = {}
        timing = {"hardware": hardware_info(), "gpu_peak_gib": None, "from_cache": False}
        if cache_hit:
            scores = cached["scores"]
            cached_timing = cached.get("timing") or {}
            seconds = cached_timing.get("seconds_per_query", {})
            timing = {"hardware": cached_timing.get("hardware"), "gpu_peak_gib": cached_timing.get("gpu_peak_gib"),
                      "from_cache": True}
        else:
            partial_path = path.with_suffix(".partial.json") if path else None
            if partial_path and partial_path.exists():
                part = json.loads(partial_path.read_text(encoding="utf-8"))
                scores, seconds = part["scores"], part["seconds_per_query"]
            scores = {k: v for k, v in scores.items() if any(q["id"] == k and same_pool(scores, q) for q in questions)}
            seconds = {k: v for k, v in seconds.items() if k in scores}
            todo = [q for q in questions if q["id"] not in scores]
            _gpu_peak_reset()
            reranker.load()
            if todo:                                       # warm-up: CUDA start-up and first-call cost stay out of the timings
                q0 = todo[0]
                reranker.score_pairs([(q0["question"], by_id[cid]["text"]) for cid in first[q0["id"]][:min(window, 2)]])
            loop = (progress or (lambda it, **kw: it))(todo, desc=f"{first_stage} / {meta['reranker']}",
                                                       total=len(questions), initial=len(questions) - len(todo))
            for n, q in enumerate(loop, start=1):
                pool = first[q["id"]][:window]
                t0 = time.perf_counter()
                raw = np.asarray(reranker.score_pairs([(q["question"], by_id[cid]["text"]) for cid in pool]),
                                 dtype=np.float64)
                seconds[q["id"]] = time.perf_counter() - t0
                if raw.shape != (len(pool),) or not np.isfinite(raw).all():
                    raise ValueError(f"{meta['reranker']} returned {raw.shape} scores for {len(pool)} pairs, "
                                     "or non-finite values")
                scores[q["id"]] = {cid: float(s) for cid, s in zip(pool, raw)}
                if partial_path and n % SAVE_EVERY == 0:
                    partial_path.parent.mkdir(parents=True, exist_ok=True)
                    partial_path.write_text(json.dumps({"scores": scores, "seconds_per_query": seconds}), encoding="utf-8")
            timing["gpu_peak_gib"] = _gpu_peak_gib()
            if path:
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_text(json.dumps({"key": key, "scores": scores, "timing": {
                    "seconds_per_query": seconds, "hardware": timing["hardware"],
                    "gpu_peak_gib": timing["gpu_peak_gib"]}}), encoding="utf-8")
                if partial_path and partial_path.exists():
                    partial_path.unlink()

        reranked = {}
        for q in questions:
            full = first[q["id"]]
            pool = full[:window]
            reranked[q["id"]] = rerank_order(pool, [scores[q["id"]][cid] for cid in pool]) + full[window:]
        fusion = {}
        for w in FUSION_WEIGHTS:
            fused = {}
            for q in questions:
                full = first[q["id"]]
                pool = full[:window]
                fused[q["id"]] = fuse_order(pool, [scores[q["id"]][cid] for cid in pool], w) + full[window:]
            fusion[str(w)] = {"weight": w, "rankings": fused, "metrics": evaluate(fused, questions, ks)}
        from .calibration import top_records
        return {**meta, "status": "evaluated", "config": reranker.config(), "cache_key": key, "cache_hit": cache_hit,
                "seconds_per_query": seconds, "timing": timing, "scores": scores, "rankings": reranked, "fusion": fusion,
                "top_scores": top_records(scores, reranked, questions),
                "baseline_metrics": evaluate(first, questions, ks),
                "metrics": evaluate(reranked, questions, ks)}
    except Exception as e:  # noqa: BLE001 - every failure must be reported, not raised
        return {**meta, "status": "not_evaluated", "error": f"{type(e).__name__}: {e}",
                "traceback": traceback.format_exc(limit=5)}
    finally:
        try:
            reranker.unload()
        finally:
            release_memory()


def rerank_all(results: dict, chunks: list[dict], questions: list[dict], rerankers: list[Reranker],
               first_stage: str, window: int = DEFAULT_WINDOW, cache_dir: Path | None = DEFAULT_CACHE,
               ks=KS, progress=None) -> dict:
    """Run every reranker over the same first stage and window. Returns the `rerank` block of a results file."""
    import datetime as dt
    import platform
    from .run import library_versions
    first = first_stage_rankings(results, first_stage)
    runs = [run_reranker(r, chunks, questions, first, first_stage, window, results.get("dataset", {}), cache_dir, ks, progress)
            for r in rerankers]
    return {"first_stage": first_stage, "window": window, "n_chunks": len(chunks), "ks": list(ks),
            "date": dt.date.today().isoformat(), "dataset": results.get("dataset", {}),
            "libraries": library_versions(), "python": platform.python_version(), "hardware": hardware_info(),
            "runs": runs}


def rerank_blocks(results: dict) -> list[dict]:
    """The rerank blocks of a results file: one per first stage and window. Older files hold a single dict."""
    rr = results.get("rerank")
    return [] if not rr else (rr if isinstance(rr, list) else [rr])


def add_block(results: dict, block: dict) -> None:
    """Store a block, replacing one with the same first stage and window."""
    blocks = [b for b in rerank_blocks(results)
              if (b["first_stage"], b["window"]) != (block["first_stage"], block["window"])]
    results["rerank"] = blocks + [block]
