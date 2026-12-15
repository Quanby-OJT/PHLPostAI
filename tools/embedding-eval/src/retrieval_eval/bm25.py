"""BM25 keyword retrieval over the same tokenization as the Postgres `simple` config (task 3.6).

`simple` lowercases and splits on non-word characters without stemming or stop words.
Parameters are the usual Okapi defaults, k1=1.5 and b=0.75, with the non-negative idf
log(1 + (N - df + 0.5) / (df + 0.5)).
"""
from __future__ import annotations

import math
import re
import unicodedata
from collections import Counter

K1, B = 1.5, 0.75
_TOKEN = re.compile(r"\w+", re.UNICODE)


def tokenize(text: str) -> list[str]:
    return _TOKEN.findall(unicodedata.normalize("NFC", text).lower())


class BM25:
    def __init__(self, ids: list[str], texts: list[str], k1: float = K1, b: float = B):
        self.ids, self.k1, self.b = ids, k1, b
        self.docs = [Counter(tokenize(t)) for t in texts]
        self.lens = [sum(d.values()) for d in self.docs]
        self.avgdl = sum(self.lens) / len(self.lens) if self.lens else 0.0
        df: Counter = Counter()
        for d in self.docs:
            df.update(d.keys())
        n = len(self.docs)
        self.idf = {t: math.log(1 + (n - c + 0.5) / (c + 0.5)) for t, c in df.items()}

    def scores(self, query: str) -> list[float]:
        terms = tokenize(query)
        out = []
        for d, dl in zip(self.docs, self.lens):
            s = 0.0
            for t in terms:
                f = d.get(t, 0)
                if f:
                    s += self.idf[t] * f * (self.k1 + 1) / (f + self.k1 * (1 - self.b + self.b * dl / self.avgdl))
            out.append(s)
        return out

    def rank(self, query: str, top: int = 50) -> list[str]:
        """Chunk ids by descending score. Chunks with score 0 are not returned (no match)."""
        sc = self.scores(query)
        order = sorted((i for i, s in enumerate(sc) if s > 0), key=lambda i: (-sc[i], i))
        return [self.ids[i] for i in order[:top]]
