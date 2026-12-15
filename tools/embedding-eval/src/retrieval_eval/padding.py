"""Zero-padding of bge-m3 vectors to the PHLPost column size (evaluation shortcut).

Trailing zeros change neither dot products nor norms, so cosine similarity and the
ranking are exactly those of the unpadded vectors. This is not the production migration.
Query and chunk vectors must both go through pad_vectors.
"""
from __future__ import annotations

import numpy as np

SOURCE_DIM = 1024  # bge-m3 dense
TARGET_DIM = 1536  # PHLPost vector(1536) column / PINNED_EMBEDDING_DIMENSIONS


def pad_vectors(vectors, source_dim: int = SOURCE_DIM, target_dim: int = TARGET_DIM) -> np.ndarray:
    """Pad a vector (d,) or a batch (n, d) with zeros on the right to target_dim."""
    arr = np.asarray(vectors)
    if arr.ndim not in (1, 2):
        raise ValueError(f"expected a vector or a batch of vectors, got shape {arr.shape}")
    if arr.shape[-1] != source_dim:
        raise ValueError(f"expected {source_dim}-dim vectors, got {arr.shape[-1]}")
    if target_dim < source_dim:
        raise ValueError("target_dim is smaller than source_dim: padding cannot shrink vectors")
    if not np.all(np.isfinite(arr)):
        raise ValueError("vectors contain non-finite values")
    out = np.zeros(arr.shape[:-1] + (target_dim,), dtype=arr.dtype if arr.dtype.kind == "f" else np.float32)
    out[..., :source_dim] = arr
    return out


def cosine(a, b) -> float:
    a = np.asarray(a, dtype=np.float64)
    b = np.asarray(b, dtype=np.float64)
    return float(a @ b / (np.linalg.norm(a) * np.linalg.norm(b)))
