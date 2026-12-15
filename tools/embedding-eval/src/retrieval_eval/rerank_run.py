"""The full reranker evaluation in one command (add-reranker-eval task 5.5).

    python scripts/run_reranker_eval.py --out-dir runs/2026-12-10 --rerankers bge-reranker-v2-m3 mxbai-rerank-large-v2 jina-reranker-v3.5

Steps: (1) run the first-stage embedders on chunk snapshot 2 and keep their rankings; (2) for each first stage, rerank
the top `window` candidates with every named reranker (scores are cached, one model in memory at a time, unloaded
after use); (3) write results.json after every first stage so a crash keeps what finished; (4) write report.md;
(5) optionally repeat the reranking without the cache and compare, and (6) check that the PHLPost clone is unchanged
(`git rev-parse HEAD` and `git status`, both read-only).
"""
from __future__ import annotations

import subprocess
from pathlib import Path

from . import rerank as rk
from .common import DATA_DIR, load_json
from .report import build_report, compare_runs
from .run import dump, run_all

DEFAULT_CANDIDATES = ("bge-m3-dense", "bge-m3-dense+sparse", "blink-multilingual-64M")
DEFAULT_RERANKERS = ("bge-reranker-v2-m3", "mxbai-rerank-large-v2", "jina-reranker-v3.5")


def git_state(repo: Path) -> str:
    """HEAD and the full porcelain status of a clone. Both commands only read."""
    def run(*args):
        return subprocess.run(["git", "-C", str(repo), *args], capture_output=True, text=True, check=True).stdout
    return run("rev-parse", "HEAD") + run("status", "--porcelain=v1", "--untracked-files=all")


def make_rerankers(names, precision: str):
    out = []
    for n in names:
        r = rk.ALL_RERANKERS[n]()
        if hasattr(r, "precision"):
            r.precision = precision
        out.append(r)
    return out


def rerank_pass(results: dict, chunks, questions, first_stages, names, window, precision, cache_dir, log=print,
                progress=None) -> dict:
    """One reranking pass over every first stage; returns a copy of `results` with the rerank blocks added."""
    out = dict(results)
    out.pop("rerank", None)
    for stage in first_stages:
        try:
            rk.first_stage_rankings(out, stage)
        except KeyError as e:
            log(f"skipped first stage {stage}: {e.args[0]}")
            continue
        block = rk.rerank_all(results, chunks, questions, make_rerankers(names, precision), stage, window, cache_dir,
                              progress=progress)
        rk.add_block(out, block)
        for r in block["runs"]:
            log(f"  {stage} / {r['reranker']}: {r['status']}" + (f" ({r['error']})" if r["status"] != "evaluated" else
                                                                  " (scores read from cache)" if r["cache_hit"] else ""))
    return out


def run_full(out_dir: Path, rerankers=DEFAULT_RERANKERS, candidates=DEFAULT_CANDIDATES, window: int = rk.DEFAULT_WINDOW,
             precision: str = "float32", repo: Path | None = None, repeat: bool = False, reuse_results: Path | None = None,
             chunks_path: Path | None = None, dataset_path: Path | None = None, log=print, progress=None) -> int:
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    chunks_path = chunks_path or DATA_DIR / "v2" / "chunks.json"
    dataset_path = dataset_path or DATA_DIR / "v2" / "dataset.json"
    chunks, ds = load_json(chunks_path)["chunks"], load_json(dataset_path)
    questions = ds["questions"]
    meta = {k: ds[k] for k in ("version", "content_hash", "chunk_snapshot_hash")}
    unknown = [n for n in rerankers if n not in rk.ALL_RERANKERS]
    if unknown:
        log(f"ERROR unknown rerankers {unknown}; known: {sorted(rk.ALL_RERANKERS)}")
        return 2
    before = git_state(repo) if repo else None

    results_path = out_dir / "results.json"
    first_stage_path = out_dir / "first-stage.json"
    if not reuse_results and first_stage_path.exists():          # a stopped run: keep the first stages that already finished
        saved = load_json(first_stage_path)
        done = {c["candidate"] for c in saved.get("candidates", []) if c["status"] == "evaluated"}
        if saved.get("dataset", {}).get("chunk_snapshot_hash") == ds["chunk_snapshot_hash"] and set(candidates) <= done:
            reuse_results = first_stage_path
    if reuse_results:
        base = load_json(reuse_results)
        if base.get("dataset", {}).get("chunk_snapshot_hash") != ds["chunk_snapshot_hash"]:
            log("ERROR the reused results were made on a different chunk snapshot")
            return 2
        log(f"reusing first-stage results from {reuse_results}")
    else:
        log(f"first stages on snapshot {ds['version']}: {', '.join(candidates)}")
        base = run_all(chunks, questions, list(candidates), use_postgres=False, dataset_meta=meta)
        for c in base["candidates"]:
            log(f"  {c['candidate']}: {c['status']}" + (f" ({c['error']})" if c["status"] != "evaluated" else ""))
        dump(base, first_stage_path)
    stages = [f"{c}:dense" for c in candidates]

    log(f"reranking with {', '.join(rerankers)}; window {window}; precision {precision}")
    results = rerank_pass(base, chunks, questions, stages, rerankers, window, precision, out_dir / "cache", log, progress)
    dump(results, results_path)
    report_path = out_dir / "report.md"
    report_path.write_text(build_report(ds, results), encoding="utf-8")
    log(f"wrote {results_path} and {report_path}")

    status = 0
    if repeat:
        log("repeat pass without the cache, to check reproducibility")
        again = rerank_pass(base, chunks, questions, stages, rerankers, window, precision, None, log, progress)
        ok, worst, problems = compare_runs(_roundtrip(results), _roundtrip(again))
        for pr in problems:
            log("DIFF " + pr)
        log(f"{'REPRODUCED' if ok else 'NOT REPRODUCED'}: largest metric difference {worst:.6f}")
        status = 0 if ok else 1
        dump(again, out_dir / "results-repeat.json")

    if repo:
        if git_state(repo) == before:
            log(f"OK: PHLPost clone {repo} unchanged (same HEAD, same git status)")
        else:
            log(f"FAIL: PHLPost clone {repo} changed during the run")
            status = 1
    log_summary(results, log)
    return status


def _roundtrip(obj):
    import json
    return json.loads(json.dumps(obj))


def log_summary(results: dict, log=print) -> None:
    """Overall MRR@10 and Hit@1 against the baseline per first stage, to help decide what goes to a proposal."""
    log("\nSummary (provisional, overall, MRR@10 and Hit@1: baseline -> reranker):")
    for b in rk.rerank_blocks(results):
        for r in b["runs"]:
            if r["status"] != "evaluated":
                log(f"  {b['first_stage']} / {r['reranker']}: NOT EVALUATED")
                continue
            base, new = r["baseline_metrics"][10], r["metrics"][10]
            log(f"  {b['first_stage']} / {r['reranker']}: MRR@10 {base['mrr']:.3f} -> {new['mrr']:.3f}, "
                f"Hit@1 {base['hit1']:.3f} -> {new['hit1']:.3f}")
            for f in (r.get("fusion") or {}).values():
                fm = f["metrics"][10]
                log(f"    + first stage (weight {f['weight']:g}): MRR@10 {fm['mrr']:.3f}, Hit@1 {fm['hit1']:.3f}")
