"""Tasks 2.3 to 2.5 on the real data files."""
import pytest

from retrieval_eval.chunks import build_snapshot
from retrieval_eval.common import DATA_DIR, chunk_id, load_json
from retrieval_eval.dataset import build_dataset
from retrieval_eval.validate import validate_dataset, validate_snapshot

SOURCE = DATA_DIR / "source" / "knowledge.yaml"
DRAFTS = DATA_DIR / "source" / "questions.yaml"


def test_chunk_ids_identical_across_two_builds():
    a, b = build_snapshot(SOURCE), build_snapshot(SOURCE)
    assert [c["id"] for c in a["chunks"]] == [c["id"] for c in b["chunks"]]
    assert a["snapshot_hash"] == b["snapshot_hash"]


def test_chunk_id_ignores_whitespace_only_changes():
    assert chunk_id("Post office  hours\n are 8 to 5.") == chunk_id("Post office hours are 8 to 5.")
    assert chunk_id("hours are 8 to 5") != chunk_id("hours are 8 to 6")


def test_committed_snapshot_matches_fresh_build():
    assert load_json(DATA_DIR / "chunks.json") == build_snapshot(SOURCE)


def test_snapshot_is_valid_and_covers_every_language():
    snap = build_snapshot(SOURCE)
    assert validate_snapshot(snap) == []
    assert {c["language"] for c in snap["chunks"]} == {"en", "fil", "ceb", "ilo"}


def test_draft_dataset_passes_validator():
    snap = build_snapshot(SOURCE)
    ds = build_dataset(DRAFTS, snap)
    assert validate_dataset(ds, snap) == []
    assert ds == load_json(DATA_DIR / "dataset.json"), "data/dataset.json is out of date: run build-dataset"


def test_every_question_is_unreviewed():
    ds = load_json(DATA_DIR / "dataset.json")
    assert {q["review"]["status"] for q in ds["questions"]} == {"unreviewed"}


def test_dataset_has_cross_and_same_language_pairs():
    ds = load_json(DATA_DIR / "dataset.json")
    pairs = {(q["language"], cl) for q in ds["questions"] for cl in q["chunk_languages"]}
    for lang in ("fil", "ceb", "ilo"):
        assert (lang, "en") in pairs and (lang, lang) in pairs


def test_changed_questions_with_same_version_are_refused(tmp_path):
    snap = build_snapshot(SOURCE)
    prev = build_dataset(DRAFTS, snap)
    edited = tmp_path / "q.yaml"
    edited.write_text(DRAFTS.read_text(encoding="utf-8").replace("How do I track my package?", "How do I track my parcel?"),
                      encoding="utf-8")
    with pytest.raises(ValueError, match="bump `version`"):
        build_dataset(edited, snap, prev)
