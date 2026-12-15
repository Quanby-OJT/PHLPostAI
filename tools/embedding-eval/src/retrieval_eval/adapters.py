"""Candidate adapters (tasks 3.2 to 3.5).

Every candidate implements `Candidate`: load, embed documents, embed queries, vector size.
Heavy libraries are imported inside `load()` so the project and its tests run without
them. Each adapter records its configuration in `config()` for the run record.
"""
from __future__ import annotations

import math
import os
from abc import ABC, abstractmethod

import numpy as np


class Candidate(ABC):
    name: str
    local: bool = True            # False: text is sent to a hosted service
    license: str = "unknown"
    non_commercial: bool = False

    @abstractmethod
    def load(self) -> None: ...

    @abstractmethod
    def embed_documents(self, texts: list[str], titles: list[str] | None = None) -> np.ndarray: ...

    @abstractmethod
    def embed_queries(self, texts: list[str]) -> np.ndarray: ...

    @property
    @abstractmethod
    def vector_size(self) -> int: ...

    @abstractmethod
    def config(self) -> dict: ...

    def sparse_documents(self, texts: list[str]):  # optional, BGE-M3 only
        return None

    def sparse_queries(self, texts: list[str]):
        return None


def resolved_revision(repo_id: str, pinned: str | None = None) -> str:
    """Commit hash of the weights actually loaded, read from the local Hugging Face cache (offline)."""
    if pinned:
        return pinned
    try:
        from huggingface_hub import snapshot_download
        return os.path.basename(snapshot_download(repo_id, local_files_only=True))
    except Exception:  # noqa: BLE001 - libraries such as model2vec may leave no `refs/main` entry
        pass
    try:
        from huggingface_hub import scan_cache_dir
        for repo in scan_cache_dir().repos:
            if repo.repo_id == repo_id and repo.repo_type == "model" and repo.revisions:
                return max(repo.revisions, key=lambda r: r.last_modified).commit_hash
    except Exception:  # noqa: BLE001
        pass
    return "unknown (not loaded)"


def _st_dim(model) -> int:
    get = getattr(model, "get_embedding_dimension", None) or model.get_sentence_embedding_dimension
    return int(get())


def normalize(a: np.ndarray) -> np.ndarray:
    a = np.asarray(a, dtype=np.float32)
    n = np.linalg.norm(a, axis=1, keepdims=True)
    return a / np.where(n == 0, 1, n)


def check_finite(a: np.ndarray, name: str) -> np.ndarray:
    if not np.isfinite(a).all():
        raise ValueError(f"{name} produced non-finite embeddings (NaN or inf)")
    return a


class OpenAIAdapter(Candidate):
    """Reference candidate: OpenAI text-embedding-3-large. HOSTED: send only synthetic or approved text."""
    name = "openai-text-embedding-3-large"
    local = False
    license = "Proprietary API (OpenAI terms)"
    MODEL = "text-embedding-3-large"

    def __init__(self, dimensions: int = 1536, batch_size: int = 64):
        self.dimensions, self.batch_size, self.client = dimensions, batch_size, None

    def load(self):
        if not os.environ.get("OPENAI_API_KEY"):
            raise RuntimeError("OPENAI_API_KEY is not set")
        from openai import OpenAI
        self.client = OpenAI()

    def _embed(self, texts):
        out = []
        for i in range(0, len(texts), self.batch_size):
            r = self.client.embeddings.create(model=self.MODEL, input=texts[i:i + self.batch_size],
                                              dimensions=self.dimensions)
            out.extend(d.embedding for d in r.data)
        return check_finite(normalize(np.array(out)), self.name)

    def embed_documents(self, texts, titles=None):
        return self._embed(texts)

    def embed_queries(self, texts):
        return self._embed(texts)

    @property
    def vector_size(self):
        return self.dimensions

    def config(self):
        return {"model": self.MODEL, "revision": "api (no revision pin)", "dimensions": self.dimensions,
                "prefix": None, "hosted": True}


class EmbeddingGemmaAdapter(Candidate):
    """google/embeddinggemma-2 through sentence-transformers.

    Per the model card: queries use `task: search result | query: {q}`, documents use
    `title: {title or none} | text: {text}`. float16 can return NaN, so the model is
    loaded in float32 and every output is checked for finite values.
    """
    name = "embeddinggemma-2"
    license = "Apache-2.0 (per model card; verify before adoption)"
    MODEL = "google/embeddinggemma-2"
    QUERY_PREFIX = "task: search result | query: "
    DOC_PREFIX = "title: {title} | text: "
    EXPECTED_SIZE = 768

    def __init__(self, revision: str | None = None, batch_size: int = 16):
        self.revision, self.batch_size, self.model = revision, batch_size, None

    def load(self):
        import torch
        from sentence_transformers import SentenceTransformer
        self.model = SentenceTransformer(self.MODEL, revision=self.revision, model_kwargs={"torch_dtype": torch.float32})

    def _encode(self, texts):
        v = self.model.encode(texts, batch_size=self.batch_size, normalize_embeddings=True, convert_to_numpy=True)
        return check_finite(np.asarray(v, dtype=np.float32), self.name)

    def embed_documents(self, texts, titles=None):
        titles = titles or [""] * len(texts)
        return self._encode([self.DOC_PREFIX.format(title=t or "none") + x for t, x in zip(titles, texts)])

    def embed_queries(self, texts):
        return self._encode([self.QUERY_PREFIX + t for t in texts])

    @property
    def vector_size(self):
        get = getattr(self.model, "get_embedding_dimension", None) or self.model.get_sentence_embedding_dimension
        return int(get())

    def config(self):
        return {"model": self.MODEL, "revision": resolved_revision(self.MODEL, self.revision),
                "dtype": "float32", "query_prefix": self.QUERY_PREFIX, "document_prefix": self.DOC_PREFIX,
                "dimensions": self.vector_size if self.model else self.EXPECTED_SIZE}


class E5SmallAdapter(Candidate):
    """intfloat/multilingual-e5-small. Model card: inputs MUST start with `query: ` or `passage: `."""
    name = "multilingual-e5-small"
    license = "MIT"
    MODEL = "intfloat/multilingual-e5-small"
    QUERY_PREFIX, DOC_PREFIX = "query: ", "passage: "

    def __init__(self, revision: str | None = None, batch_size: int = 16):
        self.revision, self.batch_size, self.model = revision, batch_size, None

    def load(self):
        from sentence_transformers import SentenceTransformer
        self.model = SentenceTransformer(self.MODEL, revision=self.revision)

    def _encode(self, texts):
        v = self.model.encode(texts, batch_size=self.batch_size, convert_to_numpy=True)
        return check_finite(normalize(np.asarray(v, dtype=np.float32)), self.name)

    def embed_documents(self, texts, titles=None):
        return self._encode([self.DOC_PREFIX + t for t in texts])

    def embed_queries(self, texts):
        return self._encode([self.QUERY_PREFIX + t for t in texts])

    @property
    def vector_size(self):
        return _st_dim(self.model)

    def config(self):
        return {"model": self.MODEL, "revision": resolved_revision(self.MODEL, self.revision),
                "query_prefix": self.QUERY_PREFIX, "document_prefix": self.DOC_PREFIX,
                "max_seq_length": getattr(self.model, "max_seq_length", 512), "dimensions": 384}


class MiniLMAdapter(Candidate):
    """sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2: no prefix, 384 dimensions.

    Its max sequence length is 128 tokens, so long chunks are truncated; the length is recorded.
    """
    name = "paraphrase-multilingual-MiniLM-L12-v2"
    license = "Apache-2.0"
    MODEL = "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"

    def __init__(self, revision: str | None = None, batch_size: int = 32):
        self.revision, self.batch_size, self.model = revision, batch_size, None

    def load(self):
        from sentence_transformers import SentenceTransformer
        self.model = SentenceTransformer(self.MODEL, revision=self.revision)

    def _encode(self, texts):
        v = self.model.encode(texts, batch_size=self.batch_size, convert_to_numpy=True)
        return check_finite(normalize(np.asarray(v, dtype=np.float32)), self.name)

    def embed_documents(self, texts, titles=None):
        return self._encode(texts)

    def embed_queries(self, texts):
        return self._encode(texts)

    @property
    def vector_size(self):
        return _st_dim(self.model)

    def config(self):
        return {"model": self.MODEL, "revision": resolved_revision(self.MODEL, self.revision), "prefix": None,
                "max_seq_length": getattr(self.model, "max_seq_length", 128), "dimensions": 384}


class VoyageNanoAdapter(Candidate):
    """MongoDB/voyage-4-nano through sentence-transformers (`encode_query` / `encode_document`).

    The card applies these prompts itself: query `Represent the query for retrieving supporting
    documents: `, document `Represent the document for retrieval: `. Output is 2048 dimensions
    by default (no truncation here, so it is compared at its native size).
    It needs `trust_remote_code=True`, which RUNS PYTHON CODE FROM THE MODEL REPOSITORY, so this
    adapter REFUSES to load unless a reviewed commit is pinned. REVIEWED_REVISION is the commit whose
    code was read on 2026-12-09: one file, modeling_qwen3_bidirectional.py (a non-causal wrapper
    around transformers' Qwen3Model plus a linear layer), importing only torch and transformers,
    with no network, subprocess, eval/exec or file access.
    """
    name = "voyage-4-nano"
    license = "Apache-2.0 (per model card; verify before adoption)"
    MODEL = "MongoDB/voyage-4-nano"
    EXPECTED_SIZE = 2048
    REVIEWED_REVISION: str | None = "587d8d6dcaec029a9779c2098d6af020e4a07c01"

    def __init__(self, revision: str | None = None, batch_size: int = 16):
        self.revision, self.batch_size, self.model = revision or self.REVIEWED_REVISION, batch_size, None

    def load(self):
        if not self.revision:
            raise RuntimeError("voyage-4-nano needs trust_remote_code; pin a reviewed commit "
                               "(VoyageNanoAdapter.REVIEWED_REVISION or revision=...) before running it")
        from sentence_transformers import SentenceTransformer
        import torch
        self.model = SentenceTransformer(self.MODEL, revision=self.revision, trust_remote_code=True,
                                         model_kwargs={"dtype": torch.float32})

    def _fix(self, v):
        return check_finite(normalize(np.asarray(v, dtype=np.float32)), self.name)

    def embed_documents(self, texts, titles=None):
        return self._fix(self.model.encode_document(texts, batch_size=self.batch_size, convert_to_numpy=True))

    def embed_queries(self, texts):
        return self._fix(self.model.encode_query(texts, batch_size=self.batch_size, convert_to_numpy=True))

    @property
    def vector_size(self):
        return _st_dim(self.model)

    def config(self):
        return {"model": self.MODEL, "revision": resolved_revision(self.MODEL, self.revision),
                "prompts": "model card prompts via encode_query/encode_document", "trust_remote_code": True, "dtype": "float32",
                "dimensions": self.vector_size if self.model else self.EXPECTED_SIZE}


class Qwen3EmbeddingAdapter(Candidate):
    """Qwen/Qwen3-Embedding-0.6B through sentence-transformers (no remote code).

    Queries use the card's `query` prompt (`Instruct: <task>\nQuery:<query>`, with the card's
    default task `Given a web search query, retrieve relevant passages that answer the query`);
    documents get no instruction. Left padding as the card recommends. 1024 dimensions, float32.
    The card needs transformers >= 4.51.
    """
    name = "qwen3-embedding-0.6b"
    license = "Apache-2.0"
    MODEL = "Qwen/Qwen3-Embedding-0.6B"
    EXPECTED_SIZE = 1024

    def __init__(self, revision: str | None = None, batch_size: int = 8):
        self.revision, self.batch_size, self.model = revision, batch_size, None

    def load(self):
        from sentence_transformers import SentenceTransformer
        import torch
        self.model = SentenceTransformer(self.MODEL, revision=self.revision,
                                         model_kwargs={"dtype": torch.float32},
                                         tokenizer_kwargs={"padding_side": "left"})

    def _fix(self, v):
        return check_finite(normalize(np.asarray(v, dtype=np.float32)), self.name)

    def embed_documents(self, texts, titles=None):
        return self._fix(self.model.encode(list(texts), batch_size=self.batch_size, convert_to_numpy=True))

    def embed_queries(self, texts):
        return self._fix(self.model.encode(list(texts), prompt_name="query", batch_size=self.batch_size,
                                           convert_to_numpy=True))

    @property
    def vector_size(self):
        return _st_dim(self.model)

    def config(self):
        prompt = getattr(self.model, "prompts", {}).get("query") if self.model else None
        return {"model": self.MODEL, "revision": resolved_revision(self.MODEL, self.revision),
                "query_prompt": prompt or "card's `query` prompt (read at load)", "document_prefix": None,
                "padding_side": "left", "dtype": "float32", "dimensions": self.vector_size if self.model else self.EXPECTED_SIZE}


def _to_numpy(x) -> np.ndarray:
    """Tensor or array to float32 numpy without importing torch (handles bfloat16 and sparse tensors)."""
    if hasattr(x, "to_dense"):
        x = x.to_dense()
    if hasattr(x, "detach"):
        x = x.detach().cpu().float().numpy()
    return np.asarray(x, dtype=np.float32)


class BekkoAdapter(Candidate):
    """hotchpotch/bekko-embedding-v1-a25m: a 25M-active-parameter mmBERT encoder, 384 dimensions.

    Model card: no query or document prefix; cosine similarity with normalized outputs; needs
    sentence-transformers >= 5 and transformers >= 5.12. Run in float32 like the other candidates.
    """
    name = "bekko-embedding-v1-a25m"
    license = "MIT"
    MODEL = "hotchpotch/bekko-embedding-v1-a25m"
    EXPECTED_SIZE = 384

    def __init__(self, revision: str | None = None, batch_size: int = 16):
        self.revision, self.batch_size, self.model = revision, batch_size, None

    def load(self):
        import torch
        from sentence_transformers import SentenceTransformer
        self.model = SentenceTransformer(self.MODEL, revision=self.revision, model_kwargs={"dtype": torch.float32})

    def _encode(self, texts):
        v = self.model.encode(list(texts), batch_size=self.batch_size, convert_to_numpy=True)
        return check_finite(normalize(_to_numpy(v)), self.name)

    def embed_documents(self, texts, titles=None):
        return self._encode(texts)

    def embed_queries(self, texts):
        return self._encode(texts)

    @property
    def vector_size(self):
        return _st_dim(self.model)

    def config(self):
        return {"model": self.MODEL, "revision": resolved_revision(self.MODEL, self.revision), "prefix": None,
                "dtype": "float32", "max_seq_length": getattr(self.model, "max_seq_length", 8192),
                "dimensions": self.EXPECTED_SIZE}


class MLateOnAdapter(Candidate):
    """lightonai/mLateOn: a multi-vector (ColBERT-style) retriever scored by MaxSim.

    Documents and queries become one 128-dimension vector per token. The score of a pair is the
    sum over query tokens of the best dot product with any document token. Token vectors are
    L2-normalized here (as late-interaction models do). `vector_size` is the per-token size.
    Because there is no single vector per text, the runner calls `score_matrix` instead of
    comparing embeddings. The card needs sentence-transformers >= 6.0 (`MultiVectorEncoder`).
    """
    name = "mlateon"
    license = "Apache-2.0"
    MODEL = "lightonai/mLateOn"
    TOKEN_DIM = 128

    def __init__(self, revision: str | None = None, batch_size: int = 16):
        self.revision, self.batch_size, self.model = revision, batch_size, None

    def load(self):
        import torch
        from sentence_transformers import MultiVectorEncoder
        self.model = MultiVectorEncoder(self.MODEL, revision=self.revision, model_kwargs={"dtype": torch.float32})

    def _tokens(self, encoded) -> list[np.ndarray]:
        out = []
        for e in encoded:
            a = _to_numpy(e)
            if a.ndim != 2:
                raise ValueError(f"expected (tokens, dim) per text, got shape {a.shape}")
            out.append(check_finite(normalize(a), self.name))
        return out

    def score_matrix(self, queries: list[str], docs: list[str], titles=None) -> np.ndarray:
        q = self._tokens(self.model.encode_query(list(queries), batch_size=self.batch_size))
        d = self._tokens(self.model.encode_document(list(docs), batch_size=self.batch_size))
        return maxsim_matrix(q, d)

    def embed_documents(self, texts, titles=None):
        raise NotImplementedError("multi-vector candidate: use score_matrix")

    def embed_queries(self, texts):
        raise NotImplementedError("multi-vector candidate: use score_matrix")

    @property
    def vector_size(self):
        return self.TOKEN_DIM

    def config(self):
        return {"model": self.MODEL, "revision": resolved_revision(self.MODEL, self.revision), "prefix": None,
                "scoring": "MaxSim over L2-normalized token vectors", "dtype": "float32",
                "token_dimensions": self.TOKEN_DIM, "dimensions": self.TOKEN_DIM}


def maxsim_matrix(queries: list[np.ndarray], docs: list[np.ndarray]) -> np.ndarray:
    """MaxSim: sum over query tokens of the largest dot product with any document token."""
    out = np.zeros((len(queries), len(docs)), dtype=np.float32)
    for j, d in enumerate(docs):
        for i, q in enumerate(queries):
            out[i, j] = (q @ d.T).max(axis=1).sum()
    return out


class MSlideOnAdapter(Candidate):
    """lightonai/mSlideOn: a learned SPARSE retriever (32,768 latent features), dot-product scored.

    The card calls `encode_query` / `encode_document` (they insert the [Q] / [D] markers), says to
    leave final normalization off, and sets `trust_remote_code=True`, which RUNS PYTHON FROM THE MODEL
    REPOSITORY. This adapter therefore REFUSES to load until a commit whose code was read is pinned in
    `REVIEWED_REVISION`. The card asks for sentence-transformers >= 6.1, < 6.2.
    Sparse vectors are converted to dense arrays here (128 chunks x 32,768 is small).
    """
    name = "mslideon"
    license = "Apache-2.0"
    MODEL = "lightonai/mSlideOn"
    EXPECTED_SIZE = 32768
    REVIEWED_REVISION: str | None = "ef8016025bfd0ea10e44ee27c4038a5852b1018a"

    def __init__(self, revision: str | None = None, batch_size: int = 16):
        self.revision, self.batch_size, self.model = revision or self.REVIEWED_REVISION, batch_size, None

    def load(self):
        if not self.revision:
            raise RuntimeError("mSlideOn needs trust_remote_code; pin a reviewed commit "
                               "(MSlideOnAdapter.REVIEWED_REVISION or revision=...) before running it")
        import torch
        from sentence_transformers import SparseEncoder
        self.model = SparseEncoder(self.MODEL, revision=self.revision, trust_remote_code=True,
                                   model_kwargs={"dtype": torch.float32})

    def _dense(self, enc):
        if isinstance(enc, (list, tuple)):
            enc = np.stack([_to_numpy(e) for e in enc])
        return check_finite(_to_numpy(enc), self.name)       # no normalization, as the card says

    def embed_documents(self, texts, titles=None):
        return self._dense(self.model.encode_document(list(texts), batch_size=self.batch_size))

    def embed_queries(self, texts):
        return self._dense(self.model.encode_query(list(texts), batch_size=self.batch_size))

    @property
    def vector_size(self):
        return self.EXPECTED_SIZE

    def config(self):
        return {"model": self.MODEL, "revision": resolved_revision(self.MODEL, self.revision), "prefix": None,
                "markers": "[Q]/[D] inserted by encode_query/encode_document", "trust_remote_code": True,
                "max_active_dims": None, "normalization": "none (dot product)", "dtype": "float32",
                "dimensions": self.EXPECTED_SIZE}


class PplxEmbedAdapter(Candidate):
    """perplexity-ai/pplx-embed-v1-0.6b through sentence-transformers (MIT, 1024 dimensions, Qwen3-based).

    Model card: no instruction or prefix for queries or documents; the model natively outputs
    UNNORMALIZED int8-quantized embeddings that are compared with cosine similarity, so they are
    cast to float32 and L2-normalized here. The card's examples use `trust_remote_code=True`, which
    RUNS PYTHON FROM THE MODEL REPOSITORY, so this adapter REFUSES to load until a commit whose code
    was read is pinned in `REVIEWED_REVISION`.
    """
    name = "pplx-embed-v1-0.6b"
    license = "MIT"
    MODEL = "perplexity-ai/pplx-embed-v1-0.6b"
    EXPECTED_SIZE = 1024
    REVIEWED_REVISION: str | None = "2c4d510dd4a732063c31a0f70193e35067b51fd8"

    def __init__(self, revision: str | None = None, batch_size: int = 8):
        self.revision, self.batch_size, self.model = revision or self.REVIEWED_REVISION, batch_size, None

    def load(self):
        if not self.revision:
            raise RuntimeError("pplx-embed needs trust_remote_code; pin a reviewed commit "
                               "(PplxEmbedAdapter.REVIEWED_REVISION or revision=...) before running it")
        import torch
        from sentence_transformers import SentenceTransformer
        self.model = SentenceTransformer(self.MODEL, revision=self.revision, trust_remote_code=True,
                                         model_kwargs={"dtype": torch.float32})

    def _encode(self, texts):
        v = self.model.encode(list(texts), batch_size=self.batch_size, convert_to_numpy=True)
        return check_finite(normalize(_to_numpy(v)), self.name)

    def embed_documents(self, texts, titles=None):
        return self._encode(texts)

    def embed_queries(self, texts):
        return self._encode(texts)

    @property
    def vector_size(self):
        return _st_dim(self.model)

    def config(self):
        return {"model": self.MODEL, "revision": resolved_revision(self.MODEL, self.revision), "prefix": None,
                "native_output": "int8-quantized, unnormalized; cast to float32 and L2-normalized here",
                "trust_remote_code": True, "dtype": "float32", "dimensions": self.EXPECTED_SIZE}


class BgeM3Adapter(Candidate):
    """BAAI/bge-m3 through FlagEmbedding. mode `dense` or `dense+sparse`.

    In dense+sparse mode the final score is 0.4*dense + 0.2*sparse, the dense and sparse
    weights the model card gives (ColBERT output is not used).
    """
    license = "MIT"
    MODEL = "BAAI/bge-m3"
    WEIGHTS = (0.4, 0.2)

    def __init__(self, mode: str = "dense", revision: str | None = None, max_length: int = 512, use_fp16: bool = False):
        if mode not in ("dense", "dense+sparse"):
            raise ValueError("mode must be 'dense' or 'dense+sparse'")
        self.mode, self.revision, self.max_length, self.use_fp16, self.model = mode, revision, max_length, use_fp16, None
        self.name = "bge-m3-dense" if mode == "dense" else "bge-m3-dense+sparse"

    def load(self):
        from FlagEmbedding import BGEM3FlagModel
        self.model = BGEM3FlagModel(self.MODEL, use_fp16=self.use_fp16, revision=self.revision) if self.revision \
            else BGEM3FlagModel(self.MODEL, use_fp16=self.use_fp16)

    def _enc(self, texts, sparse):
        return self.model.encode(texts, batch_size=12, max_length=self.max_length, return_dense=True,
                                 return_sparse=sparse, return_colbert_vecs=False)

    def embed_documents(self, texts, titles=None):
        return check_finite(normalize(self._enc(texts, False)["dense_vecs"]), self.name)

    def embed_queries(self, texts):
        return self.embed_documents(texts)

    def sparse_documents(self, texts):
        return self._enc(texts, True)["lexical_weights"] if self.mode == "dense+sparse" else None

    def sparse_queries(self, texts):
        return self.sparse_documents(texts)

    @staticmethod
    def sparse_score(q: dict, d: dict) -> float:
        return float(sum(float(w) * float(d[t]) for t, w in q.items() if t in d))

    @property
    def vector_size(self):
        return 1024

    def config(self):
        return {"model": self.MODEL, "revision": resolved_revision(self.MODEL, self.revision), "mode": self.mode,
                "max_length": self.max_length, "fp16": self.use_fp16, "prefix": None, "dimensions": 1024,
                "weights_dense_sparse": list(self.WEIGHTS) if self.mode == "dense+sparse" else None}


class BlinkAdapter(Candidate):
    """minishlab/blink-multilingual-64M, a static Model2Vec embedder (256 dimensions, MIT)."""
    name = "blink-multilingual-64M"
    license = "MIT"
    MODEL = "minishlab/blink-multilingual-64M"

    def __init__(self, revision: str | None = None):
        self.revision, self.model = revision, None

    def load(self):
        from model2vec import StaticModel
        self.model = StaticModel.from_pretrained(self.MODEL, **({"revision": self.revision} if self.revision else {}))

    def _enc(self, texts):
        return check_finite(normalize(self.model.encode(texts)), self.name)

    def embed_documents(self, texts, titles=None):
        return self._enc(texts)

    def embed_queries(self, texts):
        return self._enc(texts)

    @property
    def vector_size(self):
        return int(self.model.dim)

    def config(self):
        return {"model": self.MODEL, "revision": resolved_revision(self.MODEL, self.revision), "prefix": None,
                "dimensions": 256}


ALL_CANDIDATES = {
    "openai": lambda: OpenAIAdapter(),
    "embeddinggemma-2": lambda: EmbeddingGemmaAdapter(),
    "multilingual-e5-small": lambda: E5SmallAdapter(),
    "paraphrase-multilingual-MiniLM-L12-v2": lambda: MiniLMAdapter(),
    "voyage-4-nano": lambda: VoyageNanoAdapter(),
    "bekko-embedding-v1-a25m": lambda: BekkoAdapter(),
    "mlateon": lambda: MLateOnAdapter(),
    "mslideon": lambda: MSlideOnAdapter(),
    "pplx-embed-v1-0.6b": lambda: PplxEmbedAdapter(),
    "qwen3-embedding-0.6b": lambda: Qwen3EmbeddingAdapter(),
    "bge-m3-dense": lambda: BgeM3Adapter("dense"),
    "bge-m3-dense+sparse": lambda: BgeM3Adapter("dense+sparse"),
    "blink-multilingual-64M": lambda: BlinkAdapter(),
}
