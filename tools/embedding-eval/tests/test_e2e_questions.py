import copy
import hashlib
import subprocess
import sys
from collections import Counter
from pathlib import Path

import pytest
import yaml

from retrieval_eval.common import DATA_DIR, LANGUAGES, canonical_hash, load_json
from retrieval_eval.e2e_dataset import build_e2e, validate_e2e
from retrieval_eval.e2e_routing import fallback_category, postal_id_intent, route_question

SRC = DATA_DIR / "source" / "e2e_questions.yaml"
SNAP = load_json(DATA_DIR / "v2" / "chunks.json")
BASE = load_json(DATA_DIR / "v2" / "dataset.json")
BUILT = load_json(DATA_DIR / "e2e" / "questions.json")


@pytest.fixture(scope="module")
def qset():
    return build_e2e(SRC, BASE, SNAP)


# ---- 2.1 existing questions ----

def test_existing_retrieval_routed_count_per_language(qset):
    kept = Counter(q["language"] for q in qset["questions"] if q["origin"] == "existing")
    # 64 postal-id/service-info questions minus the 8 on the scam article (classifier gives scam priority)
    assert kept == {lang: 14 for lang in LANGUAGES}
    reasons = Counter(e["reason"].split(" (")[0].split(":")[0] for e in qset["excluded_existing"])
    assert reasons["use case tracking routes to a tool"] == 32
    assert reasons["use case rates routes to a tool"] == 32
    assert reasons["scam topic"] == 8


# ---- routing port ----

@pytest.mark.parametrize("text,use_case,route", [
    ("Where is my Postal ID application?", "postal-id", "postal-id-status"),
    ("Kumusta na ang aplikasyon ko sa Postal ID?", "postal-id", "postal-id-status"),
    ("Ania ti status ti aplikasion iti Postal ID-ko?", "postal-id", "postal-id-status"),
    ("How much is the Postal ID fee?", "postal-id", "retrieval"),
    ("Is this redelivery link a scam?", "service-info", "scam"),
])
def test_classifier_path_routes(text, use_case, route):
    assert route_question(text, use_case)["classifier_route"] == route


@pytest.mark.parametrize("text,category", [
    ("How do I track my item?", "tracking"),
    ("Where is my letter?", "tracking"),            # TRACKING_KEYWORDS "where is my"
    ("What is the price to mail a letter?", "rates"),
    ("Can I send cash by post?", "service-info"),
    ("How much is the Postal ID fee?", "postal-id"),  # postal-id comes before rates
    ("Saan ang pinakamalapit na sangay?", "other"),
])
def test_keyword_fallback(text, category):
    assert fallback_category(text) == category


def test_eligibility_intent_is_still_retrieval():
    assert postal_id_intent("Am I eligible for a Postal ID?") == "eligibility"
    assert route_question("Am I eligible for a Postal ID?", "postal-id")["retrieval_ok"]


# ---- 2.2 new questions and the validator ----

def test_validator_accepts_the_built_set(qset):
    assert validate_e2e(qset, SNAP) == []


def test_validator_refuses_a_question_that_expects_a_distractor(qset):
    bad = copy.deepcopy(qset)
    x = next(c for c in SNAP["chunks"] if c.get("distractor") and c["language"] == "en")
    bad["questions"][0]["expected_chunk_ids"] = [x["id"]]
    bad["questions"][0]["chunk_languages"] = ["en"]
    bad["content_hash"] = canonical_hash(bad["questions"])
    assert any("may not expect a distractor answer" in e for e in validate_e2e(bad, SNAP))


def test_validator_refuses_a_reference_drafted_from_a_distractor(qset):
    bad = copy.deepcopy(qset)
    bad["questions"][0]["source_article"] = "x-pid-status"
    bad["content_hash"] = canonical_hash(bad["questions"])
    assert any("drafted from distractor" in e for e in validate_e2e(bad, SNAP))


def test_build_refuses_a_distractor_source_chunk(tmp_path):
    src = yaml.safe_load(SRC.read_text(encoding="utf-8"))
    src["new"][0]["chunk"] = "x-pid-status"
    p = tmp_path / "s.yaml"
    p.write_text(yaml.safe_dump(src, allow_unicode=True), encoding="utf-8")
    with pytest.raises(ValueError, match="distractor"):
        build_e2e(p, BASE, SNAP)


def test_new_questions_shape(qset):
    new = [q for q in qset["questions"] if q["origin"] == "new"]
    assert Counter(q["language"] for q in new) == {lang: 34 for lang in LANGUAGES}
    for lang in LANGUAGES:
        sub = [q for q in new if q["language"] == lang]
        assert sum(1 for q in sub if q["near_distractor"]) / len(sub) >= 1 / 3 - 0.01
    assert all(q["review"]["status"] == "unreviewed" and q["reference_answer"] for q in qset["questions"])
    assert all(q["use_case"] in ("postal-id", "service-info") for q in qset["questions"])


def test_near_distractor_must_be_a_distractor(qset):
    bad = copy.deepcopy(qset)
    q = next(q for q in bad["questions"] if q["near_distractor"])
    q["near_distractor"] = "pid-fee"
    bad["content_hash"] = canonical_hash(bad["questions"])
    assert any("is not a distractor article" in e for e in validate_e2e(bad, SNAP))


# ---- 2.3 routing check rejects tool-routed questions ----

def test_tool_routed_new_question_is_rejected(tmp_path):
    src = yaml.safe_load(SRC.read_text(encoding="utf-8"))
    src["new"][0]["questions"]["en"] = "What is the status of my Postal ID application?"
    src["new"][1]["questions"]["en"] = "Where is my Postal ID card? Track it please."
    src["new"][19]["questions"]["en"] = "What is the postage rate for a PO box letter?"
    p = tmp_path / "s.yaml"
    p.write_text(yaml.safe_dump(src, allow_unicode=True), encoding="utf-8")
    q = build_e2e(p, BASE, SNAP)
    rejected = {r["id"]: r["reason"] for r in q["rejected_new"]}
    assert set(rejected) == {"en-e2e-n01", "en-e2e-n02", "en-e2e-n20"}
    assert "postal-id-status" in rejected["en-e2e-n01"] and "tracking" in rejected["en-e2e-n02"]
    assert "rates" in rejected["en-e2e-n20"]
    assert not any(x["id"] in rejected for x in q["questions"])
    # two spares fill two gaps; the third gap leaves en short and the validator says so
    assert Counter(x["language"] for x in q["questions"])["en"] == 47
    assert "size: en has 47 questions, needs 48" in validate_e2e(q, SNAP)


def test_validator_refuses_a_tool_routed_question(qset):
    bad = copy.deepcopy(qset)
    bad["questions"][0]["question"] = "Is this text with a link a scam?"
    bad["content_hash"] = canonical_hash(bad["questions"])
    assert any("not routed to retrieval" in e for e in validate_e2e(bad, SNAP))


# ---- 2.4 final file and hash ----

def test_two_builds_give_the_same_hash(qset):
    again = build_e2e(SRC, BASE, SNAP)
    assert again["content_hash"] == qset["content_hash"]
    assert canonical_hash(again) == canonical_hash(qset)


def test_committed_file_matches_a_fresh_build(qset):
    assert BUILT == qset, "data/e2e/questions.json is stale: run `python -m retrieval_eval build-e2e`"
    assert len(BUILT["questions"]) == 192


def test_cli_build_is_byte_identical(tmp_path):
    outs = []
    for i in range(2):
        out = tmp_path / f"q{i}.json"
        subprocess.run([sys.executable, "-m", "retrieval_eval", "build-e2e", "--out", str(out)], check=True,
                       capture_output=True)
        outs.append(hashlib.sha256(out.read_bytes()).hexdigest())
    assert outs[0] == outs[1]
    assert outs[0] == hashlib.sha256((DATA_DIR / "e2e" / "questions.json").read_bytes()).hexdigest()


def test_routing_port_matches_the_clone():
    import os
    import re as _re
    from retrieval_eval import e2e_routing as er
    clone = os.environ.get("PHLPOST_CLONE")
    if not clone:
        pytest.skip("set PHLPOST_CLONE to compare the ported routing patterns with the PHLPost clone")
    ts = (Path(clone) / "apps/backend/src/modules/v1/customer/postal-id-guidance.ts").read_text(encoding="utf-8")
    for name in ("STATUS_WORDS", "OWN_APPLICATION", "ELIGIBILITY"):
        m = _re.search(rf"const {name} =\s*/(.+?)/i\n", ts, _re.S)
        assert m and m.group(1) == getattr(er, name).pattern, name
    env = (Path(clone) / "apps/backend/src/config/env.config.ts").read_text(encoding="utf-8")
    assert '.default("' + ",".join(er.TRACKING_KEYWORDS) + '")' in env


def test_postal_id_hint_matches_the_clone():
    import os
    from retrieval_eval.e2e_run import POSTAL_ID_HINT
    clone = os.environ.get("PHLPOST_CLONE")
    if not clone:
        pytest.skip("set PHLPOST_CLONE to compare the hint with the PHLPost clone")
    src = (Path(clone) / "apps/rag/app/reply_language.py").read_text(encoding="utf-8")
    assert f'RETRIEVAL_HINTS = {{"postal-id": "{POSTAL_ID_HINT}"}}' in src
