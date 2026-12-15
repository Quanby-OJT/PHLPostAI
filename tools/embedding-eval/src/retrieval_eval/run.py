"""End-to-end run over the dataset: keyword methods alone, and each candidate alone and fused."""
from __future__ import annotations

import datetime as dt
import json
from pathlib import Path

from .adapters import ALL_CANDIDATES
from .bm25 import BM25
from .metrics import KS, evaluate
from .runner import bm25_rankings, postgres_rankings, run_candidate


def keyword_rankings(chunks, questions, use_postgres: bool = True, pg_dsn: str | None = None) -> tuple[dict, dict]:
    """Return ({method: rankings}, {method: error}). Postgres methods need a local server and psycopg."""
    out, errors = {"bm25": bm25_rankings(chunks, questions)}, {}
    if use_postgres:
        try:
            from .pgkeyword import PostgresKeyword, scratch_database, scratch_postgres
            with (scratch_database(pg_dsn) if pg_dsn else scratch_postgres()) as conninfo:
                pg = PostgresKeyword(conninfo, chunks)
                for cfg in ("english", "simple"):
                    out[f"pg-{cfg}"] = postgres_rankings(pg, cfg, questions)
                pg.close()
        except Exception as e:  # noqa: BLE001
            errors["postgres"] = f"{type(e).__name__}: {e}"
    return out, errors


def load_plugin(path: Path) -> None:
    """Execute a user-written Python file that registers candidates. It is run with your privileges."""
    import importlib.util
    spec = importlib.util.spec_from_file_location(f"retrieval_eval_plugin_{Path(path).stem}", path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)


def library_versions() -> dict:
    from importlib import metadata
    out = {}
    for lib in ("numpy", "torch", "transformers", "sentence-transformers", "FlagEmbedding", "model2vec", "openai", "psycopg", "huggingface_hub", "tokenizers"):
        try:
            out[lib] = metadata.version(lib)
        except metadata.PackageNotFoundError:
            pass
    return out


def run_all(chunks, questions, candidate_names, use_postgres=True, ks=KS, pg_dsn=None, dataset_meta=None) -> dict:
    kw, kw_errors = keyword_rankings(chunks, questions, use_postgres, pg_dsn)
    results = []
    for name in candidate_names:
        cand = ALL_CANDIDATES[name]()
        results.append(run_candidate(cand, chunks, questions, keyword=kw, ks=ks))
    return {
        "date": dt.date.today().isoformat(),
        "dataset": dataset_meta or {},
        "n_chunks": len(chunks),
        "libraries": library_versions(),
        "python": __import__("platform").python_version(),
        "ks": list(ks),
        "keyword": {m: evaluate(r, questions, ks) for m, r in kw.items()},
        "keyword_errors": kw_errors,
        "candidates": [{k: v for k, v in r.items() if k != "rankings"} for r in results],
        "rankings": {r["candidate"]: r["rankings"] for r in results if r["status"] == "evaluated"},
        "keyword_rankings": kw,
    }


def dump(results: dict, path: Path) -> None:
    Path(path).write_text(json.dumps(results, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
