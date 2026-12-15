"""The one-command pilot script: its checks and its setup are exercised without Docker or a real service.
The full run (local pgvector, stand-in provider, stand-in bge-m3, both embedders, resume) was done by hand on Linux."""
import importlib.util
import socket
import sys
from pathlib import Path

import pytest

from retrieval_eval.common import PROJECT_ROOT

spec = importlib.util.spec_from_file_location("run_e2e_pilot", PROJECT_ROOT / "scripts" / "run_e2e_pilot.py")
pilot = importlib.util.module_from_spec(spec)
sys.modules["run_e2e_pilot"] = pilot
spec.loader.exec_module(pilot)


class A:
    redis_url = "redis://127.0.0.1:6380/11"
    port = 18030
    model = "gpt-4o-mini"
    openai_base_url = None
    bge_revision = None


def test_postgres_commands_for_docker_and_override():
    d = pilot.Postgres("philpost_ai-postgres", 5433, None, None)
    cmd = d._cmd("db1", ["-f", "-"], True)
    assert cmd[:6] == ["docker", "exec", "-i", "philpost_ai-postgres", "psql", "-U"] and "ON_ERROR_STOP=1" in cmd and cmd[-4:] == ["-d", "db1", "-f", "-"]
    o = pilot.Postgres("x", 5433, "psql -h /tmp/pg -U postgres", "postgresql://postgres@127.0.0.1:5433")
    assert o._cmd(None, ["-c", "SELECT 1"], False)[:5] == ["psql", "-h", "/tmp/pg", "-U", "postgres"]
    assert o.dsn("phlpost_e2e_bge") == "postgresql://postgres@127.0.0.1:5433/phlpost_e2e_bge"


@pytest.mark.parametrize("emb,translate", [("openai", True), ("bge-m3-padded", False)])
def test_service_env_pins_everything_the_run_checks(emb, translate):
    env = pilot.service_env(A, emb, translate, "postgresql://x/phlpost_e2e_x", "k", "s", None)
    assert env["EMBEDDING_MODEL"] == pilot.MODELS[emb] and env["EMBEDDING_DIMENSIONS"] == "1536"
    assert env["EVAL_TRANSLATE_QUERY"] == ("true" if translate else "false")
    assert env["RAG_PROFILE"] == "baseline" and env["CACHE_ENABLED"] == "false"
    assert env["ROUTING_MIN_TOP_SIMILARITY"] == "0" and env["ANTHROPIC_API_KEY"] == ""
    assert env["GENERATION_MODEL"] == "gpt-4o-mini" and "OPENAI_BASE_URL" not in env


def test_databases_must_be_throwaway(tmp_path):
    with pytest.raises(SystemExit):
        pilot.ensure_database(pilot.Postgres("c", 1, "true", None), "postgres", tmp_path)


def test_work_folder_inside_the_repo_is_refused(tmp_path, capsys):
    repo = tmp_path / "PHLPost"
    (repo / "apps" / "rag" / "app").mkdir(parents=True)
    with pytest.raises(SystemExit):
        pilot.main(["--phlpost-repo", str(repo), "--work", str(repo / "x")])
    assert "inside your PHLPost repo" in capsys.readouterr().out


def test_not_a_phlpost_repo_is_refused(tmp_path, capsys):
    a = pilot.argparse.Namespace(phlpost_repo=tmp_path, psql_prefix="true", redis_url=A.redis_url, port=1, openai_base_url=None)
    with pytest.raises(SystemExit):
        pilot.preflight(a, pilot.Postgres("c", 1, "true", None))
    assert "does not look like the PHLPost repo" in capsys.readouterr().out


@pytest.mark.skipif(sys.platform == "win32", reason="uses the POSIX `true` and `git`")
def test_missing_redis_and_busy_port_are_reported(tmp_path, capsys):
    repo = tmp_path / "PHLPost"
    (repo / "apps" / "rag" / "app").mkdir(parents=True)
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    free = s.getsockname()[1]
    s.close()
    a = pilot.argparse.Namespace(phlpost_repo=repo, psql_prefix="true", redis_url=f"redis://127.0.0.1:{free}/0", port=18030,
                                 openai_base_url="http://x/v1")
    with pytest.raises(SystemExit):
        pilot.preflight(a, pilot.Postgres("c", 1, "true", None))
    assert "Redis is not reachable" in capsys.readouterr().out
    with socket.socket() as srv:  # a live "redis" and a busy service port
        srv.bind(("127.0.0.1", 0)); srv.listen(2)
        port = srv.getsockname()[1]
        a.redis_url, a.port = f"redis://127.0.0.1:{port}/0", port
        with pytest.raises(SystemExit):
            pilot.preflight(a, pilot.Postgres("c", 1, "true", None))
        assert "already in use" in capsys.readouterr().out


def test_openai_key_sources(tmp_path, monkeypatch):
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    repo = tmp_path
    (repo / "apps" / "rag").mkdir(parents=True)
    (repo / "apps" / "rag" / ".env").write_text('OPENAI_API_KEY="sk-real"\n', encoding="utf-8")
    assert pilot.openai_key(repo, None) == "sk-real"
    monkeypatch.setenv("OPENAI_API_KEY", "sk-env")
    assert pilot.openai_key(repo, None) == "sk-env"
    (repo / "apps" / "rag" / ".env").write_text("OPENAI_API_KEY=sk-your-openai-api-key\n", encoding="utf-8")
    monkeypatch.delenv("OPENAI_API_KEY")
    with pytest.raises(SystemExit):
        pilot.openai_key(repo, None)


def test_patch_ships_with_the_scripts_and_names_the_expected_files():
    text = pilot.PATCH.read_text(encoding="utf-8")
    for f in pilot.PATCHED_FILES:
        assert f"b/{f}" in text, f
    assert text.count("\ndiff --git") + 1 == 7  # four app files, the loader, its package file and the test


def test_docker_host_port_is_read_not_assumed(monkeypatch):
    out = {"v": b"0.0.0.0:5544\n[::]:5544\n"}
    monkeypatch.setattr(pilot, "run", lambda cmd, **kw: pilot.subprocess.CompletedProcess(cmd, 0, out["v"], b""))
    pg = pilot.Postgres("c", 5433, None, None)
    assert pg.host_port() == 5544
    out["v"] = b""
    with pytest.raises(SystemExit):
        pg.host_port()
