"""add-reranker-eval group 4: top-score records, the repo's mapping, distributions, threshold sweep, advisory."""
import math

import pytest

from fakes import OverlapReranker, ReverseReranker
from retrieval_eval import calibration as cal
from retrieval_eval import rerank as rk
from retrieval_eval.common import DATA_DIR, load_json
from retrieval_eval.report import build_report

V2 = load_json(DATA_DIR / "v2" / "dataset.json")
CHUNKS = load_json(DATA_DIR / "v2" / "chunks.json")["chunks"]


# ---------------------------------------------------------------- the repo's mapping, exactly
@pytest.mark.parametrize("raw,expected", [
    (0.0, 0.0), (0.37, 0.37), (1.0, 1.0),                         # inside 0..1 (inclusive): used as is
    (1.0000001, 1 / (1 + math.exp(-1.0000001))), (-0.0000001, 1 / (1 + math.exp(0.0000001))),
    (5.0, 1 / (1 + math.exp(-5.0))), (-5.0, 1 / (1 + math.exp(5.0))), (9.385, 1 / (1 + math.exp(-9.385))),
])
def test_repo_mapping_matches_the_repo_formula(raw, expected):
    assert cal.repo_mapping(raw) == pytest.approx(expected, abs=1e-12)


def test_repo_mapping_quirk_a_logit_of_half_is_not_sigmoided():
    assert cal.repo_mapping(0.5) == 0.5                 # sigmoid(0.5) would be 0.622
    assert cal.repo_mapping(1.5) == pytest.approx(0.8176, abs=1e-4)
    assert cal.repo_mapping(-800.0) == 0.0              # the repo would raise OverflowError here


# ---------------------------------------------------------------- 4.1 stored values for the fake reranker
def mini():
    chunks = [{"id": "a", "text": "alpha tracking number receipt"}, {"id": "b", "text": "beta parcel rates"},
              {"id": "c", "text": "gamma postal id fee"}, {"id": "d", "text": "delta po box rental"}]
    qs = [{"id": "q1", "question": "postal id fee", "expected_chunk_ids": ["c"]},
          {"id": "q2", "question": "parcel rates please", "expected_chunk_ids": ["d"]}]
    first = {"q1": ["a", "b", "c", "d"], "q2": ["a", "b", "c", "d"]}
    return chunks, qs, first


def test_stored_top_scores_for_the_fake_reranker():
    chunks, qs, first = mini()
    run = rk.run_reranker(OverlapReranker(), chunks, qs, first, "x:dense", cache_dir=None, ks=(1, 3))
    top = run["top_scores"]
    # overlap = share of query tokens in the passage: q1 -> c has 3/3 tokens, q2 -> b has 2/3
    assert top["q1"]["top_raw"] == pytest.approx(1.0) and top["q1"]["top_id"] == "c" and top["q1"]["top_correct"] is True
    assert top["q2"]["top_raw"] == pytest.approx(2 / 3) and top["q2"]["top_id"] == "b" and top["q2"]["top_correct"] is False
    assert top["q2"]["mapped"] == pytest.approx(2 / 3)                                  # inside 0..1: as is
    assert set(top["q1"]) == {"top_raw", "top_id", "top_correct", "mapped"}


def test_top_score_of_a_reranker_that_inverts_the_order_is_the_maximum_it_gave():
    chunks, qs, first = mini()
    run = rk.run_reranker(ReverseReranker(), chunks, qs, first, "x:dense", cache_dir=None, ks=(1, 3))
    for q in qs:
        assert run["top_scores"][q["id"]]["top_raw"] == max(run["scores"][q["id"]].values())


# ---------------------------------------------------------------- 4.2 straddle flag
def test_straddle_flag():
    assert cal.straddles([0.2, 0.9, 3.1]) is True              # some inside, some outside
    assert cal.straddles([-2.0, 0.5]) is True
    assert cal.straddles([0.1, 0.5, 1.0]) is False             # all inside
    assert cal.straddles([-3.0, 4.0, 1.5]) is False            # all outside: consistently sigmoided
    assert cal.straddles([]) is False


def fake_run(reranker, tops):
    """A run whose top raw scores and correctness are given: tops = [(raw, correct), ...]."""
    scores, rankings, qs = {}, {}, []
    for i, (raw, ok) in enumerate(tops):
        qid = f"q{i}"
        qs.append({"id": qid, "question": "?", "expected_chunk_ids": ["good"], "language": "en", "review": {"status": "unreviewed"}})
        top_id = "good" if ok else "bad"
        other = "bad" if ok else "good"
        scores[qid] = {top_id: raw, other: raw - 1.0}
        rankings[qid] = [top_id, other]
    return {"reranker": reranker, "status": "evaluated", "scores": scores, "rankings": rankings,
            "top_scores": cal.top_records(scores, rankings, qs),
            "license_review": "card", "config": {}, "metrics": {}, "baseline_metrics": {}}, qs


def test_report_flags_a_reranker_that_straddles_and_not_one_that_does_not():
    chunks = CHUNKS
    straddle, qs = fake_run("straddler", [(0.4, True), (2.0, True), (-1.0, False), (0.8, False)])
    clean, _ = fake_run("clean", [(0.4, True), (0.6, True), (0.2, False), (0.8, False)])
    logits, _ = fake_run("logits", [(4.0, True), (2.0, True), (-1.0, False), (3.0, False)])
    ds = {**V2, "questions": qs}
    from retrieval_eval.report import calibration_section
    text = "\n".join(calibration_section(ds, {"runs": [straddle, clean, logits]}))
    per = {name: text.split(f"#### {name}")[1].split("\n#### ")[0] for name in ("straddler", "clean", "logits")}
    assert "Mapping flag: raw top scores straddle 0 to 1" in per["straddler"] and "2 of 4 top scores lie inside" in per["straddler"]
    assert "Mapping flag" not in per["clean"] and "All raw top scores lie inside 0 to 1" in per["clean"]
    assert "Mapping flag" not in per["logits"] and "All raw top scores lie outside 0 to 1" in per["logits"]


# ---------------------------------------------------------------- 4.3 distributions and sweep against hand-computed values
# tops: (raw, top result correct). Correct: 0.9, 0.8, 0.6, 3.0 -> mapped .9, .8, .6, sigmoid(3)=0.952574
#       Wrong: 0.75, 0.3, -2.0 -> mapped .75, .3, sigmoid(-2)=0.119203
TOPS = [(0.9, True), (0.8, True), (0.6, True), (3.0, True), (0.75, False), (0.3, False), (-2.0, False)]


def records():
    run, qs = fake_run("x", TOPS)
    return cal.top_records(run["scores"], run["rankings"], qs)


def test_distribution_values_hand_computed():
    d = cal.distributions(records())
    assert d["top_raw"]["all"]["n"] == 7 and d["top_raw"]["correct"]["n"] == 4 and d["top_raw"]["wrong"]["n"] == 3
    c = d["top_raw"]["correct"]                              # sorted 0.6, 0.8, 0.9, 3.0
    assert (c["min"], c["max"]) == (0.6, 3.0) and c["median"] == pytest.approx(0.85)
    assert c["mean"] == pytest.approx((0.6 + 0.8 + 0.9 + 3.0) / 4)
    assert c["p25"] == pytest.approx(0.75) and c["p75"] == pytest.approx(1.425)      # numpy linear interpolation
    w = d["mapped"]["wrong"]                                 # sorted 0.119203, 0.3, 0.75
    assert w["min"] == pytest.approx(1 / (1 + math.exp(2.0))) and w["median"] == pytest.approx(0.3)
    assert d["mapped"]["correct"]["max"] == pytest.approx(1 / (1 + math.exp(-3.0)))
    assert cal.describe([])["n"] == 0


def test_threshold_sweep_hand_computed():
    rows = {r["threshold"]: r for r in cal.threshold_sweep(records())}
    # correct mapped: .6 .8 .9 .952574 ; wrong mapped: .119203 .3 .75
    r = rows[0.7]
    assert (r["correct_below"], r["correct_total"]) == (1, 4) and r["correct_below_share"] == pytest.approx(0.25)
    assert (r["wrong_through"], r["wrong_total"]) == (1, 3) and r["wrong_through_share"] == pytest.approx(1 / 3)
    assert (rows[0.5]["correct_below"], rows[0.5]["wrong_through"]) == (0, 1)
    assert (rows[0.9]["correct_below"], rows[0.9]["wrong_through"]) == (2, 0)     # 0.9 itself is not below 0.9
    assert (rows[0.95]["correct_below"], rows[0.95]["wrong_through"]) == (3, 0)
    assert (rows[0.1]["correct_below"], rows[0.1]["wrong_through"]) == (0, 3)
    assert 0.7 in cal.THRESHOLDS


def test_auc_hand_computed():
    # 12 correct/wrong pairs. wins for raw 0.9: beats .75,.3,-2 (3); 0.8: 3; 0.6: beats .3,-2 (2); 3.0: 3 -> 11 of 12
    assert cal.auc(records()) == pytest.approx(11 / 12)
    run, qs = fake_run("t", [(0.5, True), (0.5, False)])
    assert cal.auc(cal.top_records(run["scores"], run["rankings"], qs)) == 0.5          # tie counts half
    assert math.isnan(cal.auc({}))


def test_suggested_range_hand_computed():
    rng = cal.suggest_range(records())
    # at most 20% of the 4 correct below (0 of 4 -> t <= 0.60) and at most 50% of the 3 wrong through (<=1 -> t > 0.30)
    assert rng["low"] == pytest.approx(0.31) and rng["high"] == pytest.approx(0.60)
    run, qs = fake_run("n", [(0.9, False), (0.8, False), (0.2, True), (0.1, True)])
    none = cal.suggest_range(run["top_scores"])
    assert none["low"] is None and "do not separate" in none["reason"]


def test_report_table_shows_the_default_threshold_row_and_counts():
    run, qs = fake_run("hand", TOPS)
    from retrieval_eval.report import calibration_section
    text = "\n".join(calibration_section({**V2, "questions": qs}, {"runs": [run]}))
    row = next(l for l in text.splitlines() if l.startswith("| 0.70 **(default)**"))
    assert "1 of 4 (25.0%)" in row and "1 of 3 (33.3%)" in row
    assert "Suggested threshold range: **0.31 to 0.60**" in text


# ---------------------------------------------------------------- 4.4 advisory wording, and the section in a full report
def test_advisory_wording_is_in_the_report():
    first = {q["id"]: [c["id"] for c in CHUNKS][:20] for q in V2["questions"][:5]}
    ds = {**V2, "questions": V2["questions"][:5]}
    run = rk.run_reranker(OverlapReranker(), CHUNKS, ds["questions"], first, "x:dense", cache_dir=None)
    results = {"dataset": {k: V2[k] for k in ("version", "content_hash", "chunk_snapshot_hash")}, "n_chunks": len(CHUNKS),
               "ks": [5, 10], "rankings": {"x": {"dense": first}}, "candidates": [],
               "rerank": {"first_stage": "x:dense", "window": 20, "n_chunks": len(CHUNKS), "runs": [run]}}
    rep = build_report(ds, results)
    assert "### Score calibration against the repo's Confidence" in rep
    assert "needs that separate change and a new baseline for the repo's evaluation gate" in rep
    assert "Nothing in the PHLPost repository" in rep and "default threshold of 0.7 was changed" in rep
    assert "groundedness" in rep
