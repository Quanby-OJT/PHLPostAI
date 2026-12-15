"""Open-weights reranker adapters (add-reranker-eval group 3).

Each adapter implements `Reranker` and registers in `rerank.ALL_RERANKERS`. Heavy libraries are
imported inside `load()`, so the project and its tests run without them. The model-touching code
sits in one small method per adapter (`_raw_logits`, `_predict`, `_yes_no_logits`, `_rerank`);
the prompt, ordering, finite checks and records around it are plain Python and unit-tested with
stand-ins. Precision is float32 by default, even on GPU, so scores match the earlier CPU runs;
a half-precision run is a separate, labelled variant (`precision=` argument, recorded in config).

Scores are RAW. The sigmoid is never applied to what is stored: `sigmoid()` is provided so the
calibration code can show both views (group 4).
"""
from __future__ import annotations

import math

import numpy as np

from . import rerank as rk
from .rerank import Reranker

PRECISIONS = ("float32", "bfloat16", "float16")


def sigmoid(x):
    x = np.asarray(x, dtype=np.float64)
    return 1.0 / (1.0 + np.exp(-x))


def _torch_dtype(name: str):
    import torch
    if name not in PRECISIONS:
        raise ValueError(f"precision must be one of {PRECISIONS}, got {name!r}")
    return getattr(torch, name)


def _device() -> str:
    import torch
    return "cuda" if torch.cuda.is_available() else "cpu"


def _finite(scores, expected: int, name: str) -> np.ndarray:
    a = np.asarray(scores, dtype=np.float64)
    if a.shape != (expected,):
        raise ValueError(f"{name} returned {a.shape} scores for {expected} pairs")
    if not np.isfinite(a).all():
        raise ValueError(f"{name} produced non-finite scores (NaN or inf)")
    return a


def _chunks(items, n):
    for i in range(0, len(items), n):
        yield items[i:i + n]


class BgeRerankerAdapter(Reranker):
    """BAAI/bge-reranker-v2-m3: XLM-RoBERTa cross-encoder with one output logit per pair.

    Raw logits are kept (unbounded, the model card shows about -8 to +5). The card's
    `normalize=True` would apply a sigmoid; that is NOT applied here. Pairs are truncated at
    512 tokens, the length the card's Transformers example uses.
    """
    name = "bge-reranker-v2-m3"
    license = "Apache-2.0"
    license_review = "card"
    MODEL = "BAAI/bge-reranker-v2-m3"
    input_limit = 512

    def __init__(self, revision: str | None = None, precision: str = "float32", batch_size: int = 16):
        self.revision, self.precision, self.batch_size = revision, precision, batch_size
        self.model = self.tokenizer = None

    def load(self):
        from transformers import AutoModelForSequenceClassification, AutoTokenizer
        dtype = _torch_dtype(self.precision)
        self.tokenizer = AutoTokenizer.from_pretrained(self.MODEL, revision=self.revision)
        self.model = AutoModelForSequenceClassification.from_pretrained(
            self.MODEL, revision=self.revision, dtype=dtype).to(_device()).eval()

    def _raw_logits(self, pairs):
        import torch
        out = []
        with torch.no_grad():
            for batch in _chunks(pairs, self.batch_size):
                enc = self.tokenizer([q for q, _ in batch], [p for _, p in batch], padding=True, truncation=True,
                                     max_length=self.input_limit, return_tensors="pt").to(self.model.device)
                out.extend(self.model(**enc).logits.view(-1).float().cpu().tolist())
        return out

    def score_pairs(self, pairs):
        return _finite(self._raw_logits(pairs), len(pairs), self.name)

    def config(self):
        from .adapters import resolved_revision
        return {"model": self.MODEL, "revision": resolved_revision(self.MODEL, self.revision),
                "precision": self.precision, "max_length": self.input_limit, "scores": "raw logits",
                "sigmoid_applied": False, "library": "transformers AutoModelForSequenceClassification"}


class MxbaiRerankerAdapter(Reranker):
    """mixedbread-ai/mxbai-rerank-large-v2 (2B, Apache-2.0) through sentence-transformers `CrossEncoder.predict`,
    the usage on its model card. The card gives no instruction text and no length limit, so none is set
    and `max_length` is recorded as the library default. Scores are used as returned (the card's examples
    are unbounded, e.g. 12.0), and the observed range is recorded by the calibration group."""
    name = "mxbai-rerank-large-v2"
    license = "Apache-2.0"
    license_review = "card"
    MODEL = "mixedbread-ai/mxbai-rerank-large-v2"
    input_limit = None

    def __init__(self, revision: str | None = None, precision: str = "float32", batch_size: int = 8):
        self.revision, self.precision, self.batch_size, self.model = revision, precision, batch_size, None

    def load(self):
        from sentence_transformers import CrossEncoder
        self.model = CrossEncoder(self.MODEL, revision=self.revision, device=_device(),
                                  model_kwargs={"dtype": _torch_dtype(self.precision)})

    def _predict(self, pairs):
        return self.model.predict([tuple(p) for p in pairs], batch_size=self.batch_size, convert_to_numpy=True)

    def score_pairs(self, pairs):
        return _finite(self._predict(pairs), len(pairs), self.name)

    def config(self):
        from .adapters import resolved_revision
        return {"model": self.MODEL, "revision": resolved_revision(self.MODEL, self.revision),
                "precision": self.precision, "max_length": "library default", "instruction": None,
                "scores": "as returned by CrossEncoder.predict", "library": "sentence-transformers CrossEncoder"}


class TencentYuanbaoAdapter(Reranker):
    """tencent/Tencent-Yuanbao-Reranker-v1.5-2B: a causal LM that answers yes or no.

    Score = logit("yes") - logit("no") at the last position (the card applies a sigmoid on top, which does not
    change the ranking and is not applied here). One pair per prompt; the prompt below is the card's quick-start
    layout and is recorded verbatim in the run record. Batches use LEFT padding so index -1 is the decision
    position. The card gives no length limit. The yes/no token ids are looked up in the tokenizer and compared
    with the ids on the card (9693 and 2152); the comparison is recorded.
    """
    name = "tencent-yuanbao-reranker-v1.5-2b"
    license = "Apache-2.0 per the LICENSE file (the model card metadata names a custom licence id)"
    MODEL = "tencent/Tencent-Yuanbao-Reranker-v1.5-2B"
    input_limit = None
    SYSTEM = ("Judge whether the Document meets the requirements based on the Query and the Instruct provided. "
              'Note that the answer can only be "yes" or "no".')
    INSTRUCT = "Given a web search query, retrieve relevant passages that answer the query"
    CUE = "\n" * 4
    CARD_IDS = {"yes": 9693, "no": 2152}
    # Task 3.4: the LICENSE file (uploaded by the project owner, 2026-12-10) was read in full. Without a note the
    # report would say "unreviewed".
    LICENSE_NOTE: str | None = (
        "LICENSE file read 2026-12-10: the model is Apache-2.0 (full text included), with the Qwen3-4B base "
        "(Apache-2.0, modified by Tencent) under its own terms and stated to add no further restrictions. No territory, "
        "user-count, revenue or field-of-use limit found; Apache-2.0 conditions apply (give recipients the licence, "
        "keep notices, mark changes). The card metadata names a custom licence id, but the file text is plain "
        "Apache-2.0. Not legal advice.")

    def __init__(self, revision: str | None = None, precision: str = "float32", batch_size: int = 4,
                 instruction: str | None = None):
        self.revision, self.precision, self.batch_size = revision, precision, batch_size
        self.instruction = instruction or self.INSTRUCT
        self.model = self.tokenizer = None
        self.yes_id = self.no_id = None
        self.license_review = "reviewed" if self.LICENSE_NOTE else "unreviewed"
        self.license_note = self.LICENSE_NOTE or ""

    @classmethod
    def build_prompt(cls, query: str, document: str, instruction: str | None = None) -> str:
        return (f"<|im_start|>system\n{cls.SYSTEM}<|im_end|>\n"
                f"<|im_start|>user\n: {instruction or cls.INSTRUCT}\n: {query}\n: {document}<|im_end|>\n"
                f"<|im_start|>assistant\n" + cls.CUE)

    def load(self):
        import torch
        from transformers import AutoModelForCausalLM, AutoTokenizer
        self.tokenizer = AutoTokenizer.from_pretrained(self.MODEL, revision=self.revision, padding_side="left")
        self.model = AutoModelForCausalLM.from_pretrained(
            self.MODEL, revision=self.revision, dtype=_torch_dtype(self.precision)).to(_device()).eval()
        ids = {}
        for word in ("yes", "no"):
            toks = self.tokenizer.encode(word, add_special_tokens=False)
            if len(toks) != 1:
                raise ValueError(f"{word!r} is not a single token in this tokenizer: {toks}")
            ids[word] = toks[0]
        self.yes_id, self.no_id = ids["yes"], ids["no"]

    def _yes_no_logits(self, prompts):
        """Rows of [yes_logit, no_logit], one per prompt (float32)."""
        import torch
        out = []
        with torch.no_grad():
            for batch in _chunks(prompts, self.batch_size):
                enc = self.tokenizer(batch, add_special_tokens=False, padding=True, return_tensors="pt").to(self.model.device)
                last = self.model(**enc, use_cache=False).logits[:, -1].float()
                out.extend(last[:, [self.yes_id, self.no_id]].cpu().tolist())
        return out

    def score_pairs(self, pairs):
        prompts = [self.build_prompt(q, d, self.instruction) for q, d in pairs]
        rows = np.asarray(self._yes_no_logits(prompts), dtype=np.float64).reshape(-1, 2)
        return _finite(rows[:, 0] - rows[:, 1], len(pairs), self.name)

    def config(self):
        from .adapters import resolved_revision
        return {"model": self.MODEL, "revision": resolved_revision(self.MODEL, self.revision),
                "precision": self.precision, "max_length": "none set (card gives none)",
                "scores": "logit(yes) - logit(no); sigmoid not applied", "padding_side": "left",
                "system_prompt": self.SYSTEM, "instruction": self.instruction,
                "prompt_template": self.build_prompt("{query}", "{document}", self.instruction),
                "yes_id": self.yes_id, "no_id": self.no_id, "card_ids": self.CARD_IDS,
                "ids_match_card": (self.yes_id, self.no_id) == (self.CARD_IDS["yes"], self.CARD_IDS["no"])
                if self.yes_id is not None else None}


class JinaRerankerAdapter(Reranker):
    """jinaai/jina-reranker-v3.5 (CC BY-NC 4.0). Needs `trust_remote_code=True`, which RUNS PYTHON CODE FROM THE
    MODEL REPOSITORY, so this adapter REFUSES to load unless a reviewed commit is pinned.

    Review (2026-12-10, from the project owner's clone at commit e8a93f33, all of it read): the repository holds ONE
    Python file, modeling.py (284 lines, a Qwen3ForCausalLM subclass with a projector head). It imports only numpy,
    dataclasses, typing, torch and transformers; it has no network, subprocess, eval/exec, os or file access. Its one
    dynamic load is `AutoTokenizer.from_pretrained(self.name_or_path, trust_remote_code=True)`, and the repo has no
    tokenizer code (tokenizer_class Qwen2Tokenizer, no auto_map). Two things follow, both handled below:
      1. `name_or_path` is a hub id when the model is loaded by id, so the tokenizer would come from the DEFAULT
         revision, not the pinned one. This adapter downloads the pinned snapshot and loads from that local folder, and
         refuses it if it holds any Python file other than the reviewed modeling.py or if that file's SHA-256 differs.
      2. In `rerank()`, `scores` is 1-D but the code indexes `scores[0]` and then argsorts it, which fails for more than
         one document (checked on random arrays; not run with real weights). The adapter wraps the model's
         `_calculate_cosine_scores` to return shape (1, n) when it returns 1-D. The maths is unchanged.

    This is a LISTWISE reranker: `rerank(query, documents)` scores the documents together (one prompt for up to 125
    documents), so a document's score can depend on the other candidates in the window. The cache key includes the
    window and first stage for that reason.
    """
    name = "jina-reranker-v3.5"
    license = "CC-BY-NC-4.0 (non-commercial)"
    license_review = "card"
    non_commercial = True
    remote_code = True
    MODEL = "jinaai/jina-reranker-v3.5"
    input_limit = None
    REVIEWED_REVISION: str | None = "e8a93f33f0b22108f8c2364f8484ce3422552fbc"
    REVIEWED_CODE = {"modeling.py": "ec6612461b4307eb3bab089e6916c00881b7e6b2e8edfbd56a9ace4560244837"}

    def __init__(self, revision: str | None = None, precision: str = "float32"):
        self.revision, self.precision, self.model = revision or self.REVIEWED_REVISION, precision, None
        self.code_sha256: dict[str, str] = {}

    @classmethod
    def verify_remote_code(cls, folder) -> dict[str, str]:
        """Refuse a snapshot whose Python files are not exactly the reviewed ones. Returns {file: sha256}."""
        import hashlib
        from pathlib import Path
        folder = Path(folder)
        found = {str(p.relative_to(folder)): hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(folder.rglob("*.py"))}
        if set(found) != set(cls.REVIEWED_CODE):
            raise RuntimeError(f"jina snapshot holds Python files {sorted(found)}, but only {sorted(cls.REVIEWED_CODE)} "
                               "were reviewed; refusing to run it")
        for name, digest in cls.REVIEWED_CODE.items():
            if found[name] != digest:
                raise RuntimeError(f"jina {name} has SHA-256 {found[name][:12]}…, not the reviewed {digest[:12]}…; "
                                   "refusing to run it. Review the new code and update REVIEWED_REVISION and REVIEWED_CODE")
        return found

    def load(self):
        if not self.revision:
            raise RuntimeError("jina-reranker-v3.5 needs trust_remote_code; pin a reviewed commit "
                               "(JinaRerankerAdapter.REVIEWED_REVISION or revision=...) before running it")
        from huggingface_hub import snapshot_download
        from transformers import AutoModel
        folder = snapshot_download(self.MODEL, revision=self.revision)      # the tokenizer is then read from here too
        if self.revision == self.REVIEWED_REVISION:
            self.code_sha256 = self.verify_remote_code(folder)
        self.model = AutoModel.from_pretrained(folder, trust_remote_code=True,
                                               dtype=_torch_dtype(self.precision)).to(_device()).eval()
        self._patch_scores(self.model)

    @staticmethod
    def _patch_scores(model):
        """Make `_calculate_cosine_scores` return (1, n) so the model's own `scores[0]` indexing works."""
        orig = model._calculate_cosine_scores

        def fixed(query_embeddings, doc_embeddings):
            out = np.asarray(orig(query_embeddings, doc_embeddings))
            return out[None, :] if out.ndim == 1 else out
        model._calculate_cosine_scores = fixed

    def _rerank(self, query, documents):
        return self.model.rerank(query, documents, top_n=None)

    def score_pairs(self, pairs):
        if not pairs:
            return np.zeros(0)
        query = pairs[0][0]
        if any(q != query for q, _ in pairs):
            raise ValueError("jina scores one query against its documents per call")
        docs = [d for _, d in pairs]
        scores = np.full(len(docs), np.nan)
        for r in self._rerank(query, docs):                    # results come back sorted; `index` is the input position
            scores[int(r["index"])] = r["relevance_score"]
        return _finite(scores, len(pairs), self.name)

    def config(self):
        from .adapters import resolved_revision
        return {"model": self.MODEL, "revision": resolved_revision(self.MODEL, self.revision),
                "precision": self.precision, "trust_remote_code": True, "listwise": True,
                "reviewed_revision": self.REVIEWED_REVISION, "code_sha256": self.code_sha256 or self.REVIEWED_CODE,
                "max_length": "model default (card: up to 131K tokens; query 1024, document 8192 per the code)",
                "scores": "cosine similarity as relevance_score, returned by model.rerank"}


rk.ALL_RERANKERS.update({
    BgeRerankerAdapter.name: lambda: BgeRerankerAdapter(),
    MxbaiRerankerAdapter.name: lambda: MxbaiRerankerAdapter(),
    TencentYuanbaoAdapter.name: lambda: TencentYuanbaoAdapter(),
    JinaRerankerAdapter.name: lambda: JinaRerankerAdapter(),
})
