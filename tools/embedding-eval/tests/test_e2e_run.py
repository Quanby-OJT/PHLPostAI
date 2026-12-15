import json
import sys
from pathlib import Path

import pytest

from retrieval_eval.common import DATA_DIR, canonical_hash, load_json
from retrieval_eval.e2e_run import (Arm, Expect, RunError, Service, SetupError, chat_payload, load_questions,
                                    mint_token, read_records, run_arm, select_pilot)

sys.path.insert(0, str(Path(__file__).parent))
from fake_pipeline import SECRET, FakeRag  # noqa: E402

CHUNKS = load_json(DATA_DIR / "v2" / "chunks.json")
QS = load_questions(DATA_DIR / "e2e" / "questions.json")
STAMP = {"chunk_snapshot_hash": CHUNKS["snapshot_hash"], "embedding_model": "text-embedding-3-large"}


@pytest.fixture
def rag():
    r = FakeRag(CHUNKS["chunks"])
    r.url = r.start()
    yield r
    r.stop()


def run(rag, tmp_path, *, arm=Arm("openai", True), mode="chat", ids=None, run_id="r1", stamp=STAMP, expect=None):
    return run_arm(service=Service(rag.url, SECRET), arm=arm, questions=QS, chunks=CHUNKS, corpus_stamp=stamp,
                   out_dir=tmp_path, run_id=run_id, mode=mode, only_ids=ids, expect=expect, progress=lambda s: None)


def test_pilot_is_ten_questions_and_deterministic():
    ids = select_pilot(QS["questions"])
    assert len(ids) == 10 and ids == select_pilot(QS["questions"])
    langs = {q["id"]: q["language"] for q in QS["questions"]}
    assert [sum(1 for i in ids if langs[i] == l) for l in ("en", "fil", "ceb", "ilo")] == [2, 2, 3, 3]
    assert json.loads((DATA_DIR / "e2e" / "pilot_ids.json").read_text()) == ids


def test_one_record_per_question_with_all_fields(rag, tmp_path):
    ids = select_pilot(QS["questions"])
    path = run(rag, tmp_path, ids=ids)
    recs = read_records(path)
    assert set(recs) == set(ids)
    r = next(iter(recs.values()))
    for key in ("answer", "retrieved_chunk_ids", "source_in_context", "model", "token_usage", "run_id", "translation_usage",
                "retrieval_query", "chunk_snapshot_hash", "question_set_hash", "embedder", "translate", "padded", "is_idk"):
        assert key in r, key
    assert r["model"] == "gpt-4o-mini" and r["chunk_snapshot_hash"] == CHUNKS["snapshot_hash"]
    assert r["unknown_retrieved"] == 0 and all(i for i in r["retrieved_chunk_ids"])
    non_en = [x for x in recs.values() if x["language"] != "en"]
    assert non_en and all(x["translation_applied"] and x["retrieval_query"].startswith("translated: ") for x in non_en)
    en = [x for x in recs.values() if x["language"] == "en"]
    assert all(not x["translation_applied"] and x["retrieval_query"].startswith(x["question"]) for x in en)
    meta = json.loads((tmp_path / "openai__translated" / "arm.json").read_text())
    assert meta["padded"] is False and meta["service_setup"]["ragProfile"] == "baseline"


def test_source_in_context_matches_expected_ids(rag, tmp_path):
    ids = [q["id"] for q in QS["questions"] if q["language"] == "en"][:6]
    recs = read_records(run(rag, tmp_path, ids=ids, arm=Arm("openai", True)))
    for q in QS["questions"]:
        if q["id"] in ids:
            r = recs[q["id"]]
            assert r["source_in_context"] == any(e in r["retrieved_chunk_ids"] for e in q["expected_chunk_ids"])
    assert any(r["source_in_context"] for r in recs.values())


def test_resume_skips_done_and_retries_errors(rag, tmp_path):
    ids = select_pilot(QS["questions"])[:4]
    bad = next(q["question"] for q in QS["questions"] if q["id"] == ids[1])
    rag.fail_ids = {bad}
    path = run(rag, tmp_path, ids=ids)
    recs = read_records(path)
    assert recs[ids[1]]["error"] and not recs[ids[0]]["error"]
    n_before = len(rag.requests)
    rag.fail_ids = set()
    run(rag, tmp_path, ids=ids)
    assert len(rag.requests) == n_before + 1  # only the failed one is asked again
    assert not read_records(path)[ids[1]]["error"]


@pytest.mark.parametrize("cfg,msg", [
    ({"embedding_model": "BAAI/bge-m3+pad1536"}, "embedding model"),
    ({"translate": False}, "translate switch"),
    ({"profile": "agentic"}, "profile"),
    ({"cache": True}, "cache"),
    ({"rerank": True}, "reranking"),
    ({"model": "claude-opus-4-8"}, "pinned"),
])
def test_wrong_setup_stops_and_records_nothing(rag, tmp_path, cfg, msg):
    rag.cfg.update(cfg)
    with pytest.raises(SetupError, match=msg):
        run(rag, tmp_path, ids=select_pilot(QS["questions"])[:2])
    assert not read_records(tmp_path / "openai__translated" / "r1-chat.jsonl")


def test_untranslated_arm_and_retrieval_only(rag, tmp_path):
    rag.cfg["translate"] = False
    ids = select_pilot(QS["questions"])
    chat = read_records(run(rag, tmp_path, arm=Arm("openai", False), ids=ids))
    assert all(not r["translation_applied"] and r["retrieval_query"].startswith(r["question"]) for r in chat.values())
    ret = read_records(run(rag, tmp_path, arm=Arm("openai", False), ids=ids, mode="retrieve"))
    assert all(r["mode"] == "retrieve" and "answer" not in r and r["retrieved_chunk_ids"] for r in ret.values())
    assert [ret[i]["retrieved_chunk_ids"] for i in ids] == [chat[i]["retrieved_chunk_ids"] for i in ids]
    with pytest.raises(SetupError, match="never translate"):
        run(rag, tmp_path, arm=Arm("openai", True), ids=ids, mode="retrieve", run_id="r2")


def test_corpus_and_question_checks(rag, tmp_path):
    with pytest.raises(RunError, match="not this chunk snapshot"):
        run(rag, tmp_path, stamp={**STAMP, "chunk_snapshot_hash": "x"})
    with pytest.raises(RunError, match="embedded with"):
        run(rag, tmp_path, stamp={**STAMP, "embedding_model": "BAAI/bge-m3+pad1536"})
    with pytest.raises(RunError, match="not in the question set"):
        run(rag, tmp_path, ids=["nope"])


def test_bad_token_is_refused(rag, tmp_path):
    with pytest.raises(RunError):
        run_arm(service=Service(rag.url, "wrong-secret"), arm=Arm("openai", True), questions=QS, chunks=CHUNKS,
                corpus_stamp=STAMP, out_dir=tmp_path, run_id="r1", only_ids=select_pilot(QS["questions"])[:1],
                progress=lambda s: None) if False else Service(rag.url, "wrong-secret").post("/internal/chat", {"query": "x"})


def test_token_shape():
    import base64
    h, b, s = mint_token("s" * 20).split(".")
    claims = json.loads(base64.urlsafe_b64decode(b + "=" * (-len(b) % 4)))
    assert claims["sub"] and claims["exp"] > claims["iat"] and "eval.runs.execute" in claims["permissions"]


def test_chat_payload_matches_the_customer_path():
    q = next(q for q in QS["questions"] if q["use_case"] == "postal-id" and q["language"] == "ceb")
    p = chat_payload(q)
    assert p["persist"] is False and p["language"] == "ceb" and p["queryLanguage"] == "ceb" and p["replyRules"] == "postal-id"
    s = next(q for q in QS["questions"] if q["use_case"] == "service-info")
    assert "replyRules" not in chat_payload(s)


def test_retrieval_only_query_carries_the_postal_id_hint_like_the_chat_path(rag, tmp_path):
    from retrieval_eval.e2e_run import POSTAL_ID_HINT, retrieval_only_query
    pid = next(q for q in QS["questions"] if q["use_case"] == "postal-id")
    svc = next(q for q in QS["questions"] if q["use_case"] == "service-info")
    assert retrieval_only_query(pid) == f"{pid['question']} ({POSTAL_ID_HINT})"
    assert retrieval_only_query(svc) == svc["question"]


def test_old_retrieval_records_without_the_hint_are_redone(rag, tmp_path):
    rag.cfg["translate"] = False
    ids = [q["id"] for q in QS["questions"] if q["use_case"] == "postal-id"][:2]
    path = run(rag, tmp_path, arm=Arm("openai", False), ids=ids, mode="retrieve")
    stale = read_records(path)
    old = {k: {**r, "retrieval_query": r["question"]} for k, r in stale.items()}  # as made before the hint was added
    path.write_text("".join(json.dumps(r) + "\n" for r in old.values()), encoding="utf-8")
    n = len(rag.requests)
    run(rag, tmp_path, arm=Arm("openai", False), ids=ids, mode="retrieve")
    assert len(rag.requests) == n + 2
    assert all(r["retrieval_query"].endswith("(Postal ID application requirements)") for r in read_records(path).values())
