"""One command for the end-to-end pilot (task 3.4) and, with --full, the full run (task 6.1).

  python scripts/run_e2e_pilot.py --phlpost-repo C:\\path\\to\\PHLPost [--work C:\\work\\e2e] [--price-in 0.15 --price-out 0.60]

It does everything the run guide describes: a throwaway copy of your PHLPost repo with the evaluation patch,
the Python environment, two throwaway databases, the corpus for each embedder, the RAG service for each arm,
the 10 pilot questions through every arm, and the pilot report. Your PHLPost repo is only read. Run it again
after an interruption and it continues. `--check-only` runs the checks and stops.

It needs: git, uv, Docker with your PostgreSQL container running, and a Redis on the address in --redis-url.
Standard library only.
"""
from __future__ import annotations

import argparse
import json
import os
import secrets
import shutil
import socket
import subprocess
import sys
import time
import urllib.parse
import urllib.request
import zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "src"))

from retrieval_eval.common import DATA_DIR, load_json  # noqa: E402
from retrieval_eval.e2e_cost import Prices, report_markdown  # noqa: E402
from retrieval_eval import e2e_full  # noqa: E402
from retrieval_eval.e2e_run import Arm, Expect, RunError, Service, load_questions, run_arm, select_pilot  # noqa: E402

PATCH = HERE / "e2e" / "phlpost-copy.patch"
DATABASES = {"openai": "phlpost_e2e_openai", "bge-m3-padded": "phlpost_e2e_bge"}
MODELS = {"openai": "text-embedding-3-large", "bge-m3-padded": "BAAI/bge-m3+pad1536"}
BGE_PACKAGES = ["FlagEmbedding==1.4.2", "torch==2.15.0", "transformers==5.27.0"]
PATCHED_FILES = ["apps/rag/app/config.py", "apps/rag/app/embeddings.py", "apps/rag/app/generation.py",
                 "apps/rag/app/retrieval.py", "apps/rag/eval_e2e/load_corpus.py"]


class Stop(SystemExit):
    pass


def say(msg: str) -> None:
    print(msg, flush=True)


def step(n: int, total: int, title: str) -> None:
    say(f"\n[{n}/{total}] {title}")


def fail(what: str, fix: str) -> None:
    say(f"\nSTOPPED: {what}\nWhat to do: {fix}")
    raise Stop(1)


def run(cmd: list[str], *, cwd: Path | None = None, env: dict | None = None, input: bytes | None = None,
        check: bool = True, quiet: bool = False) -> subprocess.CompletedProcess:
    try:
        p = subprocess.run(cmd, cwd=cwd, env=env, input=input, capture_output=True)
    except FileNotFoundError:
        fail(f"'{cmd[0]}' was not found", f"install {cmd[0]} and make sure it is on your PATH")
    if check and p.returncode != 0:
        tail = (p.stderr or p.stdout).decode(errors="replace").strip()[-1200:]
        fail(f"command failed: {' '.join(cmd[:4])} ...\n{tail}", "fix the problem above and run the script again; it continues where it stopped")
    return p


def venv_python(root: Path) -> Path:
    v = root / "apps" / "rag" / ".venv"
    return v / ("Scripts/python.exe" if os.name == "nt" else "bin/python")


# ---------------------------------------------------------------- postgres

class Postgres:
    """psql through `docker exec` (default) or through an override command prefix (used for testing)."""

    def __init__(self, container: str, port: int, psql_prefix: str | None, dsn_base: str | None):
        self.container, self.port, self.prefix, self.dsn_base = container, port, psql_prefix, dsn_base

    def _cmd(self, db: str | None, extra: list[str], interactive: bool) -> list[str]:
        if self.prefix:
            base = self.prefix.split()
        else:
            base = ["docker", "exec"] + (["-i"] if interactive else []) + [self.container, "psql", "-U", "postgres"]
        return base + ["-X", "-q", "-v", "ON_ERROR_STOP=1", "-t", "-A"] + (["-d", db] if db else []) + extra

    def sql(self, query: str, db: str | None = None) -> str:
        p = run(self._cmd(db, ["-c", query], False))
        return p.stdout.decode().strip()

    def file(self, path: Path, db: str) -> None:
        run(self._cmd(db, ["-f", "-"], True), input=path.read_bytes())

    def host_port(self) -> int:
        """The port on this machine that reaches the container's PostgreSQL (5432 inside)."""
        if self.prefix or self.dsn_base:
            return self.port
        p = run(["docker", "port", self.container, "5432/tcp"], check=False)
        for line in p.stdout.decode().splitlines():
            tail = line.strip().rsplit(":", 1)[-1]
            if tail.isdigit():
                return int(tail)
        fail(f"container {self.container} does not publish its PostgreSQL port to this machine",
             "start it with its port published (docker ps should show something like 0.0.0.0:5433->5432/tcp), or pass --pg-port")
        return 0

    def dsn(self, db: str) -> str:
        if self.dsn_base:
            return f"{self.dsn_base.rstrip('/')}/{db}"
        pw = run(["docker", "exec", self.container, "printenv", "POSTGRES_PASSWORD"]).stdout.decode().strip()
        return f"postgresql://postgres:{urllib.parse.quote(pw, safe='')}@127.0.0.1:{self.host_port()}/{db}"


def ensure_database(pg: Postgres, db: str, migrations: Path) -> None:
    if not db.startswith("phlpost_e2e_"):
        fail(f"refusing database name {db}", "only phlpost_e2e_* databases are created")
    if pg.sql(f"SELECT 1 FROM pg_database WHERE datname='{db}'") != "1":
        say(f"  creating database {db}")
        pg.sql(f"CREATE DATABASE {db}")
    if pg.sql("SELECT to_regclass('public.chunks') IS NOT NULL", db) == "t":
        say(f"  {db} is already migrated")
        return
    files = sorted(migrations.glob("*/migration.sql"))
    if not files:
        fail(f"no migrations found in {migrations}", "check that --phlpost-repo points at the PHLPost repo")
    say(f"  applying {len(files)} migrations to {db}")
    for f in files:
        pg.file(f, db)


# ---------------------------------------------------------------- repo copy

def prepare_copy(repo: Path, copy: Path) -> None:
    marker = copy / ".e2e-patched"
    if marker.exists():
        say("  copy already prepared")
        return
    if copy.exists():
        fail(f"{copy} exists but was not prepared by this script", "delete that folder or choose another --work")
    run(["git", "-c", "core.autocrlf=false", "clone", "--quiet", "--branch", "dev", str(repo), str(copy)])
    head = run(["git", "rev-parse", "--short", "HEAD"], cwd=copy).stdout.decode().strip()
    say(f"  cloned dev at {head} (the patch was written for 78125551)")
    chk = run(["git", "apply", "--ignore-whitespace", "--check", str(PATCH)], cwd=copy, check=False)
    if chk.returncode != 0:
        shutil.rmtree(copy, ignore_errors=True)
        fail("the evaluation patch does not apply to your dev branch\n" + chk.stderr.decode(errors="replace")[-600:],
             "check out the commit 78125551 in your PHLPost repo (or tell me your commit) and run again")
    run(["git", "apply", "--ignore-whitespace", str(PATCH)], cwd=copy)
    for f in PATCHED_FILES:
        if not (copy / f).exists():
            fail(f"patched file missing: {f}", "delete the copy and run again")
    marker.write_text(head + "\n")


def prepare_python(copy: Path, embedders: list[str], bge_install: bool) -> Path:
    rag = copy / "apps" / "rag"
    run(["uv", "sync", "--frozen"], cwd=rag)
    py = venv_python(copy)
    if not py.exists():
        fail(f"no Python environment at {py}", "run `uv sync` in apps/rag of the copy and look at the error")
    if "bge-m3-padded" in embedders and bge_install:
        have = run([str(py), "-c", "import FlagEmbedding"], check=False).returncode == 0
        if have:
            say("  FlagEmbedding already installed")
        else:
            say("  installing FlagEmbedding, torch and transformers (several GB, a few minutes)")
            run(["uv", "pip", "install", "--python", str(py), *BGE_PACKAGES])
    return py


# ---------------------------------------------------------------- checks

def port_open(host: str, port: int) -> bool:
    with socket.socket() as s:
        s.settimeout(1.5)
        return s.connect_ex((host, port)) == 0


def openai_key(repo: Path, override_base: str | None) -> str:
    if override_base:
        return os.environ.get("OPENAI_API_KEY", "stand-in-key")
    if os.environ.get("OPENAI_API_KEY"):
        return os.environ["OPENAI_API_KEY"]
    env = repo / "apps" / "rag" / ".env"
    if env.exists():
        for line in env.read_text(encoding="utf-8", errors="replace").splitlines():
            if line.strip().startswith("OPENAI_API_KEY") and "=" in line:
                v = line.split("=", 1)[1].strip().strip('"').strip("'")
                if v and not v.startswith("sk-your"):
                    return v
    fail("no OpenAI API key found", "set OPENAI_API_KEY in this window, or put it in apps/rag/.env of your PHLPost repo")
    return ""


def preflight(a, pg: Postgres) -> str:
    repo = Path(a.phlpost_repo)
    if not (repo / "apps" / "rag" / "app").is_dir():
        fail(f"{repo} does not look like the PHLPost repo (no apps/rag/app)", "pass the folder that contains apps/ and packages/")
    if not PATCH.exists():
        fail(f"patch missing: {PATCH}", "unpack retrieval-eval.zip again")
    for tool in ("git", "uv") + (() if a.psql_prefix else ("docker",)):
        if shutil.which(tool) is None:
            fail(f"'{tool}' is not installed or not on PATH", f"install {tool}")
    try:
        pg.sql("SELECT 1")
    except Stop:
        raise
    if not a.psql_prefix and not a.dsn_base:
        hp = pg.host_port()
        if not port_open("127.0.0.1", hp):
            fail(f"PostgreSQL is not reachable from this machine at 127.0.0.1:{hp} (docker exec works, but a program outside Docker cannot connect)",
                 "check `docker ps`: the container must publish its port (for example 0.0.0.0:5433->5432/tcp); if it uses another port the script reads it automatically, so the port mapping itself is missing")
    host, port = urllib.parse.urlparse(a.redis_url).hostname, urllib.parse.urlparse(a.redis_url).port or 6379
    if not port_open(host, port):
        fail(f"Redis is not reachable at {a.redis_url}", "start your local Redis (the one evl1-local.ps1 uses is on port 6380) or pass --redis-url")
    if port_open("127.0.0.1", a.port):
        fail(f"port {a.port} is already in use", "stop whatever uses it, or pass --port")
    key = openai_key(repo, a.openai_base_url)
    say("  checks passed")
    return key


# ---------------------------------------------------------------- service

def service_env(a, emb: str, translate: bool, db_dsn: str, key: str, secret: str, extra_path: str | None) -> dict:
    env = dict(os.environ)
    env.update({
        "DATABASE_URL": db_dsn, "REDIS_URL": a.redis_url, "OPENAI_API_KEY": key, "RAG_SERVICE_TOKEN_SECRET": secret,
        "TRACING_PROVIDER": "langsmith", "LANGSMITH_API_KEY": "e2e-placeholder", "LANGSMITH_TRACING": "false",
        "LANGCHAIN_TRACING_V2": "false", "RAG_PROFILE": "baseline", "CACHE_ENABLED": "false",
        "GENERATION_MODEL": a.model, "ANTHROPIC_API_KEY": "", "ROUTING_MIN_TOP_SIMILARITY": "0",
        "ROUTING_QUERY_LENGTH_THRESHOLD": "100000", "PROVIDER_BUCKET_ENABLED": "false", "PROVIDER_PROBE_ENABLED": "false",
        "WATSONX_ENABLED": "false", "RATE_LIMIT_CHAT": "1000/minute", "RATE_LIMIT_DEFAULT": "1000/minute",
        "EMBEDDING_MODEL": MODELS[emb], "EMBEDDING_DIMENSIONS": "1536",
        "EVAL_TRANSLATE_QUERY": "true" if translate else "false", "LOG_LEVEL": "warning", "OTEL_ENABLED": "false",
        "SENTRY_ENABLED": "false",
    })
    if a.openai_base_url:
        env["OPENAI_BASE_URL"] = a.openai_base_url
    if a.bge_revision:
        env["EVAL_BGE_REVISION"] = a.bge_revision
    if extra_path:
        env["PYTHONPATH"] = extra_path + os.pathsep + env.get("PYTHONPATH", "")
    return env


class Running:
    def __init__(self, py: Path, rag: Path, env: dict, port: int, log: Path):
        log.parent.mkdir(parents=True, exist_ok=True)
        self.log = log
        self.fh = log.open("wb")
        self.url = f"http://127.0.0.1:{port}"
        self.proc = subprocess.Popen([str(py), "-m", "uvicorn", "--factory", "app.main:create_app", "--host", "127.0.0.1",
                                      "--port", str(port)], cwd=rag, env=env, stdout=self.fh, stderr=subprocess.STDOUT)

    def wait_ready(self, seconds: int = 120) -> None:
        end = time.time() + seconds
        while time.time() < end:
            if self.proc.poll() is not None:
                fail(f"the RAG service stopped at start-up; log: {self.log}\n" + self.log.read_text(errors="replace")[-900:],
                     "usually the database URL, Redis or a missing package; fix it and run again")
            try:
                with urllib.request.urlopen(self.url + "/health", timeout=3) as r:
                    if json.loads(r.read()).get("ready"):
                        return
            except Exception:
                pass
            time.sleep(1)
        fail(f"the RAG service did not become ready in {seconds}s; log: {self.log}", "look at the log")

    def stop(self) -> None:
        if self.proc.poll() is None:
            self.proc.terminate()
            try:
                self.proc.wait(15)
            except subprocess.TimeoutExpired:
                self.proc.kill()
        self.fh.close()


def load_corpus(py: Path, rag: Path, env: dict, chunks: Path, stamp: Path, emb: str, snapshot_hash: str) -> None:
    if stamp.exists():
        s = load_json(stamp)
        if s.get("chunk_snapshot_hash") == snapshot_hash and s.get("embedding_model") == MODELS[emb]:
            say(f"  corpus already loaded ({s['chunks_loaded']} chunks)")
            return
    say("  embedding and loading 128 chunks" + (" (first run downloads bge-m3, a few GB)" if emb != "openai" else ""))
    run([str(py), "-m", "eval_e2e.load_corpus", "--chunks", str(chunks), "--stamp", str(stamp), "--reset"], cwd=rag, env=env)


def full_run_core(serve, embedders, questions, chunks, runs: Path, run_ids: list[str], model: str, say=say) -> None:
    """The full run's order of work. `serve(emb, translate)` is a context manager that yields a Service for that arm
    (the real script starts the RAG service; tests start a stand-in). Records already on disk are kept."""
    for e in embedders:
        kw = dict(questions=questions, chunks=chunks, corpus_stamp=load_json(runs / f"corpus-{e}.json"), out_dir=runs,
                  progress=lambda s: say("    " + s))
        arm = Arm(e, True)
        with serve(e, True) as client:
            say(f"  arm {arm.id}")
            for rid in run_ids:
                run_arm(service=client, arm=arm, run_id=rid, mode="chat", expect=Expect(arm, model=model, rag_profile="baseline"), **kw)
        arm = Arm(e, False)
        with serve(e, False) as client:
            say(f"  arm {arm.id}: retrieval for every question")
            run_arm(service=client, arm=arm, run_id=run_ids[0], mode="retrieve", expect=Expect(arm, model=model, rag_profile="baseline"), **kw)
            need = e2e_full.changed_non_english(e2e_full_records(runs, e, run_ids[0]),
                                                e2e_full_records(runs, e, run_ids[0], untranslated=True, mode="retrieve"))
            say(f"  {len(need)} non-English questions retrieve a different context without translation: answering those, {len(run_ids)} runs")
            for rid in run_ids:
                run_arm(service=client, arm=arm, run_id=rid, mode="chat", only_ids=need,
                        expect=Expect(arm, model=model, rag_profile="baseline"), **kw)


def full_run(a, py, rag, pg, key, secret, embedders, questions, chunks, runs, logs, work) -> int:
    from contextlib import contextmanager  # noqa: PLC0415
    run_ids = [f"r{i}" for i in range(1, a.runs + 1)]
    say(f"\n[6/7] Full run: {len(questions['questions'])} questions, {len(run_ids)} runs per translated arm")
    say("  Records already made (for example by the pilot) are kept and counted; only missing ones are asked for.")

    @contextmanager
    def serve(emb, translate):
        env = service_env(a, emb, translate, pg.dsn(DATABASES[emb]), key, secret, a.extra_pythonpath)
        svc = Running(py, rag, env, a.port, logs / f"service-{Arm(emb, translate).id}.log")
        try:
            svc.wait_ready()
            yield Service(svc.url, secret)
        finally:
            svc.stop()

    full_run_core(serve, embedders, questions, chunks, runs, run_ids, a.model)
    say("\n[7/7] Full run report")
    prices = Prices(a.price_in, a.price_out, assumed=False) if a.price_in is not None and a.price_out is not None else Prices()
    md = e2e_full.report_markdown(runs, questions, prices=prices, embedders=tuple(embedders), runs=tuple(run_ids))
    (runs / "full-run-report.md").write_text(md, encoding="utf-8")
    bundle = work / "full-results.zip"
    with zipfile.ZipFile(bundle, "w", zipfile.ZIP_DEFLATED) as z:
        for f in sorted(runs.rglob("*")):
            if f.is_file() and "judging" not in f.relative_to(runs).parts:
                z.write(f, f.relative_to(work).as_posix())
    say("\n" + md)
    say(f"\nDONE. Send me this file: {bundle}")
    return 0 if "Not ready for judging" not in md else 3


def e2e_full_records(runs: Path, emb: str, run_id: str, *, untranslated: bool = False, mode: str = "chat") -> dict:
    from retrieval_eval.e2e_run import read_records  # noqa: PLC0415
    kind = "untranslated" if untranslated else "translated"
    return read_records(runs / f"{emb}__{kind}" / f"{run_id}-{mode}.jsonl")


# ---------------------------------------------------------------- main

def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--phlpost-repo", type=Path, required=True, help="your PHLPost repo (only read)")
    ap.add_argument("--work", type=Path, default=Path.cwd() / "e2e-work", help="where the copy, logs and results go")
    ap.add_argument("--embedders", default="openai,bge-m3-padded")
    ap.add_argument("--price-in", type=float, help="USD per million input tokens")
    ap.add_argument("--price-out", type=float, help="USD per million output tokens")
    ap.add_argument("--pg-container", default="philpost_ai-postgres")
    ap.add_argument("--pg-port", type=int, default=5433, help="only used with --psql-prefix; Docker mode reads the published port itself")
    ap.add_argument("--redis-url", default="redis://127.0.0.1:6380/11")
    ap.add_argument("--port", type=int, default=18030)
    ap.add_argument("--model", default="gpt-4o-mini")
    ap.add_argument("--bge-revision", default=None)
    ap.add_argument("--check-only", action="store_true", help="run the checks and stop")
    ap.add_argument("--full", action="store_true", help="the full run: all 192 questions, 3 runs per translated arm (resumes the pilot records)")
    ap.add_argument("--runs", type=int, default=3, help="runs per translated arm in --full mode")
    ap.add_argument("--skip-bge-install", action="store_true")
    ap.add_argument("--openai-base-url", default=None, help=argparse.SUPPRESS)  # testing with a stand-in provider
    ap.add_argument("--psql-prefix", default=None, help=argparse.SUPPRESS)      # testing without Docker
    ap.add_argument("--dsn-base", default=None, help=argparse.SUPPRESS)
    ap.add_argument("--extra-pythonpath", default=None, help=argparse.SUPPRESS)  # testing with a stand-in bge-m3
    a = ap.parse_args(argv)

    embedders = [e.strip() for e in a.embedders.split(",") if e.strip()]
    if not embedders or any(e not in DATABASES for e in embedders):
        fail(f"--embedders must be from {sorted(DATABASES)}", "fix the option")
    work = Path(a.work).resolve()
    copy, runs, logs = work / "phlpost-e2e", work / "runs", work / "logs"
    repo = Path(a.phlpost_repo).resolve()
    if work == repo or repo in work.parents:
        fail("--work is inside your PHLPost repo", "choose a folder outside it, e.g. C:\\work\\e2e")
    pg = Postgres(a.pg_container, a.pg_port, a.psql_prefix, a.dsn_base)
    total = 7

    try:
        step(1, total, "Checking your machine")
        key = preflight(a, pg)
        if a.check_only:
            say("\nAll checks passed. Run the same command without --check-only to start the " + ("full run." if a.full else "pilot."))
            return 0
        work.mkdir(parents=True, exist_ok=True)

        step(2, total, "Throwaway copy of PHLPost with the evaluation patch")
        prepare_copy(repo, copy)

        step(3, total, "Python environment")
        py = prepare_python(copy, embedders, not a.skip_bge_install)

        step(4, total, "Throwaway databases")
        for e in embedders:
            ensure_database(pg, DATABASES[e], copy / "packages" / "db" / "src" / "migrations")

        questions = load_questions(DATA_DIR / "e2e" / "questions.json")
        chunks_path = DATA_DIR / "v2" / "chunks.json"
        chunks = load_json(chunks_path)
        pilot_ids = select_pilot(questions["questions"])
        secret = secrets.token_hex(16)
        rag = copy / "apps" / "rag"

        step(5, total, "Loading the corpus for each embedder")
        for e in embedders:
            env = service_env(a, e, True, pg.dsn(DATABASES[e]), key, secret, a.extra_pythonpath)
            load_corpus(py, rag, env, chunks_path, runs / f"corpus-{e}.json", e, chunks["snapshot_hash"])

        if a.full:
            return full_run(a, py, rag, pg, key, secret, embedders, questions, chunks, runs, logs, work)

        step(6, total, "Running the 10 pilot questions through every arm")
        for e in embedders:
            for translate in (True, False):
                arm = Arm(e, translate)
                say(f"  arm {arm.id}")
                env = service_env(a, e, translate, pg.dsn(DATABASES[e]), key, secret, a.extra_pythonpath)
                svc = Running(py, rag, env, a.port, logs / f"service-{arm.id}.log")
                try:
                    svc.wait_ready()
                    client = Service(svc.url, secret)
                    expect = lambda: Expect(arm, model=a.model, rag_profile="baseline")  # noqa: E731
                    kw = dict(service=client, arm=arm, questions=questions, chunks=chunks,
                              corpus_stamp=load_json(runs / f"corpus-{e}.json"), out_dir=runs, run_id="r1",
                              only_ids=pilot_ids, progress=lambda s: say("    " + s))
                    if not translate:
                        run_arm(mode="retrieve", expect=expect(), **kw)
                    run_arm(mode="chat", expect=expect(), **kw)
                finally:
                    svc.stop()

        step(7, total, "Pilot report")
        prices = Prices(a.price_in, a.price_out, assumed=False) if a.price_in is not None and a.price_out is not None else Prices()
        md = report_markdown(runs, prices=prices, embedders=tuple(embedders))
        report = runs / "pilot-report.md"
        report.write_text(md, encoding="utf-8")
        bundle = work / "pilot-results.zip"
        with zipfile.ZipFile(bundle, "w", zipfile.ZIP_DEFLATED) as z:
            for f in sorted(runs.rglob("*")):
                if f.is_file():
                    z.write(f, f.relative_to(work).as_posix())
        say("\n" + md)
        say(f"\nDONE. Send me this file: {bundle}\n(The report alone is {report}.)\n"
            "The full run does not start until you have read the report and said go.")
        return 0
    except RunError as e:
        say(f"\nSTOPPED: {e}\nWhat to do: this is a setup mismatch, not a one-off failure; nothing was recorded for the "
            "wrong setup. Tell me the message above.")
        return 1


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Stop as e:
        sys.exit(e.code)
    except KeyboardInterrupt:
        say("\nInterrupted. Run the same command again to continue.")
        sys.exit(130)
