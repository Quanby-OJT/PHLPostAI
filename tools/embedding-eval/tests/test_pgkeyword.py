"""3.6 Postgres keyword variants on a scratch database."""
import pytest

psycopg = pytest.importorskip("psycopg")
from retrieval_eval.chunks import build_snapshot
from retrieval_eval.common import DATA_DIR
from retrieval_eval.pgkeyword import PostgresKeyword, scratch_postgres

CHUNKS = build_snapshot(DATA_DIR / "source" / "knowledge.yaml")["chunks"]


@pytest.fixture(scope="module")
def pg():
    try:
        cm = scratch_postgres(); conninfo = cm.__enter__()
    except Exception as e:  # no server binaries
        pytest.skip(f"no scratch PostgreSQL available: {e}")
    p = PostgresKeyword(conninfo, CHUNKS)
    yield p
    p.close(); cm.__exit__(None, None, None)


def test_english_and_simple_both_rank(pg):
    for cfg in ("english", "simple"):
        ids = pg.rank(cfg, "Postal ID fee")
        assert ids and ids[0] in {c["id"] for c in CHUNKS}


def test_websearch_query_ands_terms_so_a_full_question_often_matches_nothing(pg):
    """Property of the repo's keyword arm: websearch_to_tsquery requires every term to match."""
    assert pg.rank("simple", "How much is the Postal ID fee?") == []


def test_english_stems_but_simple_does_not(pg):
    txt = {c["id"]: c["text"] for c in CHUNKS}
    # "renewing" appears in the pid-renew title, text has "renew"; english stems both to "renew"
    eng = pg.rank("english", "renewal of lost cards")
    sim = pg.rank("simple", "renewal of lost cards")
    assert eng != sim or not eng


def test_english_matches_direct_repo_style_query(pg):
    """The `english` variant must return the same ranking as the PHLPost repo's keyword query shape."""
    q = "tracking number on receipt"
    cur = pg.conn.cursor()
    cur.execute("""SELECT id FROM chunks
                   WHERE to_tsvector('english', text) @@ websearch_to_tsquery('english', %s)
                   ORDER BY ts_rank_cd(to_tsvector('english', text), websearch_to_tsquery('english', %s)) DESC, id LIMIT 50""",
                (q, q))
    assert pg.rank("english", q) == [r[0] for r in cur.fetchall()]


def test_unknown_config_rejected(pg):
    with pytest.raises(ValueError):
        pg.rank("french", "x")


def test_scratch_database_on_existing_server_is_created_and_dropped():
    import psycopg
    from retrieval_eval.pgkeyword import scratch_database
    try:
        cm = scratch_postgres(); admin = cm.__enter__()
    except Exception as e:
        pytest.skip(f"no scratch PostgreSQL available: {e}")
    try:
        before = {r[0] for r in psycopg.connect(admin, autocommit=True).execute("SELECT datname FROM pg_database")}
        with scratch_database(admin) as dsn:
            p = PostgresKeyword(dsn, CHUNKS)
            assert p.rank("simple", "Postal ID fee")
            p.close()
        after = {r[0] for r in psycopg.connect(admin, autocommit=True).execute("SELECT datname FROM pg_database")}
        assert after == before
    finally:
        cm.__exit__(None, None, None)


def test_module_imports_without_the_unix_only_pwd_module(monkeypatch):
    """Windows has no `pwd`; --pg-dsn must still work there."""
    import importlib
    import sys
    import retrieval_eval.pgkeyword as mod
    monkeypatch.setitem(sys.modules, "pwd", None)      # importing it now raises ImportError
    importlib.reload(mod)
    assert callable(mod.scratch_database)
    importlib.reload(mod)
