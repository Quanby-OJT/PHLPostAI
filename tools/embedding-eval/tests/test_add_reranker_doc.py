"""5.4: the stub in docs/adding-a-reranker.md works exactly as documented."""
import re

import pytest

from fakes import BagOfWords
from retrieval_eval import adapters
from retrieval_eval import rerank as rk
from retrieval_eval.cli import main
from retrieval_eval.common import DATA_DIR, PROJECT_ROOT, load_json, write_json
from retrieval_eval.run import run_all

CHUNKS_PATH, DATASET_PATH = DATA_DIR / "v2" / "chunks.json", DATA_DIR / "v2" / "dataset.json"


def doc_text() -> str:
    return (PROJECT_ROOT / "docs" / "adding-a-reranker.md").read_text(encoding="utf-8")


def doc_stub() -> str:
    return re.search(r"## Minimal stub.*?```python\n(.*?)```", doc_text(), re.S).group(1)


def test_stub_from_the_doc_registers_and_reranks():
    before = dict(rk.ALL_RERANKERS)
    try:
        exec(compile(doc_stub(), "docs/adding-a-reranker.md", "exec"), {})
        assert "stub-reranker" in rk.ALL_RERANKERS
        ds, chunks = load_json(DATASET_PATH), load_json(CHUNKS_PATH)["chunks"]
        first = {q["id"]: [c["id"] for c in chunks][:20] for q in ds["questions"]}
        run = rk.run_reranker(rk.ALL_RERANKERS["stub-reranker"](), chunks, ds["questions"], first, "x:dense", cache_dir=None)
        assert run["status"] == "evaluated" and run["input_limit"] == 512 and run["license_review"] == "card"
    finally:
        rk.ALL_RERANKERS.clear(); rk.ALL_RERANKERS.update(before)


def test_documented_commands_work_end_to_end(tmp_path, capsys):
    """Follow the doc's three commands with the stub saved as a file."""
    plugin = tmp_path / "my_reranker.py"
    plugin.write_text(doc_stub(), encoding="utf-8")
    ds = load_json(DATASET_PATH)
    meta = {k: ds[k] for k in ("version", "content_hash", "chunk_snapshot_hash")}
    saved_c, saved_r = dict(adapters.ALL_CANDIDATES), dict(rk.ALL_RERANKERS)
    adapters.ALL_CANDIDATES["bge-m3-dense"] = type("FirstStage", (BagOfWords,), {"name": "bge-m3-dense"})   # stands in for the documented first stage
    try:
        res = run_all(load_json(CHUNKS_PATH)["chunks"], ds["questions"], ["bge-m3-dense"], use_postgres=False, dataset_meta=meta)
        write_json(tmp_path / "results.json", res)
        common = ["--chunks", str(CHUNKS_PATH), "--dataset", str(DATASET_PATH)]
        assert main(["rerank", "--plugin", str(plugin), "--results", str(tmp_path / "results.json"), "--first-stage",
                     "bge-m3-dense:dense", "--window", "20", "--rerankers", "stub-reranker", *common,
                     "--cache-dir", str(tmp_path / "cache"), "--out", str(tmp_path / "results-rerank.json")]) == 0
        assert "stub-reranker: evaluated" in capsys.readouterr().out
        assert main(["report", "--results", str(tmp_path / "results-rerank.json"), "--dataset", str(DATASET_PATH),
                     "--out", str(tmp_path / "report.md")]) == 0
    finally:
        adapters.ALL_CANDIDATES.clear(); adapters.ALL_CANDIDATES.update(saved_c)
        rk.ALL_RERANKERS.clear(); rk.ALL_RERANKERS.update(saved_r)
    rep = (tmp_path / "report.md").read_text(encoding="utf-8")
    assert "stub-reranker" in rep and "no rerank (baseline)" in rep and "Latency and hardware" in rep


def test_the_doc_lists_the_documented_commands_that_exist():
    text = doc_text()
    for needle in ("python -m retrieval_eval run", "python -m retrieval_eval rerank", "python -m retrieval_eval report",
                   "scripts/check_rerankers.py", "unload()"):
        assert needle in text
