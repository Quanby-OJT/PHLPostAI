"""3.1 metrics on a hand-computed fixture, 3.7 fusion."""
import pytest

from retrieval_eval.fusion import rrf
from retrieval_eval.metrics import evaluate, evaluate_grouped, question_metrics

# q1 expects {A}; q2 expects {A,B}; q3 expects {C}
RANKINGS = {
    "q1": ["B", "A", "C", "D", "E", "F", "G", "H", "I", "J"],
    "q2": ["A", "X", "Y", "B", "Z", "W", "V", "U", "T", "S"],
    "q3": ["X", "Y", "Z", "W", "V", "U", "T", "S", "R", "C"],
}
QUESTIONS = [
    {"id": "q1", "expected_chunk_ids": ["A"], "language": "en", "use_case": "rates"},
    {"id": "q2", "expected_chunk_ids": ["A", "B"], "language": "ceb", "use_case": "rates"},
    {"id": "q3", "expected_chunk_ids": ["C"], "language": "ceb", "use_case": "tracking"},
]


def test_hand_computed_k5():
    m = evaluate(RANKINGS, QUESTIONS)[5]
    assert m["n"] == 3
    assert m["hit"] == pytest.approx(2 / 3)
    assert m["mrr"] == pytest.approx((0.5 + 1 + 0) / 3)
    assert m["precision"] == pytest.approx((1 / 5 + 2 / 5 + 0) / 3)
    assert m["recall"] == pytest.approx((1 + 1 + 0) / 3)


def test_hand_computed_k10():
    m = evaluate(RANKINGS, QUESTIONS)[10]
    assert m["hit"] == pytest.approx(1.0)
    assert m["mrr"] == pytest.approx((0.5 + 1 + 0.1) / 3)
    assert m["precision"] == pytest.approx((1 / 10 + 2 / 10 + 1 / 10) / 3)
    assert m["recall"] == pytest.approx(1.0)


def test_partial_recall():
    assert question_metrics(["A", "X"], {"A", "B"}, 5)["recall"] == 0.5


def test_duplicate_ids_in_ranking_not_double_counted():
    assert question_metrics(["A", "A", "A"], {"A"}, 5)["precision"] == pytest.approx(1 / 5)


def test_question_without_expected_raises():
    with pytest.raises(ValueError):
        question_metrics(["A"], set(), 5)


def test_grouped_has_counts_and_separate_lines():
    g = evaluate_grouped(RANKINGS, QUESTIONS, lambda q: q["language"])
    assert g[("ceb",)][5]["n"] == 2 if isinstance(next(iter(g)), tuple) else g["ceb"][5]["n"] == 2


def test_grouped_multi_key():
    g = evaluate_grouped(RANKINGS, QUESTIONS, lambda q: [q["language"], q["use_case"]])
    assert g["ceb"][5]["n"] == 2 and g["rates"][5]["n"] == 2 and g["tracking"][5]["n"] == 1


def test_rrf_basic_scores():
    # A: rank1 in list1 only; B: rank2 in both
    out = rrf([["A", "B"], ["C", "B"]], weights=(0.5, 0.5), rrf_k=60)
    assert out[0] == "B"          # 0.5/62 + 0.5/62 beats 0.5/61
    assert set(out) == {"A", "B", "C"}


def test_fusion_changes_the_order():
    dense, keyword = ["A", "B", "C"], ["C", "B", "D"]
    fused = rrf([dense, keyword])
    assert fused != dense and fused != keyword
    # A = .5/61, B = .5/62 + .5/62, C = .5/63 + .5/61, D = .5/63
    assert fused == ["C", "B", "A", "D"]


def test_rrf_weights_matter():
    dense, keyword = ["A", "B"], ["B", "A"]
    assert rrf([dense, keyword], weights=(0.9, 0.1))[0] == "A"
    assert rrf([dense, keyword], weights=(0.1, 0.9))[0] == "B"


def test_rrf_default_weights_are_even_and_tie_is_deterministic():
    assert rrf([["A", "B"], ["B", "A"]]) == ["A", "B"]
    assert rrf([["A", "B"], ["B", "A"]]) == rrf([["A", "B"], ["B", "A"]])


def test_rrf_weight_count_must_match():
    with pytest.raises(ValueError):
        rrf([["A"]], weights=(0.5, 0.5))


# ---- add-reranker-eval task 1.2: Hit@1 and nDCG@k, hand-computed on the same fixture
from math import log2

from retrieval_eval.metrics import hit_at_1, ndcg_at_k


def test_hit_at_1_hand_computed():
    # q1 top is B (miss), q2 top is A (hit), q3 top is X (miss)
    for k in (5, 10):
        assert evaluate(RANKINGS, QUESTIONS)[k]["hit1"] == pytest.approx(1 / 3)
    assert hit_at_1([], {"A"}) == 0.0


def test_ndcg_hand_computed_k5():
    q1 = (1 / log2(3)) / 1                          # A at rank 2, ideal: one chunk at rank 1
    q2 = (1 + 1 / log2(5)) / (1 + 1 / log2(3))      # A rank 1, B rank 4; ideal ranks 1 and 2
    q3 = 0.0                                        # C at rank 10, outside k=5
    assert q1 == pytest.approx(0.630930, abs=1e-6) and q2 == pytest.approx(0.877215, abs=1e-6)
    assert evaluate(RANKINGS, QUESTIONS)[5]["ndcg"] == pytest.approx((q1 + q2 + q3) / 3)


def test_ndcg_hand_computed_k10():
    q3 = 1 / log2(11)                               # C at rank 10
    assert q3 == pytest.approx(0.289065, abs=1e-6)
    expected = (1 / log2(3) + (1 + 1 / log2(5)) / (1 + 1 / log2(3)) + q3) / 3
    assert evaluate(RANKINGS, QUESTIONS)[10]["ndcg"] == pytest.approx(expected)


def test_ndcg_bounds_and_edge_cases():
    assert ndcg_at_k(["A", "B"], {"A", "B"}, 10) == pytest.approx(1.0)
    assert ndcg_at_k(["B", "A"], {"A", "B"}, 10) == pytest.approx(1.0)      # both relevant: order among them is free
    assert ndcg_at_k(["X", "Y"], {"A"}, 10) == 0.0
    assert ndcg_at_k(["A", "A", "B"], {"A", "B"}, 10) == pytest.approx((1 + 1 / log2(4)) / (1 + 1 / log2(3)))
    # more expected chunks than k: the ideal only counts k of them
    assert ndcg_at_k(["A"], {"A", "B", "C"}, 1) == pytest.approx(1.0)


def test_reranking_moves_hit1_and_ndcg_but_not_hit_at_k():
    before, after = ["X", "Y", "A"], ["A", "X", "Y"]
    b, a = question_metrics(before, {"A"}, 5), question_metrics(after, {"A"}, 5)
    assert b["hit"] == a["hit"] == 1.0
    assert (b["hit1"], a["hit1"]) == (0.0, 1.0)
    assert a["ndcg"] == 1.0 > b["ndcg"] == pytest.approx(0.5)
