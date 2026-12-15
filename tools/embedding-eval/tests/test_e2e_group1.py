import re
from pathlib import Path

import numpy as np
import pytest

from retrieval_eval import verdict_rule as vr
from retrieval_eval.padding import SOURCE_DIM, TARGET_DIM, cosine, pad_vectors


# ---- 1.1 verdict rule ----

def test_rule_file_registered_values():
    r = vr.load_rule()
    assert (r.min_pooled_gain, r.max_language_drop, r.ci_level) == (0.10, 0.10, 0.95)
    assert r.must_exclude_zero and len(r.rule_hash) == 64


def _write_rule(tmp_path, gain="0.10", drop="0.10"):
    text = vr.RULE_PATH.read_text(encoding="utf-8")
    text = re.sub(r"min_pooled_gain: [\d.]+", f"min_pooled_gain: {gain}", text)
    text = re.sub(r"max_language_drop: [\d.]+", f"max_language_drop: {drop}", text)
    p = tmp_path / "rule.md"
    p.write_text(text, encoding="utf-8")
    return p


def test_verdict_reads_thresholds_from_the_file(tmp_path):
    gaps = {"en": 0.12, "fil": 0.12, "ceb": 0.12, "ilo": 0.12}
    default = vr.load_rule()
    assert vr.apply_rule(default, 0.12, 0.05, 0.19, gaps).verdict == "much-better"
    stricter = vr.load_rule(_write_rule(tmp_path, gain="0.15"))
    assert vr.apply_rule(stricter, 0.12, 0.05, 0.19, gaps).verdict == "not-shown"
    assert stricter.rule_hash != default.rule_hash


def test_language_drop_threshold_comes_from_the_file(tmp_path):
    gaps = {"en": 0.2, "fil": 0.2, "ceb": 0.2, "ilo": -0.07}
    assert vr.apply_rule(vr.load_rule(), 0.12, 0.05, 0.19, gaps).verdict == "much-better"
    tight = vr.load_rule(_write_rule(tmp_path, drop="0.05"))
    res = vr.apply_rule(tight, 0.12, 0.05, 0.19, gaps)
    assert res.verdict == "language-regression" and res.regressed_languages == ("ilo",)


def test_rule_boundaries():
    r = vr.load_rule()
    gaps = {"en": 0.1}
    assert vr.apply_rule(r, 0.10, 0.01, 0.2, gaps).verdict == "much-better"  # gain exactly at the bar
    assert vr.apply_rule(r, 0.099, 0.01, 0.2, gaps).verdict == "not-shown"
    assert vr.apply_rule(r, 0.15, 0.0, 0.3, gaps).verdict == "not-shown"  # interval touches zero
    assert vr.apply_rule(r, 0.15, 0.02, 0.3, {"ilo": -0.10}).verdict == "much-better"  # exactly at the drop
    assert vr.apply_rule(r, 0.15, 0.02, 0.3, {"ilo": -0.11}).verdict == "language-regression"


def test_no_threshold_literals_in_verdict_code():
    src = Path(vr.__file__).read_text(encoding="utf-8")
    assert not re.search(r"\b0\.10?\b", src), "thresholds must not be hard-coded in verdict_rule.py"


def test_missing_or_bad_block(tmp_path):
    p = tmp_path / "x.md"
    p.write_text("no block here", encoding="utf-8")
    with pytest.raises(vr.RuleError):
        vr.load_rule(p)
    p.write_text("```verdict-rule\nversion: 1\n```", encoding="utf-8")
    with pytest.raises(vr.RuleError):
        vr.load_rule(p)


# ---- 1.2 padding ----

def _vecs(n, seed=0):
    return np.random.default_rng(seed).standard_normal((n, SOURCE_DIM)).astype(np.float32)


def test_padded_cosine_equals_unpadded_both_sides():
    queries, chunks = _vecs(20, 1), _vecs(50, 2)
    pq, pc = pad_vectors(queries), pad_vectors(chunks)
    assert pq.shape == (20, TARGET_DIM) and pc.shape == (50, TARGET_DIM)
    for q, pqv in zip(queries, pq):
        for c, pcv in zip(chunks, pc):
            assert cosine(pqv, pcv) == pytest.approx(cosine(q, c), abs=1e-6)


def test_padding_keeps_ranking_and_norm():
    q, chunks = _vecs(1, 3)[0], _vecs(40, 4)
    before = np.argsort([-cosine(q, c) for c in chunks])
    pq, pc = pad_vectors(q), pad_vectors(chunks)
    after = np.argsort([-cosine(pq, c) for c in pc])
    assert list(before) == list(after)
    assert np.linalg.norm(pq) == pytest.approx(np.linalg.norm(q), rel=1e-6)
    assert np.all(pc[:, SOURCE_DIM:] == 0)


def test_padding_guards():
    with pytest.raises(ValueError):
        pad_vectors(np.zeros((2, 1536), dtype=np.float32))  # already padded: refuse double padding
    with pytest.raises(ValueError):
        pad_vectors(np.zeros((2, 512), dtype=np.float32))
    with pytest.raises(ValueError):
        pad_vectors(np.full((1, 1024), np.nan, dtype=np.float32))
    with pytest.raises(ValueError):
        pad_vectors(_vecs(1), target_dim=512)
    with pytest.raises(ValueError):
        pad_vectors(np.zeros((1, 2, 1024)))


# ---- 1.3 pipeline notes ----
import importlib.util
import os

_spec = importlib.util.spec_from_file_location(
    "verify_pipeline_notes", Path(__file__).resolve().parents[1] / "scripts" / "verify_pipeline_notes.py")
vpn = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(vpn)


def test_verifier_flags_wrong_line_and_missing_file(tmp_path):
    (tmp_path / "a.py").write_text("one\ntwo\n", encoding="utf-8")
    notes = tmp_path / "n.md"
    notes.write_text("| `a.py:2` | `two` | ok |\n| `a.py:1` | `two` | wrong line |\n"
                     "| `a.py:9` | `x` | out of range |\n| `b.py:1` | `x` | missing |\n", encoding="utf-8")
    problems = vpn.verify(notes, tmp_path)
    assert len(problems) == 3 and not any("a.py:2" in p for p in problems)


def test_verifier_refuses_paths_outside_clone(tmp_path):
    clone = tmp_path / "c"
    clone.mkdir()
    notes = tmp_path / "n.md"
    notes.write_text("| `../x.py:1` | `x` | escape |\n", encoding="utf-8")
    assert "outside the clone" in vpn.verify(notes, clone)[0]


def test_notes_references_match_the_clone():
    clone = os.environ.get("PHLPOST_CLONE")
    if not clone:
        pytest.skip("set PHLPOST_CLONE to a read-only clone of the PHLPost repo to verify the notes")
    assert vpn.verify(vpn.DEFAULT_NOTES, Path(clone)) == []
