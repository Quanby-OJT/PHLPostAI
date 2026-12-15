"""Tasks 4.1 to 4.3: report content, run record, licence notes, reproducibility."""
import copy
import json
import re

import numpy as np
import pytest

from fakes import BagOfWords, Broken
from retrieval_eval import adapters
from retrieval_eval.common import DATA_DIR, load_json
from retrieval_eval.report import build_report, compare_runs, ranking_with_ties
from retrieval_eval.run import run_all

DATASET = load_json(DATA_DIR / "dataset.json")
CHUNKS = load_json(DATA_DIR / "chunks.json")["chunks"]
ILO = {q["question"] for q in DATASET["questions"] if q["language"] == "ilo"}


class WeakOnIlo(BagOfWords):
    """Good on every language except Ilocano, where its query vectors are random."""
    name = "fake-weak-ilo"
    def embed_queries(self, texts):
        v = super().embed_queries(texts)
        rng = np.random.default_rng(1)
        for i, t in enumerate(texts):
            if t in ILO:
                r = rng.normal(size=v.shape[1]).astype(np.float32)
                v[i] = r / np.linalg.norm(r)
        return v


class Hosted(BagOfWords):
    name = "fake-hosted"
    local = False
    license = "Proprietary API"


class NonCommercial(BagOfWords):
    name = "fake-noncommercial"
    license = "CC-BY-NC-4.0"
    non_commercial = True


@pytest.fixture(scope="module")
def results():
    reg = {"bow": BagOfWords, "weak": WeakOnIlo, "hosted": Hosted, "nc": NonCommercial, "broken": Broken}
    saved = dict(adapters.ALL_CANDIDATES)
    adapters.ALL_CANDIDATES.clear()
    adapters.ALL_CANDIDATES.update({k: (lambda c=c: c()) for k, c in reg.items()})
    try:
        meta = {k: DATASET[k] for k in ("version", "content_hash", "chunk_snapshot_hash")}
        res = run_all(CHUNKS, DATASET["questions"], list(reg), use_postgres=True, dataset_meta=meta)
    finally:
        adapters.ALL_CANDIDATES.clear(); adapters.ALL_CANDIDATES.update(saved)
    return json.loads(json.dumps(res))       # same shape as a results file read back from disk


@pytest.fixture(scope="module")
def report(results):
    return build_report(DATASET, results)


def section(report, heading):
    m = re.search(rf"^### {re.escape(heading)}.*?(?=^###? |\Z)", report, re.S | re.M)
    assert m, f"no section {heading}"
    return m.group(0)


def hit10(sec, method_prefix):
    row = next(l for l in sec.splitlines() if l.startswith(f"| {method_prefix}"))
    return float(row.split("|")[2 + 1 + 4 + 1].strip())     # Method, n, 4 cols at k=5, then Hit@10


def test_report_is_labelled_provisional_with_counts(report):
    assert "PROVISIONAL" in report and "| ilo | 0 | 32 |" in report


def test_ilo_has_its_own_section_and_the_weakness_shows(report):
    assert "### ilo: 32 questions (provisional)" in report
    assert hit10(section(report, "en:"), "fake-weak-ilo embedder alone") > hit10(section(report, "ilo:"), "fake-weak-ilo embedder alone") + 0.2
    # the weak candidate's overall score would hide it: ilo is a quarter of the questions
    overall = section(report, "all questions")
    assert hit10(overall, "fake-weak-ilo embedder alone") > hit10(section(report, "ilo:"), "fake-weak-ilo embedder alone")


def test_every_score_row_has_an_item_count(report):
    rows = [l for l in report.splitlines() if re.match(r"\| .*\| \d+ \| [0-9n/a.]+ \|", l)]
    tables = [l for l in report.splitlines() if l.startswith("| ") and "Hit@5" not in l and "---" not in l
              and re.search(r"\| (\d+) \| \d\.\d{3} \|", l)]
    assert tables and all(re.search(r"\| (\d+) \| \d\.\d{3} \|", l) for l in tables)
    assert rows


def test_all_four_splits_and_language_pairs_present(report):
    for h in ("## Overall", "## Per language", "## Per use case", "## Per question→chunk language pair"):
        assert h in report
    assert "### ceb→en" in report and "### ceb→ceb" in report and "### ilo→en" in report


def test_not_evaluated_candidate_listed_with_error_and_never_scored(report, results):
    assert "**NOT EVALUATED**: RuntimeError: weights could not be downloaded" in report
    assert "fake-broken embedder alone" not in report


def test_licence_and_hosting_notes(report):
    assert "NON-COMMERCIAL licence: not usable for a paid contract without PHLPost's acceptance" in report
    assert "sends text to a hosted service; only synthetic or approved text was sent" in report
    assert "| fake-hosted" in report and "Proprietary API" in report and "CC-BY-NC-4.0" in report


def test_run_record_fields(report, results):
    for needle in (results["date"], DATASET["content_hash"][:12], DATASET["version"], "k = 5, 10", "Python"):
        assert needle in report
    cfg = next(c for c in results["candidates"] if c["candidate"] == "fake-bow")
    assert "config" in cfg and cfg["vector_size"] == 64


def test_tie_marked_for_identical_candidates():
    qs = DATASET["questions"][:40]
    rk = {q["id"]: [q["expected_chunk_ids"][0]] for q in qs}
    info = ranking_with_ties({"a": rk, "b": dict(rk)}, qs)
    assert info["tied_with_top"] == ["b"]


def test_clear_winner_is_not_a_tie():
    qs = DATASET["questions"][:60]
    good = {q["id"]: [q["expected_chunk_ids"][0]] for q in qs}
    bad = {q["id"]: ["x" * 64] for q in qs}
    assert ranking_with_ties({"good": good, "bad": bad}, qs)["tied_with_top"] == []


def test_ranking_section_present(report):
    assert "## Ranking by MRR@10" in report and "- **ilo** (n=32) provisional" in report


def test_keyword_comparison_section_when_postgres_ran(report, results):
    if results["keyword_errors"]:
        pytest.skip("no PostgreSQL available")
    assert "## Keyword methods against the repo's `english` config" in report
    assert re.search(r"\| ilo \| 32 \|", report)


def test_stale_dataset_warning(results):
    other = copy.deepcopy(DATASET); other["content_hash"] = "0" * 64
    assert "WARNING" in build_report(other, results)


def test_repeat_run_reproduces_within_tolerance(results):
    ok, worst, problems = compare_runs(results, copy.deepcopy(results))
    assert ok and worst == 0 and problems == []


def test_changed_metrics_fail_the_comparison(results):
    other = copy.deepcopy(results)
    c = next(c for c in other["candidates"] if c["status"] == "evaluated")
    c["metrics"]["dense"]["10"]["mrr"] += 0.05
    ok, worst, problems = compare_runs(results, other)
    assert not ok and worst == pytest.approx(0.05) and problems


def test_different_dataset_fails_the_comparison(results):
    other = copy.deepcopy(results); other["dataset"]["content_hash"] = "1" * 64
    assert not compare_runs(results, other)[0]


# ---- add-reranker-eval task 1.3: window-versus-corpus warning
from retrieval_eval.report import window_warning


def test_window_warning_threshold():
    assert window_warning(20, 28) and "71%" in window_warning(20, 28)
    assert window_warning(15, 28)                # 15 > 14
    assert window_warning(14, 28) is None        # exactly half: no warning
    assert window_warning(20, 128) is None
    assert window_warning(None, 28) is None


def test_report_warns_when_window_covers_more_than_half(results):
    res = dict(results, rerank_window=20)        # results come from the 28-chunk corpus
    rep = build_report(DATASET, res)
    assert "rerank window of 20 covers 71% of the 28-chunk corpus" in rep
    assert "understated" in rep


def test_report_has_no_window_warning_without_a_window_or_on_a_large_corpus(results, report):
    assert "rerank window" not in report
    assert "rerank window" not in build_report(DATASET, dict(results, rerank_window=20, n_chunks=128))


def test_different_chunk_snapshot_fails_the_comparison(results):
    other = copy.deepcopy(results); other["dataset"]["chunk_snapshot_hash"] = "2" * 64
    ok, _, problems = compare_runs(results, other)
    assert not ok and any("chunk snapshots" in p for p in problems)
