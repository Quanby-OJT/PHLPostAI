"""Run the whole reranker evaluation (see src/retrieval_eval/rerank_run.py for the steps).

    python scripts/run_reranker_eval.py --out-dir runs/2026-12-10
    python scripts/run_reranker_eval.py --out-dir runs/x --rerankers bge-reranker-v2-m3 --repeat --repo C:\\path\\to\\PHLPost

Needs the `models` extra and a GPU. A progress bar (tqdm) shows each reranker's queries with elapsed time and ETA.
If you stop the run and start it again with the same --out-dir, it picks up where it stopped: finished first stages
(first-stage.json), finished rerankers (cache/) and the questions already scored in an unfinished one (cache/*.partial.json).
Add `--reuse-results results.json` to use first-stage results from elsewhere.
`--repo` points at your PHLPost clone; it is only READ (`git rev-parse` and `git status`) before and after.
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from retrieval_eval import rerankers  # noqa: E402,F401 - registers the adapters
from retrieval_eval import rerank_run as rr  # noqa: E402
from retrieval_eval.rerank import DEFAULT_WINDOW, make_progress  # noqa: E402
from retrieval_eval.rerankers import PRECISIONS  # noqa: E402


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out-dir", type=Path, required=True)
    ap.add_argument("--rerankers", nargs="+", default=list(rr.DEFAULT_RERANKERS))
    ap.add_argument("--candidates", nargs="+", default=list(rr.DEFAULT_CANDIDATES), help="first-stage embedders")
    ap.add_argument("--window", type=int, default=DEFAULT_WINDOW)
    ap.add_argument("--precision", default="float32", choices=PRECISIONS)
    ap.add_argument("--repo", type=Path, default=None, help="your PHLPost clone, checked read-only for changes")
    ap.add_argument("--repeat", action="store_true", help="rerank a second time without the cache and compare")
    ap.add_argument("--reuse-results", type=Path, default=None)
    ap.add_argument("--no-progress", action="store_true", help="no progress bar")
    a = ap.parse_args()
    return rr.run_full(a.out_dir, a.rerankers, tuple(a.candidates), a.window, a.precision, a.repo, a.repeat, a.reuse_results,
                       progress=make_progress(not a.no_progress))


if __name__ == "__main__":
    sys.exit(main())
