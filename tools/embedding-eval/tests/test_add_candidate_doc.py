"""4.4: the stub in docs/adding-a-candidate.md works exactly as documented."""
import re

from retrieval_eval import adapters
from retrieval_eval.common import DATA_DIR, PROJECT_ROOT, load_json
from retrieval_eval.report import build_report
from retrieval_eval.run import run_all

DATASET = load_json(DATA_DIR / "dataset.json")
CHUNKS = load_json(DATA_DIR / "chunks.json")["chunks"]


def doc_stub() -> str:
    text = (PROJECT_ROOT / "docs" / "adding-a-candidate.md").read_text(encoding="utf-8")
    return re.search(r"## Minimal stub.*?```python\n(.*?)```", text, re.S).group(1)


def test_stub_from_the_doc_registers_runs_and_reports():
    before = dict(adapters.ALL_CANDIDATES)
    try:
        exec(compile(doc_stub(), "docs/adding-a-candidate.md", "exec"), {})
        assert "stub" in adapters.ALL_CANDIDATES
        res = run_all(CHUNKS, DATASET["questions"], ["stub"], use_postgres=False)
        assert res["candidates"][0]["status"] == "evaluated" and res["candidates"][0]["vector_size"] == 8
        assert "stub embedder alone" in build_report(DATASET, res)
    finally:
        adapters.ALL_CANDIDATES.clear(); adapters.ALL_CANDIDATES.update(before)


def test_stub_works_through_the_cli_plugin_option(tmp_path):
    from retrieval_eval.cli import main
    plugin = tmp_path / "my_stub.py"
    plugin.write_text(doc_stub(), encoding="utf-8")
    out, report = tmp_path / "results.json", tmp_path / "report.md"
    before = dict(adapters.ALL_CANDIDATES)
    try:
        assert main(["run", "--plugin", str(plugin), "--candidates", "stub", "--no-postgres", "--out", str(out)]) == 0
        assert main(["report", "--results", str(out), "--out", str(report)]) == 0
    finally:
        adapters.ALL_CANDIDATES.clear(); adapters.ALL_CANDIDATES.update(before)
    assert "stub embedder alone" in report.read_text(encoding="utf-8")
