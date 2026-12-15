"""Postgres full-text keyword retrieval on a scratch database (task 3.6).

Mirrors the keyword query shape of the PHLPost repo:
  tsv   = to_tsvector(<config>, text)
  query = websearch_to_tsquery(<config>, question), rank by ts_rank_cd, descending
`english` reproduces production behaviour; `simple` removes stemming and English stop words.
A throwaway cluster is created in a temp directory and removed afterwards; nothing
touches any other database. Postgres refuses to run as root, so under root the cluster
is started as the `postgres` or `claude` user when one exists.
"""
from __future__ import annotations

import glob
import os
import shutil
import subprocess
import tempfile
from contextlib import contextmanager

RANK_SQL = """
SELECT id FROM chunks
WHERE tsv_{cfg} @@ websearch_to_tsquery('{cfg}', %s)
ORDER BY ts_rank_cd(tsv_{cfg}, websearch_to_tsquery('{cfg}', %s)) DESC, id
LIMIT %s
"""
CONFIGS = ("english", "simple")


def _bin_dir() -> str:
    for d in sorted(glob.glob("/usr/lib/postgresql/*/bin"), reverse=True):
        if os.path.exists(os.path.join(d, "postgres")):
            return d
    found = shutil.which("postgres")
    if not found:
        raise RuntimeError("no PostgreSQL server binaries found (need initdb, pg_ctl, postgres)")
    return os.path.dirname(found)


def _run_as():
    # Windows has neither pwd nor geteuid; the --pg-dsn path never gets here anyway.
    if not hasattr(os, "geteuid") or os.geteuid() != 0:
        return None
    import pwd
    for name in ("postgres", "claude"):
        try:
            return pwd.getpwnam(name)
        except KeyError:
            continue
    raise RuntimeError("running as root and no non-root user to start PostgreSQL")


@contextmanager
def scratch_postgres():
    """Start a temporary cluster on a unix socket in a temp dir; yield a psycopg connection string."""
    binp, user = _bin_dir(), _run_as()
    tmp = tempfile.mkdtemp(prefix="pg-scratch-")
    if user:
        os.chown(tmp, user.pw_uid, user.pw_gid)
    data, sock = os.path.join(tmp, "data"), os.path.join(tmp, "sock")

    def sh(cmd):
        full = ["runuser", "-u", user.pw_name, "--"] + cmd if user else cmd
        return subprocess.run(full, check=True, capture_output=True, text=True)

    try:
        os.mkdir(sock)
        if user:
            os.chown(sock, user.pw_uid, user.pw_gid)
        sh([f"{binp}/initdb", "-D", data, "-A", "trust", "-U", "eval", "--no-sync"])
        sh([f"{binp}/pg_ctl", "-D", data, "-o", f"-c listen_addresses='' -c unix_socket_directories={sock} -c fsync=off",
            "-w", "-l", os.path.join(tmp, "log"), "start"])
        yield f"host={sock} dbname=postgres user=eval"
    finally:
        try:
            sh([f"{binp}/pg_ctl", "-D", data, "-m", "immediate", "stop"])
        except Exception:
            pass
        shutil.rmtree(tmp, ignore_errors=True)


@contextmanager
def scratch_database(admin_dsn: str):
    """Use an EXISTING server (for example the Docker one): create a uniquely named database,
    yield a connection string for it, and drop it afterwards. Nothing in any other database
    is read or written. The user in `admin_dsn` needs CREATEDB.
    """
    import secrets

    import psycopg
    from psycopg import conninfo, sql

    name = f"retrieval_eval_scratch_{secrets.token_hex(4)}"
    with psycopg.connect(admin_dsn, autocommit=True) as admin:
        admin.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(name)))
    try:
        yield conninfo.make_conninfo(admin_dsn, dbname=name)
    finally:
        with psycopg.connect(admin_dsn, autocommit=True) as admin:
            admin.execute(sql.SQL("DROP DATABASE IF EXISTS {} WITH (FORCE)").format(sql.Identifier(name)))


class PostgresKeyword:
    """Loads chunks into a scratch table and ranks questions with one text-search config."""

    def __init__(self, conninfo: str, chunks: list[dict]):
        import psycopg
        self.conn = psycopg.connect(conninfo, autocommit=True)
        cur = self.conn.cursor()
        cur.execute("CREATE TABLE chunks (id text PRIMARY KEY, text text NOT NULL)")
        for c in CONFIGS:
            cur.execute(f"ALTER TABLE chunks ADD COLUMN tsv_{c} tsvector GENERATED ALWAYS AS (to_tsvector('{c}', text)) STORED")
        for ch in chunks:
            cur.execute("INSERT INTO chunks (id, text) VALUES (%s, %s)", (ch["id"], ch["text"]))

    def rank(self, config: str, query: str, top: int = 50) -> list[str]:
        if config not in CONFIGS:
            raise ValueError(f"unknown config {config!r}")
        cur = self.conn.cursor()
        cur.execute(RANK_SQL.format(cfg=config), (query, query, top))
        return [r[0] for r in cur.fetchall()]

    def close(self):
        self.conn.close()
