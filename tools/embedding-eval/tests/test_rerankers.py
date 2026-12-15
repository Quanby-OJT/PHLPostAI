"""add-reranker-eval group 3: reranker adapters, with stand-ins for the model call (no weights needed)."""
import numpy as np
import pytest

from retrieval_eval import rerank as rk
from retrieval_eval import rerankers as rr
from retrieval_eval.common import DATA_DIR, load_json
from retrieval_eval.report import build_report

from fakes import OverlapReranker

PAIRS = [("how much is the postal id fee", "The Postal ID fee is PHP 500."),
         ("how much is the postal id fee", "Post offices are closed on Sundays."),
         ("how much is the postal id fee", "Registered mail adds PHP 50.")]


def test_all_four_adapters_are_registered():
    assert {"bge-reranker-v2-m3", "mxbai-rerank-large-v2", "tencent-yuanbao-reranker-v1.5-2b",
            "jina-reranker-v3.5"} <= set(rk.ALL_RERANKERS)
    assert all(isinstance(rk.ALL_RERANKERS[n](), rk.Reranker) for n in rk.ALL_RERANKERS if n.startswith(("bge", "mxbai", "tencent", "jina")))


# ---- 3.1 bge
def test_bge_keeps_raw_scores_and_records_sigmoid_and_limit(monkeypatch):
    a = rr.BgeRerankerAdapter()
    monkeypatch.setattr(a, "_raw_logits", lambda pairs: [5.26, -8.19, -3.0][:len(pairs)])
    s = a.score_pairs(PAIRS)
    assert s.tolist() == [5.26, -8.19, -3.0]                      # not squashed into 0..1
    assert np.isfinite(s).all()
    cfg = a.config()
    assert cfg["max_length"] == 512 and a.input_limit == 512
    assert cfg["sigmoid_applied"] is False and cfg["scores"] == "raw logits" and cfg["precision"] == "float32"
    assert rr.sigmoid(5.26) == pytest.approx(0.99483, abs=1e-5)


def test_bge_rejects_non_finite_and_wrong_count(monkeypatch):
    a = rr.BgeRerankerAdapter()
    monkeypatch.setattr(a, "_raw_logits", lambda pairs: [1.0, float("nan"), 2.0])
    with pytest.raises(ValueError, match="non-finite"):
        a.score_pairs(PAIRS)
    monkeypatch.setattr(a, "_raw_logits", lambda pairs: [1.0])
    with pytest.raises(ValueError, match="1"):
        a.score_pairs(PAIRS)


# ---- 3.2 mxbai
def test_mxbai_scores_in_input_order(monkeypatch):
    a = rr.MxbaiRerankerAdapter()
    seen = {}
    def fake(pairs):
        seen["pairs"] = pairs
        return np.array([12.0, 0.5, 3.0], dtype=np.float32)
    monkeypatch.setattr(a, "_predict", fake)
    assert a.score_pairs(PAIRS).tolist() == [12.0, 0.5, 3.0]
    assert seen["pairs"] == PAIRS
    assert a.config()["model"] == "mixedbread-ai/mxbai-rerank-large-v2" and a.license == "Apache-2.0"
    assert a.config()["instruction"] is None


# ---- 3.3 tencent
def test_tencent_prompt_is_the_card_layout_and_recorded():
    p = rr.TencentYuanbaoAdapter.build_prompt("q?", "doc.")
    assert p == ("<|im_start|>system\n" + rr.TencentYuanbaoAdapter.SYSTEM + "<|im_end|>\n"
                 "<|im_start|>user\n: Given a web search query, retrieve relevant passages that answer the query\n"
                 ": q?\n: doc.<|im_end|>\n<|im_start|>assistant\n\n\n\n\n")
    a = rr.TencentYuanbaoAdapter()
    cfg = a.config()
    assert cfg["prompt_template"] == rr.TencentYuanbaoAdapter.build_prompt("{query}", "{document}")
    assert cfg["padding_side"] == "left" and cfg["precision"] == "float32"
    assert cfg["card_ids"] == {"yes": 9693, "no": 2152} and cfg["ids_match_card"] is None   # not loaded yet


def test_tencent_score_is_yes_minus_no_logit(monkeypatch):
    a = rr.TencentYuanbaoAdapter()
    got = {}
    def fake(prompts):
        got["prompts"] = prompts
        return [[4.0, -1.0], [-2.0, 3.0], [0.5, 0.5]]
    monkeypatch.setattr(a, "_yes_no_logits", fake)
    assert a.score_pairs(PAIRS).tolist() == [5.0, -5.0, 0.0]        # raw margin, can be negative or above 1
    assert len(got["prompts"]) == 3 and ": how much is the postal id fee\n: The Postal ID fee is PHP 500." in got["prompts"][0]


def test_tencent_custom_instruction_is_recorded(monkeypatch):
    a = rr.TencentYuanbaoAdapter(instruction="Find the postal answer")
    assert "Find the postal answer" in a.config()["prompt_template"] and a.config()["instruction"] == "Find the postal answer"


def test_tencent_ids_match_flag_after_load():
    a = rr.TencentYuanbaoAdapter()
    a.yes_id, a.no_id = 9693, 2152
    assert a.config()["ids_match_card"] is True
    a.yes_id = 1
    assert a.config()["ids_match_card"] is False


# ---- 3.4 licence note (LICENSE file read 2026-12-10)
def test_tencent_licence_is_reviewed_with_a_note():
    a = rr.TencentYuanbaoAdapter()
    assert a.license_review == "reviewed"
    assert "Apache-2.0" in a.license_note and "LICENSE file read 2026-12-10" in a.license_note
    assert "Apache-2.0" in a.license and not a.non_commercial


def test_tencent_without_a_note_would_be_unreviewed(monkeypatch):
    monkeypatch.setattr(rr.TencentYuanbaoAdapter, "LICENSE_NOTE", None)
    assert rr.TencentYuanbaoAdapter().license_review == "unreviewed"


# ---- 3.5 / 3.6 jina
def test_jina_is_pinned_to_the_reviewed_commit_and_code_hash():
    assert rr.JinaRerankerAdapter.REVIEWED_REVISION == "e8a93f33f0b22108f8c2364f8484ce3422552fbc"
    assert list(rr.JinaRerankerAdapter.REVIEWED_CODE) == ["modeling.py"]
    assert len(rr.JinaRerankerAdapter.REVIEWED_CODE["modeling.py"]) == 64
    assert rr.JinaRerankerAdapter().revision == rr.JinaRerankerAdapter.REVIEWED_REVISION
    assert rr.JinaRerankerAdapter().remote_code and rr.JinaRerankerAdapter().non_commercial


def test_jina_refuses_to_load_without_a_reviewed_revision(monkeypatch):
    monkeypatch.setattr(rr.JinaRerankerAdapter, "REVIEWED_REVISION", None)
    with pytest.raises(RuntimeError, match="pin a reviewed commit"):
        rr.JinaRerankerAdapter().load()


def test_jina_refusal_is_reported_as_not_evaluated_not_zero(monkeypatch):
    monkeypatch.setattr(rr.JinaRerankerAdapter, "REVIEWED_REVISION", None)
    chunks = [{"id": "a", "text": "alpha"}, {"id": "b", "text": "beta"}]
    qs = [{"id": "q1", "question": "alpha?", "expected_chunk_ids": ["a"]}]
    out = rk.run_reranker(rr.JinaRerankerAdapter(), chunks, qs, {"q1": ["a", "b"]}, "x:dense", cache_dir=None)
    assert out["status"] == "not_evaluated" and "pin a reviewed commit" in out["error"]
    assert out["remote_code"] is True and out["non_commercial"] is True and "metrics" not in out


def test_jina_code_check_accepts_exactly_the_reviewed_file(tmp_path, monkeypatch):
    import hashlib
    (tmp_path / "modeling.py").write_text("print('reviewed')\n")
    monkeypatch.setattr(rr.JinaRerankerAdapter, "REVIEWED_CODE",
                        {"modeling.py": hashlib.sha256(b"print('reviewed')\n").hexdigest()})
    assert list(rr.JinaRerankerAdapter.verify_remote_code(tmp_path)) == ["modeling.py"]


def test_jina_code_check_refuses_a_changed_file(tmp_path, monkeypatch):
    import hashlib
    (tmp_path / "modeling.py").write_text("print('changed')\n")
    monkeypatch.setattr(rr.JinaRerankerAdapter, "REVIEWED_CODE", {"modeling.py": hashlib.sha256(b"x").hexdigest()})
    with pytest.raises(RuntimeError, match="not the reviewed"):
        rr.JinaRerankerAdapter.verify_remote_code(tmp_path)


def test_jina_code_check_refuses_an_extra_python_file(tmp_path, monkeypatch):
    import hashlib
    (tmp_path / "modeling.py").write_text("a\n")
    (tmp_path / "tokenization_extra.py").write_text("import os\n")
    monkeypatch.setattr(rr.JinaRerankerAdapter, "REVIEWED_CODE", {"modeling.py": hashlib.sha256(b"a\n").hexdigest()})
    with pytest.raises(RuntimeError, match="tokenization_extra.py"):
        rr.JinaRerankerAdapter.verify_remote_code(tmp_path)


def test_jina_score_shape_fix_makes_the_model_return_one_by_n():
    class M:
        def _calculate_cosine_scores(self, q, d): return np.array([0.3, 0.9, 0.1])     # 1-D, as in the reviewed code
    m = M()
    rr.JinaRerankerAdapter._patch_scores(m)
    out = m._calculate_cosine_scores(None, None)
    assert out.shape == (1, 3) and out[0].tolist() == [0.3, 0.9, 0.1]

    class Already:
        def _calculate_cosine_scores(self, q, d): return np.ones((1, 3))
    a = Already()
    rr.JinaRerankerAdapter._patch_scores(a)
    assert a._calculate_cosine_scores(None, None).shape == (1, 3)                      # left alone when already 2-D


def test_jina_maps_scores_back_to_input_order(monkeypatch):
    a = rr.JinaRerankerAdapter(revision="abc123")
    monkeypatch.setattr(a, "_rerank", lambda q, docs: [{"index": 2, "relevance_score": 0.9, "document": docs[2]},
                                                       {"index": 0, "relevance_score": 0.5, "document": docs[0]},
                                                       {"index": 1, "relevance_score": 0.1, "document": docs[1]}])
    assert a.score_pairs(PAIRS).tolist() == [0.5, 0.1, 0.9]
    assert a.config()["listwise"] is True


def test_jina_missing_document_scores_fail_loudly(monkeypatch):
    a = rr.JinaRerankerAdapter(revision="abc123")
    monkeypatch.setattr(a, "_rerank", lambda q, docs: [{"index": 0, "relevance_score": 0.5}])
    with pytest.raises(ValueError, match="non-finite"):
        a.score_pairs(PAIRS)


def test_jina_rejects_mixed_queries(monkeypatch):
    a = rr.JinaRerankerAdapter(revision="abc123")
    with pytest.raises(ValueError, match="one query"):
        a.score_pairs([("a", "x"), ("b", "y")])


# ---- 3.7 failures through the registry, and the licence table in the report
def test_report_lists_licences_remote_code_and_failures(monkeypatch):
    ds = load_json(DATA_DIR / "v2" / "dataset.json")
    chunks = load_json(DATA_DIR / "v2" / "chunks.json")["chunks"]
    qs = ds["questions"][:3]
    first = {q["id"]: [c["id"] for c in chunks][:20] for q in qs}
    results = {"dataset": {k: ds[k] for k in ("version", "content_hash", "chunk_snapshot_hash")},
               "n_chunks": len(chunks), "ks": [5, 10], "rankings": {"x": {"dense": first}}, "candidates": []}
    monkeypatch.setattr(rr.JinaRerankerAdapter, "REVIEWED_REVISION", None)
    runs = [rk.run_reranker(rr.JinaRerankerAdapter(), chunks, qs, first, "x:dense", cache_dir=None),
            rk.run_reranker(rr.TencentYuanbaoAdapter(), chunks, qs, first, "x:dense", cache_dir=None)]
    runs[1].update(status="evaluated", config={}, rankings=first, metrics={}, baseline_metrics={})   # shape only
    results["rerank"] = {"first_stage": "x:dense", "window": 20, "n_chunks": len(chunks), "runs": runs}
    sec = build_report({**ds, "questions": qs}, results).split("### Rerankers: licences")[1]
    jina = next(l for l in sec.splitlines() if l.startswith("| jina-reranker-v3.5"))
    assert "NOT EVALUATED" in jina and "pin a reviewed commit" in jina and "yes (`trust_remote_code`)" in jina
    assert "NON-COMMERCIAL licence" in jina
    tencent = next(l for l in sec.splitlines() if l.startswith("| tencent"))
    assert "reviewed: LICENSE file read 2026-12-10" in tencent and "UNREVIEWED" not in tencent
    assert "reviewed commit `e8a93f33f0b2`" not in tencent
    runs.append(rk.run_reranker(OverlapReranker(), chunks, qs, first, "x:dense", cache_dir=None))
    results["rerank"]["runs"] = runs
    sec2 = build_report({**ds, "questions": qs}, results).split("### Rerankers: licences")[1]
    assert "**UNREVIEWED**" in next(l for l in sec2.splitlines() if l.startswith("| fake-overlap"))
