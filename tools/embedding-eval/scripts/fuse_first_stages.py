"""Fuse two embedders (e.g. bge-m3 and voyage-4-nano) and compare with each alone. No model runs here.

    python scripts/fuse_first_stages.py --results runs/colab/first-stage.json runs/voyage.json \
        --a bge-m3-dense:dense --b voyage-4-nano:dense --out reports/fuse-bge-voyage.md

`--results` takes one or more results JSON files from `run`; their rankings are merged by candidate name, so the two
candidates may come from different files. All files must be on the same dataset and chunk snapshot.
"""
from __future__ import annotations

import argparse
from pathlib import Path

from retrieval_eval.combine import combine_report
from retrieval_eval.common import DATA_DIR, load_json


def pick(rankings: dict, spec: str) -> dict:
    cand, _, method = spec.partition(":")
    method = method or "dense"
    try:
        return rankings[cand][method]
    except KeyError:
        raise SystemExit(f"{spec!r} not found; candidates with rankings: "
                         f"{ {c: sorted(m) for c, m in rankings.items()} }")


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--results", type=Path, nargs="+", required=True)
    ap.add_argument("--a", required=True, help="first candidate, `<candidate>:<method>`")
    ap.add_argument("--b", required=True, help="second candidate")
    ap.add_argument("--dataset", type=Path, default=DATA_DIR / "v2" / "dataset.json")
    ap.add_argument("--out", type=Path, required=True)
    args = ap.parse_args(argv)
    ds = load_json(args.dataset)
    merged: dict = {}
    for p in args.results:
        res = load_json(p)
        if res.get("dataset", {}).get("chunk_snapshot_hash") != ds["chunk_snapshot_hash"]:
            raise SystemExit(f"{p} was made on a different chunk snapshot than {args.dataset}")
        for cand, methods in res.get("rankings", {}).items():
            merged.setdefault(cand, {}).update(methods)
    qids = {q["id"] for q in ds["questions"]}
    ra, rb = pick(merged, args.a), pick(merged, args.b)
    if not qids <= set(ra) or not qids <= set(rb):
        raise SystemExit("a candidate has no ranking for some questions of this dataset")
    text = combine_report(ds, args.a, ra, args.b, rb)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(text, encoding="utf-8")
    print(f"wrote {args.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
