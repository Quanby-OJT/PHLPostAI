"""Task 2.1: the dataset format has a schema and a sample validates."""
import jsonschema

from retrieval_eval.common import DATA_DIR, load_json, load_schema


def test_schemas_are_valid_json_schema():
    for name in ("dataset.schema.json", "chunks.schema.json"):
        jsonschema.Draft202012Validator.check_schema(load_schema(name))


def test_sample_dataset_validates_against_schema():
    jsonschema.validate(load_json(DATA_DIR / "sample" / "dataset.sample.json"), load_schema("dataset.schema.json"))


def test_fixture_dataset_validates_against_schema(dataset):
    jsonschema.validate(dataset, load_schema("dataset.schema.json"))


def test_schema_rejects_reviewed_without_role(dataset):
    dataset["questions"][0]["review"] = {"status": "reviewed"}
    v = jsonschema.Draft202012Validator(load_schema("dataset.schema.json"))
    assert list(v.iter_errors(dataset))


def test_schema_accepts_reviewed_with_role_and_date(dataset):
    dataset["questions"][0]["review"] = {"status": "reviewed", "reviewer_role": "native ceb speaker", "date": "2026-12-01"}
    jsonschema.validate(dataset, load_schema("dataset.schema.json"))
