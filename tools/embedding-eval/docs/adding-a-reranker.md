# Adding a reranker

A reranker scores (query, passage) pairs. The evaluation gives it the top candidates of one first stage and reorders
them by score. Open the model card first and note: how pairs must be formatted (prompt or instruction text), the input
length limit, the score scale (raw logit, probability, cosine), the licence, and whether it needs `trust_remote_code`.

1. **Write the class** in `src/retrieval_eval/rerankers.py` (or any file you pass with `--plugin`). Subclass `Reranker`
   and implement `load`, `score_pairs` and `config`. `score_pairs(pairs)` takes a list of `(query, passage)` and returns
   one finite float per pair, **raw** (do not squash a logit with a sigmoid; the calibration section does that
   comparison). Put the model call in one small method so a test can replace it with a stand-in.
2. **Set the metadata**: `name`, `license` (text from the card), `license_review` (`"card"` if you only read the card,
   `"reviewed"` plus a `license_note` once you read the licence file, otherwise it shows as UNREVIEWED), `input_limit`
   (tokens, or `None`), `local = False` for a hosted service, `non_commercial = True` for a non-commercial licence.
3. **Record everything that changes scores in `config()`**: model id, revision, precision, prompt or instruction text.
   It goes into the run record and into the cache key, so changing it never reuses old scores. Load in float32 unless
   you are deliberately running a labelled half-precision variant.
4. **Release memory**: keep the model in `self.model` (and `self.tokenizer`). The stage calls `unload()` after every
   reranker, which drops them; override `unload()` if you hold anything else on the GPU.
5. **Remote code**: if the model needs `trust_remote_code=True`, set `remote_code = True`, read all of the repository's
   Python, and pin the reviewed commit. Refuse to load without it (see `JinaRerankerAdapter`, which also checks the code's
   SHA-256 and loads the tokenizer from the pinned snapshot).
6. **Register it**: `ALL_RERANKERS["your-name"] = lambda: YourClass()`.
7. **Check real weights**: `python scripts/check_rerankers.py your-name`. It prints whether scores are finite, whether
   the relevant chunk beat the irrelevant one, the raw range, time, and GPU memory before and after unload.
8. **Add a unit test** with a stand-in for the model call, like `tests/test_rerankers.py`.

## Minimal stub

This stub needs no downloads. It is run by `tests/test_add_reranker_doc.py`, so it stays correct.

```python
import numpy as np
from retrieval_eval.rerank import ALL_RERANKERS, Reranker


class StubReranker(Reranker):
    name = "stub-reranker"
    license = "MIT"
    license_review = "card"
    input_limit = 512

    def load(self):
        pass

    def score_pairs(self, pairs):
        # share of the query's words that appear in the passage
        scores = []
        for query, passage in pairs:
            q, p = set(query.lower().split()), set(passage.lower().split())
            scores.append(len(q & p) / max(len(q), 1))
        return np.array(scores)

    def config(self):
        return {"model": "stub", "revision": "none", "precision": "float32", "instruction": None}


ALL_RERANKERS["stub-reranker"] = lambda: StubReranker()
```

Save the block as `my_reranker.py`. First make a results file with a first stage on chunk snapshot 2, then rerank it
and write the report. Your file runs with your privileges, so only pass files you wrote or read.

```
python -m retrieval_eval run --candidates bge-m3-dense --no-postgres --chunks data/v2/chunks.json --dataset data/v2/dataset.json --out results.json
python -m retrieval_eval rerank --plugin my_reranker.py --results results.json --first-stage bge-m3-dense:dense --window 20 --rerankers stub-reranker --chunks data/v2/chunks.json --dataset data/v2/dataset.json --out results-rerank.json
python -m retrieval_eval report --results results-rerank.json --dataset data/v2/dataset.json --out report.md
```

If your reranker fails to load or errors, the report lists it as NOT EVALUATED with the error; it is never scored
as zero. To run it in the full evaluation, pass its name to `scripts/run_reranker_eval.py --rerankers ...` together with
`--plugin`-style registration by importing your file in `rerankers.py`.
