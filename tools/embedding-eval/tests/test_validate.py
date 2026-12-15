"""Task 2.2: validator, one test per failing case."""
import pytest

from conftest import make_dataset, rehash
from retrieval_eval.validate import find_pii, validate_dataset, validate_snapshot


def errs(ds, snap):
    return validate_dataset(ds, snap)


def test_valid_fixture_passes(dataset, snapshot):
    assert errs(dataset, snapshot) == []
    assert validate_snapshot(snapshot) == []


def test_language_below_minimum_fails_and_names_language(snapshot):
    ds = make_dataset(snapshot)
    ds["questions"] = [q for q in ds["questions"] if not (q["language"] == "ilo" and int(q["id"][-3:]) >= 29)]
    e = errs(rehash(ds), snapshot)
    assert any("coverage: ilo has 29" in x for x in e)


def test_missing_language_use_case_pair_fails_and_names_cell(dataset, snapshot):
    for q in dataset["questions"]:
        if q["language"] == "ceb" and q["use_case"] == "rates":
            q["use_case"] = "tracking"
    e = errs(rehash(dataset), snapshot)
    assert "coverage: no question for ceb x rates" in e


def test_missing_code_switched_fails(dataset, snapshot):
    for q in dataset["questions"]:
        if q["language"] == "fil":
            q["code_switched"] = False
    assert "coverage: no code-switched question for fil" in errs(rehash(dataset), snapshot)


def test_question_without_expected_chunk_fails(dataset, snapshot):
    dataset["questions"][0]["expected_chunk_ids"] = []
    dataset["questions"][0]["chunk_languages"] = []
    e = errs(rehash(dataset), snapshot)
    assert any("expected_chunk_ids" in x for x in e)


def test_unknown_expected_chunk_fails(dataset, snapshot):
    dataset["questions"][0]["expected_chunk_ids"][0] = "0" * 64
    assert any("not in the snapshot" in x for x in errs(rehash(dataset), snapshot))


def test_chunk_language_mismatch_fails(dataset, snapshot):
    q = next(q for q in dataset["questions"] if q["language"] == "ceb")
    q["chunk_languages"][0] = "ceb"   # really an en chunk
    assert any("recorded as ceb" in x for x in errs(rehash(dataset), snapshot))


def test_chunk_languages_length_mismatch_fails(dataset, snapshot):
    dataset["questions"][0]["chunk_languages"].append("en")
    assert any("chunk_languages has" in x for x in errs(rehash(dataset), snapshot))


def test_duplicate_question_id_fails(dataset, snapshot):
    dataset["questions"][1]["id"] = dataset["questions"][0]["id"]
    assert any("duplicate question id" in x for x in errs(rehash(dataset), snapshot))


@pytest.mark.parametrize("text,kind", [
    ("Call me at 0917 123 4567 please", "phone number"),
    ("My number is +63 917 123 4567", "phone number"),
    ("Landline (02) 8123 4567", "phone number"),
    ("Email juan.delacruz@example.com", "email address"),
    ("Where is RR123456789PH?", "tracking number"),
    ("Item EE 123 456 789 PH stuck", "tracking number"),
    ("Reference 12345678901", "long digit sequence"),
])
def test_personal_data_in_question_fails_and_names_question(dataset, snapshot, text, kind):
    dataset["questions"][3]["question"] = text
    qid = dataset["questions"][3]["id"]
    assert f"personal data: {qid} contains a {kind}" in errs(rehash(dataset), snapshot)


@pytest.mark.parametrize("text", ["How much is a 3 kg box to Davao?", "Letter up to 20 grams costs PHP 15",
                                  "Open 8:00 to 5:00", "PHP 1,400 for 500 gram EMS", "Pila ang EMS padulong sa Amerika?"])
def test_ordinary_text_is_not_flagged(text):
    assert find_pii(text) == []


def test_personal_data_in_chunk_fails(snapshot):
    snapshot["chunks"][0]["text"] = "Contact the office at help@example.org"
    assert any("personal data: chunk" in x for x in validate_snapshot(snapshot))


def test_stale_content_hash_fails(dataset, snapshot):
    dataset["questions"][0]["question"] = "Edited after hashing?"
    assert any("content_hash is stale" in x for x in errs(dataset, snapshot))


def test_wrong_snapshot_hash_fails(dataset, snapshot):
    dataset["chunk_snapshot_hash"] = "f" * 64
    assert any("different chunk snapshot" in x for x in errs(dataset, snapshot))


def test_editing_question_changes_hash(dataset):
    before = dataset["content_hash"]
    dataset["questions"][0]["question"] += " (edited)"
    assert rehash(dataset)["content_hash"] != before
