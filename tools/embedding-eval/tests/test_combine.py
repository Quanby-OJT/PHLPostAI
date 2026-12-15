"""Fusing two first-stage embedders."""
from retrieval_eval.combine import combine_report, fuse_rankings
from retrieval_eval.common import DATA_DIR, load_json

DS = load_json(DATA_DIR / "v2" / "dataset.json")
QS = DS["questions"]


def test_fuse_rankings_weight_one_equals_first_candidate():
    a = {"q": ["x", "y", "z"]}
    b = {"q": ["z", "y", "x"]}
    assert fuse_rankings(a, b, 1.0)["q"] == ["x", "y", "z"]
    assert fuse_rankings(a, b, 0.0)["q"] == ["z", "y", "x"]


def test_report_is_built_and_perfect_candidate_is_never_worse():
    ids = [c["id"] for c in load_json(DATA_DIR / "v2" / "chunks.json")["chunks"]]
    perfect = {q["id"]: list(q["expected_chunk_ids"]) + [c for c in ids if c not in q["expected_chunk_ids"]] for q in QS}
    bad = {q["id"]: list(reversed(perfect[q["id"]])) for q in QS}
    text = combine_report(DS, "good", perfect, "bad", bad)
    assert "### all questions: 128 questions" in text and "### ilo: " in text
    assert "**worse**" not in text.split("| bad |")[0]
    assert "| good |" in text and "fused, 0.5 good + 0.5 bad" in text
