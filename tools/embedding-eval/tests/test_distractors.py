"""add-reranker-eval task 1.1: chunk snapshot 2 with synthetic distractors."""
from collections import Counter

from retrieval_eval.chunks import build_snapshot
from retrieval_eval.common import DATA_DIR, LANGUAGES, USE_CASES, load_json
from retrieval_eval.dataset import build_dataset
from retrieval_eval.validate import validate_dataset, validate_snapshot

SOURCE = DATA_DIR / "source" / "knowledge.yaml"
DISTRACTORS = DATA_DIR / "source" / "distractors.yaml"
DRAFTS = DATA_DIR / "source" / "questions.yaml"
V1_CHUNKS, V1_DATASET = load_json(DATA_DIR / "chunks.json"), load_json(DATA_DIR / "dataset.json")
V2_CHUNKS, V2_DATASET = load_json(DATA_DIR / "v2" / "chunks.json"), load_json(DATA_DIR / "v2" / "dataset.json")


def build_v2():
    return build_snapshot([SOURCE, DISTRACTORS], version="2")


def test_committed_v2_snapshot_and_dataset_match_fresh_build():
    snap = build_v2()
    assert V2_CHUNKS == snap, "data/v2/chunks.json is out of date: run build-chunks for snapshot 2"
    assert V2_DATASET == build_dataset(DRAFTS, snap), "data/v2/dataset.json is out of date: run build-dataset"


def test_v1_snapshot_is_unchanged_by_the_new_code():
    assert build_snapshot(SOURCE) == V1_CHUNKS
    assert "version" not in V1_CHUNKS and not any(c.get("distractor") for c in V1_CHUNKS["chunks"])


def test_about_100_distractors_balanced_over_languages_and_use_cases():
    xs = [c for c in V2_CHUNKS["chunks"] if c.get("distractor")]
    assert 90 <= len(xs) <= 110
    per_lang = Counter(c["language"] for c in xs)
    assert set(per_lang) == set(LANGUAGES) and len(set(per_lang.values())) == 1
    assert {c["use_case"] for c in xs} == set(USE_CASES)
    assert all(c["key"].startswith("x-") for c in xs)


def test_v2_keeps_every_v1_chunk_unchanged():
    v2 = {c["id"]: c for c in V2_CHUNKS["chunks"]}
    for c in V1_CHUNKS["chunks"]:
        assert v2[c["id"]] == c
    assert len(V2_CHUNKS["chunks"]) == len(V1_CHUNKS["chunks"]) + sum(1 for c in v2.values() if c.get("distractor"))


def test_v2_passes_the_validator():
    assert validate_snapshot(V2_CHUNKS) == []
    assert validate_dataset(V2_DATASET, V2_CHUNKS) == []


def test_questions_and_expected_chunks_unchanged_but_version_and_hash_differ():
    assert V2_DATASET["questions"] == V1_DATASET["questions"]
    assert V2_DATASET["content_hash"] == V1_DATASET["content_hash"]      # questions hash: same questions
    assert V2_DATASET["version"] == V1_DATASET["version"] + "+chunks.2"
    assert V2_DATASET["chunk_snapshot_hash"] == V2_CHUNKS["snapshot_hash"] != V1_CHUNKS["snapshot_hash"]


def test_v1_dataset_does_not_validate_against_v2_snapshot():
    errors = validate_dataset(V1_DATASET, V2_CHUNKS)
    assert any("different chunk snapshot" in e for e in errors)


def test_no_question_expects_a_distractor():
    xs = {c["id"] for c in V2_CHUNKS["chunks"] if c.get("distractor")}
    assert not any(set(q["expected_chunk_ids"]) & xs for q in V2_DATASET["questions"])


def test_validator_refuses_a_question_that_expects_a_distractor():
    import copy
    ds = copy.deepcopy(V2_DATASET)
    x = next(c for c in V2_CHUNKS["chunks"] if c.get("distractor") and c["language"] == "en")
    q = ds["questions"][0]
    q["expected_chunk_ids"], q["chunk_languages"] = [x["id"]], ["en"]
    from retrieval_eval.dataset import questions_hash
    ds["content_hash"] = questions_hash(ds["questions"])
    assert any("expects distractor chunk" in e for e in validate_dataset(ds, V2_CHUNKS))


def test_cli_builds_v2(tmp_path, capsys):
    from retrieval_eval.cli import main
    out = tmp_path / "v2" / "chunks.json"
    assert main(["build-chunks", "--source", str(SOURCE), "--source", str(DISTRACTORS),
                 "--snapshot-version", "2", "--out", str(out)]) == 0
    assert load_json(out) == V2_CHUNKS
    assert "100 distractors" in capsys.readouterr().out
