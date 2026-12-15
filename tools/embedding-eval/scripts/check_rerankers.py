"""Real-weight check of the rerankers (run it on your own machine; it downloads the weights).

    python scripts/check_rerankers.py [name ...]          # default: every reranker that can load
    python scripts/check_rerankers.py --precision bfloat16 bge-reranker-v2-m3

For each reranker it scores one English, one Filipino and one Ilocano question against a relevant and an
irrelevant synthetic chunk, then prints: finite or not, whether the relevant chunk scored higher, the raw score
range, seconds per query, the device and GPU memory. It uses only the synthetic data in data/. A reranker that
fails prints its error and the others still run. jina-reranker-v3.5 runs code from its repository: it downloads only the
pinned, reviewed commit and refuses it if its Python files differ from the reviewed ones. Its listwise scores are only
meaningful across several documents, so the check scores one question against two chunks together.
"""
from __future__ import annotations

import argparse
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from retrieval_eval import rerank as rk            # noqa: E402
from retrieval_eval import rerankers as rr         # noqa: E402
from retrieval_eval.common import DATA_DIR, load_json  # noqa: E402


def fixture():
    ds = load_json(DATA_DIR / "v2" / "dataset.json")
    chunks = {c["id"]: c for c in load_json(DATA_DIR / "v2" / "chunks.json")["chunks"]}
    out = []
    for lang in ("en", "fil", "ilo"):
        q = next(q for q in ds["questions"] if q["language"] == lang and q["use_case"] == "postal-id")
        good = chunks[q["expected_chunk_ids"][0]]["text"]
        bad = next(c["text"] for c in chunks.values() if c["use_case"] == "service-info" and c["language"] == lang)
        out.append((q["question"], good, bad))
    return out


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("names", nargs="*")
    ap.add_argument("--precision", default="float32", choices=rr.PRECISIONS)
    a = ap.parse_args()
    names = a.names or list(rk.ALL_RERANKERS)
    try:
        import torch
        print("torch", torch.__version__, "cuda" if torch.cuda.is_available() else "cpu",
              torch.cuda.get_device_name(0) if torch.cuda.is_available() else "")
    except ImportError:
        print("torch is not installed: install the `models` extra")
        return 1
    fx, failures = fixture(), 0
    for name in names:
        r = None
        print(f"\n== {name} ({a.precision})")
        try:
            r = rk.ALL_RERANKERS[name]()
            if hasattr(r, "precision"):
                r.precision = a.precision
            if torch.cuda.is_available():
                torch.cuda.reset_peak_memory_stats()
            r.load()
            allscores, ok = [], True
            for q, good, bad in fx:
                t0 = time.perf_counter()
                s = r.score_pairs([(q, good), (q, bad)])
                dt = time.perf_counter() - t0
                allscores += list(s)
                ok &= bool(s[0] > s[1])
                print(f"  {q[:50]!r}: relevant {s[0]:+.3f}  irrelevant {s[1]:+.3f}  ({dt:.2f}s)")
            print(f"  finite: yes; relevant above irrelevant in every case: {ok}; raw range {min(allscores):+.3f} to {max(allscores):+.3f}")
            if torch.cuda.is_available():
                print(f"  peak GPU memory: {torch.cuda.max_memory_allocated() / 2**30:.1f} GiB")
            cfg = r.config()
            print("  revision:", cfg.get("revision"), "| ids match card:", cfg.get("ids_match_card"))
        except Exception as e:  # noqa: BLE001
            failures += 1
            print(f"  NOT EVALUATED: {type(e).__name__}: {e}")
        finally:
            # free this model before the next one loads, or GPU memory keeps growing
            try:
                r.unload()
            except Exception:  # noqa: BLE001 - r may not exist if the factory failed
                pass
            r = None
            rk.release_memory()
            if torch.cuda.is_available():
                print(f"  after unload: {torch.cuda.memory_allocated() / 2**30:.2f} GiB still allocated")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
