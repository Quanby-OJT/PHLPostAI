"""Shared constants and hashing helpers."""
from __future__ import annotations

import hashlib
import json
import re
import unicodedata
from pathlib import Path

LANGUAGES = ("en", "fil", "ceb", "ilo")
USE_CASES = ("tracking", "rates", "postal-id", "service-info")
MIN_PER_LANGUAGE = 30

PROJECT_ROOT = Path(__file__).resolve().parents[2]
SCHEMA_DIR = PROJECT_ROOT / "schema"
DATA_DIR = PROJECT_ROOT / "data"


def normalize_text(text: str) -> str:
    """NFC-normalize and collapse whitespace, so ids ignore formatting noise."""
    return re.sub(r"\s+", " ", unicodedata.normalize("NFC", text)).strip()


def chunk_id(text: str) -> str:
    return hashlib.sha256(normalize_text(text).encode("utf-8")).hexdigest()


def canonical_hash(obj) -> str:
    data = json.dumps(obj, sort_keys=True, ensure_ascii=False, separators=(",", ":"))
    return hashlib.sha256(data.encode("utf-8")).hexdigest()


def load_json(path: Path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def write_json(path: Path, obj) -> None:
    Path(path).write_text(json.dumps(obj, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def load_schema(name: str) -> dict:
    return load_json(SCHEMA_DIR / name)
