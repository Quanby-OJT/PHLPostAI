"""3.3: the run guide's commands work as written against the stand-in service."""
import json
import os
import re
import shlex
import subprocess
import sys
from pathlib import Path

import pytest

from retrieval_eval.common import DATA_DIR, PROJECT_ROOT, load_json

sys.path.insert(0, str(Path(__file__).parent))
from fake_pipeline import SECRET, FakeRag  # noqa: E402

GUIDE = (PROJECT_ROOT / "docs" / "e2e-run-guide-windows.md").read_text(encoding="utf-8")
CHUNKS = load_json(DATA_DIR / "v2" / "chunks.json")


def guide_command(script: str) -> list[str]:
    line = next(l for l in GUIDE.splitlines() if l.startswith(f"python scripts/{script}"))
    return shlex.split(line.replace("<USD per 1M input tokens>", "0.15").replace("<USD per 1M output tokens>", "0.60"))


def test_guide_has_notice_and_every_step():
    assert GUIDE.splitlines()[2].startswith("> PROVISIONAL")
    for needle in ("e2e-phlpost-copy.patch", "BAAI/bge-m3+pad1536", "EVAL_TRANSLATE_QUERY", "CACHE_ENABLED = 'false'",
                   "ROUTING_MIN_TOP_SIMILARITY", "eval_e2e.load_corpus", "run_e2e_arm.py", "e2e_pilot_report.py",
                   "RAG_PROFILE = 'baseline'", "run_e2e_pilot.py", "--check-only", "does not start until you have read"):
        assert needle in GUIDE, needle


def test_documented_flags_exist_in_the_scripts():
    sources = "".join((PROJECT_ROOT / "scripts" / s).read_text(encoding="utf-8")
                      for s in ("run_e2e_arm.py", "e2e_pilot_report.py"))
    flags = set(re.findall(r"(?<![\w-])(--[a-z][a-z0-9-]+)", GUIDE))
    # flags of other tools in the guide (git, drizzle, uvicorn, uv) are not the scripts' own
    foreign = {"--phlpost-repo", "--work", "--check-only", "--full", "--price-in-x", "--short", "--branch", "--ignore-whitespace", "--filter", "--factory", "--host", "--port", "--chunks", "--stamp", "--reset"}
    missing = [f for f in sorted(flags - foreign) if f'"{f}"' not in sources]
    assert not missing, missing
    assert '"--full"' in (PROJECT_ROOT / "scripts" / "run_e2e_pilot.py").read_text(encoding="utf-8")


def test_pilot_steps_run_as_documented(tmp_path):
    rag_on = FakeRag(CHUNKS["chunks"])
    rag_off = FakeRag(CHUNKS["chunks"], translate=False)
    url_on, url_off = rag_on.start(), rag_off.start()
    stamp = tmp_path / "corpus-openai.json"
    stamp.write_text(json.dumps({"chunk_snapshot_hash": CHUNKS["snapshot_hash"], "embedding_model": "text-embedding-3-large"}))
    env = {**os.environ, "RAG_SERVICE_TOKEN_SECRET": SECRET}
    runs = tmp_path / "runs"

    def run_step(translate_url, extra, command):
        cmd = [sys.executable, str(PROJECT_ROOT / "scripts" / "run_e2e_arm.py")] + command[2:]
        cmd = [str(tmp_path / "runs") if c == "runs/e2e" else str(stamp) if c == "runs/corpus-openai.json" else c for c in cmd]
        cmd += ["--url", translate_url] + extra
        return subprocess.run(cmd, env=env, capture_output=True, text=True)

    try:
        base = guide_command("run_e2e_arm.py")
        assert run_step(url_on, [], base).returncode == 0
        off = [c for c in base]
        off[off.index("on")] = "off"
        assert run_step(url_off, ["--mode", "retrieve"], off).returncode == 0
        assert run_step(url_off, [], off).returncode == 0
        # a translated arm against the untranslated service stops, as the guide's troubleshooting says
        bad = run_step(url_off, [], base[:-1] + ["--run-id", "r9", "--pilot"])
        assert bad.returncode == 1 and "STOPPED: translate switch is False" in bad.stderr
        report = [sys.executable, str(PROJECT_ROOT / "scripts" / "e2e_pilot_report.py")] + guide_command("e2e_pilot_report.py")[2:]
        report = [str(runs) if c == "runs/e2e" else str(runs / "pilot-report.md") if c == "runs/e2e/pilot-report.md" else c for c in report]
        res = subprocess.run(report, capture_output=True, text=True)
        assert res.returncode == 0, res.stderr
        md = (runs / "pilot-report.md").read_text(encoding="utf-8")
        assert "Projected total" in md and "0.15 USD per million input tokens" in md and "ASSUMED" not in md
    finally:
        rag_on.stop()
        rag_off.stop()
