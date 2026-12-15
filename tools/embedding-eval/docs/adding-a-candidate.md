# Adding a candidate

A candidate is one embedder. You need the model card open for: required prefixes, vector size,
maximum length, licence, and whether it needs `trust_remote_code`.

1. **Write the class** in `src/retrieval_eval/adapters.py` (or any module you import). It subclasses
   `Candidate` and implements `load`, `embed_documents`, `embed_queries`, `vector_size` and `config`.
   Apply task prefixes inside the class and list them in `config()`. Return L2-normalized float32
   arrays and check them with `check_finite`. Use float32; do not use float16 unless the card allows it.
2. **Set the metadata**: `name`, `license` (text from the card), `local = False` for a hosted service
   (send it only synthetic or approved text) and `non_commercial = True` for a non-commercial licence.
3. **Register it**: add `ALL_CANDIDATES["your-name"] = lambda: YourClass()`.
4. **Add the expected vector size** for it to `EXPECTED` in `scripts/check_models.py`.
5. **Check it for real**: `python scripts/check_models.py --only your-name`. It prints the size, whether
   the vectors are finite, and scores per language. Then run the full `run` and `report` commands.
6. **Add a unit test** with a stand-in model object, like the ones in `tests/test_runner_adapters.py`.

If the model needs `trust_remote_code=True`, it runs Python from the model repo. Read that code first,
then pin the reviewed commit as `revision` and refuse to load without it (see `VoyageNanoAdapter`).

## Minimal stub

This stub needs no downloads. It is run by `tests/test_add_candidate_doc.py`, so it stays correct.

```python
import numpy as np
from retrieval_eval.adapters import ALL_CANDIDATES, Candidate, check_finite, normalize


class StubCandidate(Candidate):
    name = "stub"
    license = "MIT"
    local = True
    non_commercial = False
    DIM = 8

    def load(self):
        pass

    def _embed(self, texts):
        out = np.zeros((len(texts), self.DIM), dtype=np.float32)
        for i, text in enumerate(texts):
            for ch in text.lower():
                out[i, ord(ch) % self.DIM] += 1
        return check_finite(normalize(out), self.name)

    def embed_documents(self, texts, titles=None):
        return self._embed(texts)

    def embed_queries(self, texts):
        return self._embed(texts)

    @property
    def vector_size(self):
        return self.DIM

    def config(self):
        return {"model": "stub", "revision": "none", "prefix": None, "dimensions": self.DIM}


ALL_CANDIDATES["stub"] = lambda: StubCandidate()
```

Save the block as `my_stub.py` and run it without touching the package:

```
python -m retrieval_eval run --plugin my_stub.py --candidates stub --no-postgres --out results.json
python -m retrieval_eval report --results results.json --out report.md
```

`--plugin` runs your file with your privileges, so only pass files you wrote or read.

If your candidate fails to load or errors, the report lists it as NOT EVALUATED with the error.
