"""Deterministic stand-in models for tests. They stand in for real models only in unit tests."""
import numpy as np

from retrieval_eval.adapters import Candidate
from retrieval_eval.bm25 import tokenize
from retrieval_eval.rerank import Reranker


class BagOfWords(Candidate):
    """Hashed bag-of-words embedder, so related texts get similar vectors."""
    name = "fake-bow"
    DIM = 64

    def load(self): pass

    def _enc(self, texts):
        out = np.zeros((len(texts), self.DIM), dtype=np.float32)
        for i, t in enumerate(texts):
            for tok in tokenize(t):
                out[i, sum(map(ord, tok)) % self.DIM] += 1
        n = np.linalg.norm(out, axis=1, keepdims=True)
        return out / np.where(n == 0, 1, n)

    def embed_documents(self, texts, titles=None): return self._enc(texts)
    def embed_queries(self, texts): return self._enc(texts)
    @property
    def vector_size(self): return self.DIM
    def config(self): return {"model": "fake"}


class Broken(BagOfWords):
    name = "fake-broken"
    def load(self): raise RuntimeError("weights could not be downloaded")


class OverlapReranker(Reranker):
    """Scores a pair by the share of query tokens found in the passage. Counts calls so tests can see the cache."""
    name = "fake-overlap"
    input_limit = 512

    def __init__(self):
        self.loaded = 0
        self.pairs_scored = 0

    def load(self): self.loaded += 1

    def score_pairs(self, pairs):
        self.pairs_scored += len(pairs)
        out = []
        for q, p in pairs:
            qt, pt = set(tokenize(q)), set(tokenize(p))
            out.append(len(qt & pt) / max(len(qt), 1))
        return np.array(out)

    def config(self): return {"model": "fake-overlap", "revision": "none", "precision": "float32"}


class ReverseReranker(OverlapReranker):
    """Scores the worst candidates highest: a reranker that must lower every metric."""
    name = "fake-reverse"
    def score_pairs(self, pairs): return -super().score_pairs(pairs)
    def config(self): return {"model": "fake-reverse", "revision": "none", "precision": "float32"}


class BrokenReranker(OverlapReranker):
    name = "fake-broken-reranker"
    def load(self): raise RuntimeError("reranker weights could not be downloaded")
