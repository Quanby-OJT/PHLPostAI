"""Real-weight check for tasks 3.3 to 3.5 (and 3.2 if OPENAI_API_KEY is set).

Run on a machine that can reach huggingface.co:
    bash scripts/setup.sh .venv-models   # then: .venv-models/bin/pip install -e ".[models]"
    .venv-models/bin/python scripts/check_models.py            # local models only
    OPENAI_API_KEY=... .venv-models/bin/python scripts/check_models.py --openai

Prints a plain-text report to paste back. It uses only the synthetic data in data/.
It sends nothing anywhere except model downloads (and OpenAI embeddings with --openai,
synthetic text only). Failures are printed per candidate and never abort the others.
"""
from __future__ import annotations

import argparse
import os
import platform
import sys
import time
from pathlib import Path

os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

import numpy as np  # noqa: E402

from retrieval_eval.adapters import ALL_CANDIDATES  # noqa: E402
from retrieval_eval.bm25 import BM25  # noqa: E402
from retrieval_eval.common import DATA_DIR, LANGUAGES, load_json  # noqa: E402
from retrieval_eval.metrics import evaluate, evaluate_grouped  # noqa: E402
from retrieval_eval.runner import bm25_rankings, run_candidate  # noqa: E402

EXPECTED = {"embeddinggemma-2": 768, "bge-m3-dense": 1024, "bge-m3-dense+sparse": 1024,
            "blink-multilingual-64M": 256, "multilingual-e5-small": 384,
            "paraphrase-multilingual-MiniLM-L12-v2": 384, "voyage-4-nano": 2048,
            "qwen3-embedding-0.6b": 1024, "openai": 1536,
            "bekko-embedding-v1-a25m": 384, "mlateon": 128, "mslideon": 32768,
            "pplx-embed-v1-0.6b": 1024}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--openai", action="store_true", help="also run the OpenAI reference (needs OPENAI_API_KEY)")
    ap.add_argument("--only", nargs="*", help="candidate names to run")
    ap.add_argument("--data", choices=("v1", "v2"), default="v1",
                    help="v1: 28 chunks (default). v2: the same 128 questions against 128 chunks (100 distractors)")
    a = ap.parse_args()
    names = a.only or ["embeddinggemma-2", "bge-m3-dense", "bge-m3-dense+sparse", "blink-multilingual-64M",
                       "multilingual-e5-small", "voyage-4-nano", "qwen3-embedding-0.6b"]
    if a.openai and "openai" not in names:
        names.append("openai")

    base = DATA_DIR if a.data == "v1" else DATA_DIR / "v2"
    chunks = load_json(base / "chunks.json")["chunks"]
    ds = load_json(base / "dataset.json")
    qs = ds["questions"]
    print(f"python {platform.python_version()} on {platform.platform()}")
    print(f"dataset {ds['version']} hash {ds['content_hash'][:12]}, {len(qs)} questions, {len(chunks)} chunks (PROVISIONAL, unreviewed)")
    from importlib import metadata
    for lib in ("torch", "torchvision", "Pillow", "transformers", "sentence-transformers", "FlagEmbedding",
                "model2vec", "numpy"):
        try:
            print(f"  {lib} {metadata.version(lib)}")
        except metadata.PackageNotFoundError:
            print(f"  {lib} NOT INSTALLED")
    kw = {"bm25": bm25_rankings(chunks, qs)}
    bad = 0
    for name in names:
        print(f"\n=== {name} ===")
        cand = ALL_CANDIDATES[name]()
        t = time.time()
        r = run_candidate(cand, chunks, qs, keyword=kw)
        if r["status"] != "evaluated":
            bad += 1
            print("NOT EVALUATED:", r["error"])
            print(r["traceback"])
            continue
        print(f"ok in {time.time() - t:.0f}s; config: {r['config']}")
        size = cand.vector_size
        if hasattr(cand, "score_matrix"):          # multi-vector: finite scores stand in for the vector check
            finite = bool(np.isfinite(cand.score_matrix(["Synthetic check sentence."], ["Another sentence."])).all())
        else:
            d = cand.embed_documents(["Synthetic check sentence."], [""])
            finite = bool(np.isfinite(d).all())
        print(f"vector size {size} (expected {EXPECTED[name]}): {'OK' if size == EXPECTED[name] else 'MISMATCH'}; finite: {finite}")
        bad += (size != EXPECTED[name]) or (not finite)
        rk = r["rankings"]["dense"]
        for k in (5, 10):
            m = r["metrics"]["dense"][k]
            f = r["metrics"]["dense+bm25"][k]
            print(f"  k={k:<2} embedder alone hit {m['hit']:.3f} mrr {m['mrr']:.3f} p {m['precision']:.3f} r {m['recall']:.3f} | "
                  f"+bm25 (RRF) hit {f['hit']:.3f} mrr {f['mrr']:.3f}  (n={m['n']})")
        per = evaluate_grouped(rk, qs, lambda q: q["language"])
        print("  per language, k=10 hit/mrr (n):", "; ".join(
            f"{l} {per[l][10]['hit']:.2f}/{per[l][10]['mrr']:.2f} ({per[l][10]['n']})" for l in LANGUAGES))
    print("\nSUMMARY:", "all checks passed" if bad == 0 else f"{bad} problem(s) above")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
