"""3.2 to 3.5 adapters (with stand-in model objects), 3.8 failure handling, plus BM25."""
import numpy as np
import pytest

from fakes import Broken, BagOfWords
from retrieval_eval.adapters import (BgeM3Adapter, E5SmallAdapter, MiniLMAdapter, VoyageNanoAdapter, Qwen3EmbeddingAdapter, BlinkAdapter, EmbeddingGemmaAdapter, OpenAIAdapter,
                                     check_finite, normalize)
from retrieval_eval.bm25 import BM25
from retrieval_eval.chunks import build_snapshot
from retrieval_eval.common import DATA_DIR, load_json
from retrieval_eval.runner import bm25_rankings, run_candidate

CHUNKS = build_snapshot(DATA_DIR / "source" / "knowledge.yaml")["chunks"]
QS = load_json(DATA_DIR / "dataset.json")["questions"]


def test_runner_scores_fixture_with_standin_embedder():
    r = run_candidate(BagOfWords(), CHUNKS, QS, keyword={"bm25": bm25_rankings(CHUNKS, QS)})
    assert r["status"] == "evaluated"
    assert set(r["metrics"]) == {"dense", "dense+bm25"}
    for k in (5, 10):
        assert r["metrics"]["dense"][k]["n"] == len(QS)
        assert 0 <= r["metrics"]["dense"][k]["hit"] <= 1


def test_failed_candidate_is_reported_not_scored_zero():
    r = run_candidate(Broken(), CHUNKS, QS)
    assert r["status"] == "not_evaluated"
    assert "weights could not be downloaded" in r["error"]
    assert "metrics" not in r and "rankings" not in r


def test_one_broken_candidate_does_not_drop_the_others():
    results = [run_candidate(c, CHUNKS, QS) for c in (BagOfWords(), Broken())]
    assert [x["candidate"] for x in results] == ["fake-bow", "fake-broken"]
    assert [x["status"] for x in results] == ["evaluated", "not_evaluated"]


def test_wrong_vector_size_is_an_error_not_a_score():
    class WrongSize(BagOfWords):
        name = "fake-wrong"
        @property
        def vector_size(self): return 999
    assert run_candidate(WrongSize(), CHUNKS, QS)["status"] == "not_evaluated"


def test_nonfinite_embeddings_rejected():
    with pytest.raises(ValueError, match="non-finite"):
        check_finite(np.array([[1.0, float("nan")]]), "x")


# ---- adapters with stand-in model objects (real weights are tested separately) ----
class FakeST:
    def __init__(self, dim, nan=False): self.dim, self.nan, self.seen = dim, nan, []
    def encode(self, texts, **kw):
        self.seen += list(texts)
        v = np.ones((len(texts), self.dim), dtype=np.float32)
        if self.nan: v[0, 0] = np.nan
        return v
    def get_sentence_embedding_dimension(self): return self.dim


def test_embeddinggemma_applies_prefixes_and_size():
    a = EmbeddingGemmaAdapter(); a.model = FakeST(768)
    a.embed_queries(["where is my parcel?"]); a.embed_documents(["Body text."], ["My title"]); a.embed_documents(["No title."])
    assert a.model.seen[0] == "task: search result | query: where is my parcel?"
    assert a.model.seen[1] == "title: My title | text: Body text."
    assert a.model.seen[2] == "title: none | text: No title."
    assert a.vector_size == 768
    assert a.config()["dtype"] == "float32" and a.config()["query_prefix"]


def test_embeddinggemma_rejects_nan():
    a = EmbeddingGemmaAdapter(); a.model = FakeST(768, nan=True)
    with pytest.raises(ValueError, match="non-finite"):
        a.embed_queries(["x"])


class FakeBGE:
    def encode(self, texts, **kw):
        out = {"dense_vecs": np.ones((len(texts), 1024), dtype=np.float32)}
        if kw.get("return_sparse"): out["lexical_weights"] = [{"a": 0.5} for _ in texts]
        return out


def test_bge_modes():
    d = BgeM3Adapter("dense"); d.model = FakeBGE()
    s = BgeM3Adapter("dense+sparse"); s.model = FakeBGE()
    assert d.embed_documents(["x"]).shape == (1, 1024) and d.sparse_documents(["x"]) is None
    assert s.sparse_documents(["x"]) == [{"a": 0.5}]
    assert BgeM3Adapter.sparse_score({"a": 2.0, "b": 1.0}, {"a": 0.5}) == 1.0
    assert d.name != s.name and s.config()["weights_dense_sparse"] == [0.4, 0.2]
    with pytest.raises(ValueError):
        BgeM3Adapter("colbert")


def test_blink_and_openai_standins():
    class M2V:
        dim = 256
        def encode(self, texts): return np.ones((len(texts), 256), dtype=np.float32)
    b = BlinkAdapter(); b.model = M2V()
    assert b.embed_queries(["x"]).shape == (1, 256) and b.vector_size == 256

    class Client:
        class embeddings:
            @staticmethod
            def create(model, input, dimensions):
                from types import SimpleNamespace as N
                return N(data=[N(embedding=[1.0] * dimensions) for _ in input])
    o = OpenAIAdapter(); o.client = Client()
    assert o.embed_documents(["a", "b"]).shape == (2, 1536) and o.config()["hosted"] and not o.local


def test_openai_without_key_is_reported_not_evaluated(monkeypatch):
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    r = run_candidate(OpenAIAdapter(), CHUNKS, QS)
    assert r["status"] == "not_evaluated" and "OPENAI_API_KEY" in r["error"]


# ---- BM25 ----
def test_bm25_ranks_matching_chunk_first_and_skips_nonmatches():
    bm = BM25(["a", "b", "c"], ["post office hours open monday", "parcel rates by weight", "postal id fee"])
    assert bm.rank("what are the office hours")[0] == "a"
    assert bm.rank("zzzz") == []


def test_bm25_has_no_stemming_or_stopwords():
    bm = BM25(["a", "b"], ["the parcels arrive", "the parcel arrives"])
    assert bm.rank("parcels") == ["a"]       # `simple` does not stem


def test_bm25_finds_expected_chunk_for_most_questions():
    r = run_candidate(BagOfWords(), CHUNKS, QS, keyword={"bm25": bm25_rankings(CHUNKS, QS)})
    assert r["metrics"]["dense+bm25"][10]["hit"] > 0.5


def test_e5_small_applies_query_and_passage_prefixes():
    a = E5SmallAdapter(); a.model = FakeST(384)
    a.embed_queries(["where is my parcel?"]); a.embed_documents(["Body text."], ["ignored"])
    assert a.model.seen == ["query: where is my parcel?", "passage: Body text."]
    assert a.vector_size == 384 and a.config()["query_prefix"] == "query: "


def test_minilm_has_no_prefix_and_records_max_length():
    a = MiniLMAdapter(); a.model = FakeST(384); a.model.max_seq_length = 128
    a.embed_queries(["q"]); a.embed_documents(["d"])
    assert a.model.seen == ["q", "d"] and a.config()["max_seq_length"] == 128


class FakeVoyage:
    def __init__(self): self.calls = []
    def encode_query(self, texts, **kw): self.calls.append(("q", list(texts))); return np.ones((len(texts), 2048), dtype=np.float32)
    def encode_document(self, texts, **kw): self.calls.append(("d", list(texts))); return np.ones((len(texts), 2048), dtype=np.float32)
    def get_sentence_embedding_dimension(self): return 2048


def test_voyage_uses_query_and_document_methods():
    a = VoyageNanoAdapter(revision="abc"); a.model = FakeVoyage()
    a.embed_queries(["q"]); a.embed_documents(["d"])
    assert a.model.calls == [("q", ["q"]), ("d", ["d"])] and a.vector_size == 2048


def test_voyage_is_pinned_to_the_reviewed_commit():
    assert VoyageNanoAdapter().revision == "587d8d6dcaec029a9779c2098d6af020e4a07c01"


def test_voyage_refuses_to_load_without_a_reviewed_revision(monkeypatch):
    monkeypatch.setattr(VoyageNanoAdapter, "REVIEWED_REVISION", None)
    r = run_candidate(VoyageNanoAdapter(), CHUNKS, QS)
    assert r["status"] == "not_evaluated" and "pin a reviewed commit" in r["error"]


class FakeQwen(FakeST):
    def encode(self, texts, prompt_name=None, **kw):
        self.seen.append(("query" if prompt_name == "query" else "doc", list(texts)))
        return np.ones((len(texts), 1024), dtype=np.float32)


def test_qwen3_uses_query_prompt_for_queries_only():
    a = Qwen3EmbeddingAdapter(); a.model = FakeQwen(1024)
    a.embed_queries(["q"]); a.embed_documents(["d"], ["ignored"])
    assert a.model.seen == [("query", ["q"]), ("doc", ["d"])] and a.vector_size == 1024
    assert a.config()["padding_side"] == "left"
