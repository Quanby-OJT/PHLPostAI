"""bekko (dense), mLateOn (multi-vector, MaxSim) and mSlideOn (learned sparse), with stand-in models."""
import numpy as np
import pytest

from fakes import BagOfWords
from retrieval_eval.adapters import BekkoAdapter, MLateOnAdapter, MSlideOnAdapter, PplxEmbedAdapter, maxsim_matrix
from retrieval_eval.bm25 import tokenize
from retrieval_eval.common import DATA_DIR, load_json
from retrieval_eval.runner import dense_rankings, run_candidate

CHUNKS = load_json(DATA_DIR / "chunks.json")["chunks"]
QS = load_json(DATA_DIR / "dataset.json")["questions"]


class FakeST:
    def __init__(self, dim): self.dim, self.seen = dim, []
    def encode(self, texts, **kw):
        self.seen += list(texts); return np.ones((len(texts), self.dim), dtype=np.float32)
    def get_sentence_embedding_dimension(self): return self.dim


def test_bekko_no_prefix_normalized_384():
    a = BekkoAdapter(); a.model = FakeST(384)
    v = a.embed_queries(["where is my parcel?"]); a.embed_documents(["Body"], ["title ignored"])
    assert a.model.seen == ["where is my parcel?", "Body"]
    assert v.shape == (1, 384) and abs(float((v ** 2).sum()) - 1) < 1e-5 and a.vector_size == 384
    assert a.config()["prefix"] is None and a.config()["dtype"] == "float32"


def test_maxsim_hand_computed():
    q = [np.array([[1, 0], [0, 1]], dtype=np.float32)]                      # two query tokens
    d = [np.array([[1, 0], [0.6, 0.8]], dtype=np.float32),                  # best matches: 1.0 and 0.8
         np.array([[0, 1]], dtype=np.float32)]                              # best matches: 0.0 and 1.0
    m = maxsim_matrix(q, d)
    assert m.shape == (1, 2)
    assert m[0, 0] == pytest.approx(1.8) and m[0, 1] == pytest.approx(1.0)


class FakeMultiVector:
    """One vector per token, from the hashed-token embedding of the bag-of-words fake."""
    def _enc(self, texts, **kw):
        return [BagOfWords()._enc([t for t in tokenize(x)] or ["_"]) for x in texts]
    encode_query = _enc
    encode_document = _enc


def test_mlateon_scores_through_maxsim_and_the_runner_uses_it():
    a = MLateOnAdapter(); a.model = FakeMultiVector()
    sims = a.score_matrix(["how much is the postal id fee"], ["postal id fee is PHP 500", "post office hours"])
    assert sims.shape == (1, 2) and sims[0, 0] > sims[0, 1]
    assert a.vector_size == 128
    with pytest.raises(NotImplementedError):
        a.embed_documents(["x"])
    # whole-fixture run through the runner's score_matrix path
    ranks = dense_rankings(a, CHUNKS, QS[:12])
    assert set(ranks) == {q["id"] for q in QS[:12]} and all(len(v) == 50 or len(v) == len(CHUNKS) for v in ranks.values())


def test_mlateon_rejects_non_finite_and_wrong_shape():
    a = MLateOnAdapter()
    with pytest.raises(ValueError, match="non-finite"):
        a._tokens([np.array([[1.0, np.nan]], dtype=np.float32)])
    with pytest.raises(ValueError, match="tokens, dim"):
        a._tokens([np.ones(3, dtype=np.float32)])


def test_mlateon_missing_library_is_not_evaluated_not_zero():
    r = run_candidate(MLateOnAdapter(), CHUNKS, QS)
    assert r["status"] in ("not_evaluated", "evaluated")
    if r["status"] == "not_evaluated":
        assert "metrics" not in r


class FakeSparse:
    def __init__(self): self.calls = []
    def _sp(self, texts):
        out = np.zeros((len(texts), 32768), dtype=np.float32)
        for i, t in enumerate(texts):
            for tok in tokenize(t): out[i, sum(map(ord, tok)) % 32768] += 1
        return out
    def encode_query(self, texts, **kw): self.calls.append("q"); return self._sp(texts)
    def encode_document(self, texts, **kw): self.calls.append("d"); return self._sp(texts)


def test_mslideon_is_pinned_and_refuses_when_unpinned(monkeypatch):
    assert MSlideOnAdapter().revision == "ef8016025bfd0ea10e44ee27c4038a5852b1018a"
    monkeypatch.setattr(MSlideOnAdapter, "REVIEWED_REVISION", None)
    r = run_candidate(MSlideOnAdapter(), CHUNKS, QS)
    assert r["status"] == "not_evaluated" and "pin a reviewed commit" in r["error"]


def test_mslideon_uses_query_and_document_encoders_and_does_not_normalize():
    a = MSlideOnAdapter(revision="abc"); a.model = FakeSparse()
    q = a.embed_queries(["postal id fee fee"]); d = a.embed_documents(["postal id"])
    assert a.model.calls == ["q", "d"] and q.shape == (1, 32768) and a.vector_size == 32768
    assert q.max() == 2.0                       # raw counts: no L2 normalization
    assert float((q @ d.T)[0, 0]) == 2.0                # dot product of "postal", "id" overlaps
    assert a.config()["normalization"].startswith("none")


def test_mslideon_converts_a_list_of_sparse_like_rows():
    class Row:                                     # duck-typed sparse row with to_dense
        def __init__(self, v): self.v = v
        def to_dense(self): return self.v
    a = MSlideOnAdapter(revision="abc")
    out = a._dense([Row(np.ones(4, dtype=np.float32)), Row(np.zeros(4, dtype=np.float32))])
    assert out.shape == (2, 4)


def test_pplx_is_pinned_and_refuses_when_unpinned(monkeypatch):
    assert PplxEmbedAdapter().revision == "2c4d510dd4a732063c31a0f70193e35067b51fd8"
    monkeypatch.setattr(PplxEmbedAdapter, "REVIEWED_REVISION", None)
    r = run_candidate(PplxEmbedAdapter(), CHUNKS, QS)
    assert r["status"] == "not_evaluated" and "pin a reviewed commit" in r["error"]


def test_pplx_casts_int8_to_float_and_normalizes_without_prefix():
    class Int8Model:
        def __init__(self): self.seen = []
        def encode(self, texts, **kw):
            self.seen += list(texts)
            return np.tile(np.array([100, -50, 3] + [0] * 1021, dtype=np.int8), (len(texts), 1))
        def get_sentence_embedding_dimension(self): return 1024
    a = PplxEmbedAdapter(revision="abc"); a.model = Int8Model()
    v = a.embed_queries(["q"]); a.embed_documents(["d"])
    assert a.model.seen == ["q", "d"]                              # no prefix
    assert v.dtype == np.float32 and abs(float((v ** 2).sum()) - 1) < 1e-5 and a.vector_size == 1024
    assert "int8" in a.config()["native_output"]
