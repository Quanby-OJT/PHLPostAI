"""Task 2.5: dropping unretrievable questions and the provisional label."""
import pytest

from retrieval_eval.dataset_report import is_provisional, review_counts, status_markdown
from retrieval_eval.filtering import drop_unretrievable


def results_for(dataset, miss_ids, candidates=("a", "b")):
    out = {}
    for c in candidates:
        out[c] = {q["id"]: (["x" * 64] if q["id"] in miss_ids else q["expected_chunk_ids"][:1] + ["x" * 64])
                  for q in dataset["questions"]}
    return out


def test_drops_only_questions_no_candidate_retrieves(dataset):
    miss = {dataset["questions"][0]["id"], dataset["questions"][40]["id"]}
    res = results_for(dataset, miss)
    # candidate b retrieves question 40, so only question 0 is dropped
    res["b"][dataset["questions"][40]["id"]] = dataset["questions"][40]["expected_chunk_ids"]
    out = drop_unretrievable(dataset, res, k=10)
    assert [d["id"] for d in out["dropped"]] == [dataset["questions"][0]["id"]]
    assert len(out["questions"]) == len(dataset["questions"]) - 1
    assert out["content_hash"] != dataset["content_hash"]
    assert out["version"] != dataset["version"]


def test_hit_outside_top_k_counts_as_miss(dataset):
    q = dataset["questions"][0]
    res = {"a": {q["id"]: ["x" * 64] * 10 + q["expected_chunk_ids"]}}
    out = drop_unretrievable(dataset, res, k=10)
    assert q["id"] in [d["id"] for d in out["dropped"]]


def test_refuses_without_any_candidate(dataset):
    with pytest.raises(ValueError):
        drop_unretrievable(dataset, {}, k=10)


def test_report_labels_provisional_and_counts_when_all_unreviewed(dataset):
    md = status_markdown(dataset)
    assert "PROVISIONAL" in md and "checked by a native speaker" in md
    assert "| ilo | 0 | 32 |" in md
    assert "| **all** | 0 | 128 |" in md
    assert "Dropped because no candidate retrieved them: **0**" in md


def test_report_shows_reviewed_and_unreviewed_separately(dataset):
    for q in dataset["questions"]:
        if q["language"] == "en":
            q["review"] = {"status": "reviewed", "reviewer_role": "native en speaker", "date": "2026-12-01"}
    md = status_markdown(dataset)
    assert "| en | 32 | 0 |" in md and "| ceb | 0 | 32 |" in md
    assert not is_provisional(dataset, "en") and is_provisional(dataset, "ceb") and is_provisional(dataset)
    assert review_counts(dataset)["en"] == {"reviewed": 32, "unreviewed": 0}


def test_report_shows_drop_count(dataset):
    res = results_for(dataset, {dataset["questions"][5]["id"]}, candidates=("a",))
    md = status_markdown(drop_unretrievable(dataset, res))
    assert "**1**" in md and "en: 1" in md
