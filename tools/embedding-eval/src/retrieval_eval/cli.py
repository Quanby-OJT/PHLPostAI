"""Command line: python -m retrieval_eval <command>."""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

from .chunks import build_snapshot
from .common import DATA_DIR, load_json, write_json
from .dataset import build_dataset
from .dataset_report import status_markdown
from .filtering import drop_unretrievable
from .validate import validate_dataset, validate_snapshot

D_SOURCE = DATA_DIR / "source" / "knowledge.yaml"
D_DRAFTS = DATA_DIR / "source" / "questions.yaml"
D_CHUNKS = DATA_DIR / "chunks.json"
D_DATASET = DATA_DIR / "dataset.json"
# chunk snapshot version 2 (add-reranker-eval): the same questions over knowledge.yaml plus ~100 distractors
D_DISTRACTORS = DATA_DIR / "source" / "distractors.yaml"
D_CHUNKS_V2 = DATA_DIR / "v2" / "chunks.json"
D_DATASET_V2 = DATA_DIR / "v2" / "dataset.json"
# end-to-end embedder eval (add-e2e-embedder-eval): 192 retrieval-routed questions over snapshot 2
D_E2E_SOURCE = DATA_DIR / "source" / "e2e_questions.yaml"
D_E2E = DATA_DIR / "e2e" / "questions.json"


def main(argv=None) -> int:
    p = argparse.ArgumentParser(prog="retrieval_eval")
    sub = p.add_subparsers(dest="cmd", required=True)
    b = sub.add_parser("build-chunks", help="build the chunk snapshot from the knowledge source")
    b.add_argument("--source", type=Path, action="append", default=None,
                   help="knowledge source YAML; repeat to combine several (default: data/source/knowledge.yaml)")
    b.add_argument("--snapshot-version", default=None,
                   help="record this snapshot version (version 1, data/chunks.json, records none)")
    b.add_argument("--out", type=Path, default=D_CHUNKS)
    d = sub.add_parser("build-dataset", help="resolve question drafts into the dataset")
    d.add_argument("--drafts", type=Path, default=D_DRAFTS)
    d.add_argument("--chunks", type=Path, default=D_CHUNKS)
    d.add_argument("--out", type=Path, default=D_DATASET)
    v = sub.add_parser("validate", help="validate the chunk snapshot and dataset")
    v.add_argument("--chunks", type=Path, default=D_CHUNKS)
    v.add_argument("--dataset", type=Path, default=D_DATASET)
    f = sub.add_parser("drop-unretrievable", help="drop questions no candidate retrieves")
    f.add_argument("--results", type=Path, required=True,
                   help="JSON {candidate: {question_id: [ranked chunk ids]}} of evaluated candidates")
    f.add_argument("--k", type=int, default=10)
    f.add_argument("--dataset", type=Path, default=D_DATASET)
    f.add_argument("--out", type=Path, required=True)
    u = sub.add_parser("run", help="run candidates and keyword methods; writes a results JSON")
    u.add_argument("--candidates", nargs="*", default=["embeddinggemma-2", "bge-m3-dense", "bge-m3-dense+sparse",
                                                         "blink-multilingual-64M", "openai"])
    u.add_argument("--no-postgres", action="store_true")
    u.add_argument("--plugin", type=Path, action="append", default=[],
                   help="a Python file that registers extra candidates in ALL_CANDIDATES (see docs/adding-a-candidate.md)")
    u.add_argument("--pg-dsn", default=None,
                   help="use an existing server (e.g. Docker) via this admin DSN; a temporary database is created and dropped")
    u.add_argument("--chunks", type=Path, default=D_CHUNKS)
    u.add_argument("--dataset", type=Path, default=D_DATASET)
    u.add_argument("--out", type=Path, required=True)
    rr = sub.add_parser("rerank", help="rerank one first stage of a results JSON with rerankers; adds a `rerank` block")
    rr.add_argument("--results", type=Path, required=True, help="results JSON from `run`")
    rr.add_argument("--first-stage", required=True, help="`<candidate>:<method>`, e.g. bge-m3-dense:dense, or keyword:bm25")
    rr.add_argument("--window", type=int, default=20)
    rr.add_argument("--rerankers", nargs="+", required=True)
    rr.add_argument("--plugin", type=Path, action="append", default=[],
                    help="a Python file that registers rerankers in rerank.ALL_RERANKERS")
    rr.add_argument("--cache-dir", type=Path, default=None, help="score cache (default: cache/rerank)")
    rr.add_argument("--chunks", type=Path, default=D_CHUNKS)
    rr.add_argument("--dataset", type=Path, default=D_DATASET)
    rr.add_argument("--out", type=Path, required=True)
    rp = sub.add_parser("report", help="write the comparison report from a results JSON")
    rp.add_argument("--results", type=Path, required=True)
    rp.add_argument("--dataset", type=Path, default=D_DATASET)
    rp.add_argument("--out", type=Path, required=True)
    cr = sub.add_parser("compare-runs", help="check that two results JSONs agree within a tolerance")
    cr.add_argument("a", type=Path)
    cr.add_argument("b", type=Path)
    cr.add_argument("--tol", type=float, default=0.005)
    e = sub.add_parser("build-e2e", help="build the end-to-end question set (retrieval-routed, with reference answers)")
    e.add_argument("--source", type=Path, default=D_E2E_SOURCE)
    e.add_argument("--dataset", type=Path, default=D_DATASET_V2)
    e.add_argument("--chunks", type=Path, default=D_CHUNKS_V2)
    e.add_argument("--out", type=Path, default=D_E2E)
    ev = sub.add_parser("validate-e2e", help="validate the end-to-end question set")
    ev.add_argument("--questions", type=Path, default=D_E2E)
    ev.add_argument("--chunks", type=Path, default=D_CHUNKS_V2)
    r = sub.add_parser("dataset-report", help="print the provisional label and review counts")
    r.add_argument("--dataset", type=Path, default=D_DATASET)
    a = p.parse_args(argv)

    if a.cmd == "build-chunks":
        snap = build_snapshot(a.source or [D_SOURCE], a.snapshot_version)
        a.out.parent.mkdir(parents=True, exist_ok=True)
        write_json(a.out, snap)
        n_x = sum(1 for c in snap["chunks"] if c.get("distractor"))
        print(f"{len(snap['chunks'])} chunks ({n_x} distractors), snapshot "
              f"{snap.get('version', '1')} {snap['snapshot_hash'][:12]} -> {a.out}")
    elif a.cmd == "build-dataset":
        prev = load_json(a.out) if a.out.exists() else None
        ds = build_dataset(a.drafts, load_json(a.chunks), prev)
        a.out.parent.mkdir(parents=True, exist_ok=True)
        write_json(a.out, ds)
        print(f"{len(ds['questions'])} questions, version {ds['version']}, hash {ds['content_hash'][:12]} -> {a.out}")
    elif a.cmd == "build-e2e":
        from .e2e_dataset import build_e2e, validate_e2e
        snap = load_json(a.chunks)
        qs = build_e2e(a.source, load_json(a.dataset), snap)
        errors = validate_e2e(qs, snap)
        for err in errors:
            print("ERROR", err)
        if errors:
            return 1
        a.out.parent.mkdir(parents=True, exist_ok=True)
        write_json(a.out, qs)
        print(f"{len(qs['questions'])} questions, version {qs['version']}, hash {qs['content_hash'][:12]}, "
              f"{len(qs['excluded_existing'])} existing excluded, {len(qs['rejected_new'])} new rejected, "
              f"{len(qs['spares'])} spares -> {a.out}")
    elif a.cmd == "validate-e2e":
        from .e2e_dataset import validate_e2e
        errors = validate_e2e(load_json(a.questions), load_json(a.chunks))
        for err in errors:
            print("ERROR", err)
        print("OK" if not errors else f"{len(errors)} error(s)")
        return 1 if errors else 0
    elif a.cmd == "validate":
        snap = load_json(a.chunks)
        errors = validate_snapshot(snap) + validate_dataset(load_json(a.dataset), snap)
        for e in errors:
            print("ERROR", e)
        print("OK" if not errors else f"{len(errors)} error(s)")
        return 1 if errors else 0
    elif a.cmd == "drop-unretrievable":
        ds = drop_unretrievable(load_json(a.dataset), load_json(a.results), a.k)
        write_json(a.out, ds)
        print(f"kept {len(ds['questions'])}, dropped {len(ds['dropped'])} -> {a.out}")
    elif a.cmd == "run":
        from .run import dump, load_plugin, run_all
        for plugin in a.plugin:
            load_plugin(plugin)
        ds = load_json(a.dataset)
        meta = {k: ds[k] for k in ("version", "content_hash", "chunk_snapshot_hash")}
        res = run_all(load_json(a.chunks)["chunks"], ds["questions"], a.candidates, not a.no_postgres, pg_dsn=a.pg_dsn,
                      dataset_meta=meta)
        dump(res, a.out)
        for c in res["candidates"]:
            print(f"{c['candidate']}: {c['status']}" + (f" ({c['error']})" if c["status"] != "evaluated" else ""))
        for m, e in res["keyword_errors"].items():
            print(f"keyword {m}: not evaluated ({e})")
    elif a.cmd == "rerank":
        from . import rerank as rk
        from . import rerankers  # noqa: F401 - registers the open-weights adapters
        from .run import dump, load_plugin
        for plugin in a.plugin:
            load_plugin(plugin)
        res, ds = load_json(a.results), load_json(a.dataset)
        if res.get("dataset", {}).get("content_hash") != ds["content_hash"] or \
                res.get("dataset", {}).get("chunk_snapshot_hash") != ds["chunk_snapshot_hash"]:
            print("ERROR the results were produced on a different dataset or chunk snapshot")
            return 1
        unknown = [n for n in a.rerankers if n not in rk.ALL_RERANKERS]
        if unknown:
            print(f"ERROR unknown rerankers {unknown}; known: {sorted(rk.ALL_RERANKERS)}")
            return 1
        block = rk.rerank_all(res, load_json(a.chunks)["chunks"], ds["questions"],
                              [rk.ALL_RERANKERS[n]() for n in a.rerankers], a.first_stage, a.window,
                              a.cache_dir or rk.DEFAULT_CACHE, progress=rk.make_progress(True))
        rk.add_block(res, block)
        dump(res, a.out)
        for r in block["runs"]:
            print(f"{r['reranker']}: {r['status']}" + (f" ({r['error']})" if r["status"] != "evaluated" else
                                                      " (cache)" if r["cache_hit"] else ""))
    elif a.cmd == "report":
        from .report import build_report
        a.out.write_text(build_report(load_json(a.dataset), load_json(a.results)), encoding="utf-8")
        print(f"report -> {a.out}")
    elif a.cmd == "compare-runs":
        from .report import compare_runs
        ok, worst, problems = compare_runs(load_json(a.a), load_json(a.b), a.tol)
        for pr in problems:
            print("DIFF", pr)
        print(f"{'REPRODUCED' if ok else 'NOT REPRODUCED'}: largest metric difference {worst:.6f}, tolerance {a.tol}")
        return 0 if ok else 1
    elif a.cmd == "dataset-report":
        sys.stdout.write(status_markdown(load_json(a.dataset)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
