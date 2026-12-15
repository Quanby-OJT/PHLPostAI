"""add-reranker-eval group 5: per-slice sections, latency and hardware, run record, repeat-run check."""
import copy
import json

import numpy as np
import pytest

from fakes import BagOfWords, OverlapReranker
from retrieval_eval import rerank as rk
from retrieval_eval.bm25 import tokenize
from retrieval_eval.common import DATA_DIR, load_json
from retrieval_eval.report import build_report, compare_runs
from retrieval_eval.run import run_all

CHUNKS = load_json(DATA_DIR / "v2" / "chunks.json")["chunks"]
DATASET = load_json(DATA_DIR / "v2" / "dataset.json")
QS = DATASET["questions"]
META = {k: DATASET[k] for k in ("version", "content_hash", "chunk_snapshot_hash")}
ILO = {q["question"] for q in QS if q["language"] == "ilo"}
FIRST = "fake-bow:dense"


BY_ID = {c["id"]: c for c in CHUNKS}
EXPECTED_TEXT = {q["question"]: {BY_ID[i]["text"] for i in q["expected_chunk_ids"]} for q in QS}


class Oracle(OverlapReranker):
    """Scores an expected chunk 1 and anything else 0: lifts every question to the top."""
    name = "fake-oracle"
    def score_pairs(self, pairs):
        return np.array([1.0 if p in EXPECTED_TEXT[q] else 0.0 for q, p in pairs])
    def config(self): return {"model": self.name, "revision": "none", "precision": "float32"}


class HurtsIlo(Oracle):
    """An oracle everywhere except Ilocano, where it puts the expected chunk last."""
    name = "fake-hurts-ilo"
    def score_pairs(self, pairs):
        s = super().score_pairs(pairs)
        return 1.0 - s if pairs and pairs[0][0] in ILO else s


class Constant(OverlapReranker):
    """Gives every candidate the same score, so the first-stage order is kept."""
    name = "fake-constant"
    def score_pairs(self, pairs): return np.zeros(len(pairs))
    def config(self): return {"model": "fake-constant", "revision": "none", "precision": "bfloat16"}


@pytest.fixture(scope="module")
def results():
    from retrieval_eval import adapters
    saved = dict(adapters.ALL_CANDIDATES)
    adapters.ALL_CANDIDATES["fake-bow"] = BagOfWords
    try:
        res = run_all(CHUNKS, QS, ["fake-bow"], use_postgres=False, dataset_meta=META)
    finally:
        adapters.ALL_CANDIDATES.clear(); adapters.ALL_CANDIDATES.update(saved)
    return json.loads(json.dumps(res))


@pytest.fixture(scope="module")
def block(results):
    return json.loads(json.dumps(rk.rerank_all(results, CHUNKS, QS, [OverlapReranker(), HurtsIlo(), Constant()],
                                               FIRST, 20, cache_dir=None)))


@pytest.fixture(scope="module")
def staged():
    """A hand-made first stage with the expected chunk always in second place, so MRR is 0.5 for every language."""
    rankings = {}
    for q in QS:
        exp = q["expected_chunk_ids"][0]
        rest = [c["id"] for c in CHUNKS if c["id"] != exp]
        rankings[q["id"]] = [rest[0], exp] + rest[1:30]
    return {"dataset": META, "n_chunks": len(CHUNKS), "ks": [5, 10], "candidates": [],
            "rankings": {"stage": {"dense": rankings}}}


@pytest.fixture(scope="module")
def staged_block(staged):
    return json.loads(json.dumps(rk.rerank_all(staged, CHUNKS, QS, [Oracle(), HurtsIlo(), Constant()],
                                               "stage:dense", 20, cache_dir=None)))


def report_for(results, block):
    return build_report(DATASET, {**results, "rerank": block})


# ---------------------------------------------------------------- 5.1
def test_all_three_slice_kinds_are_present(results, block):
    rep = report_for(results, block)
    for h in ("#### Per language", "#### Per use case", "#### Per question→chunk language pair", "##### ilo: 32 questions (provisional)",
              "##### ceb→en", "##### ilo→ilo", "##### tracking:"):
        assert h in rep, h


def slice_rows(rep, heading):
    sec = rep.split(f"##### {heading}")[1].split("\n##### ")[0].split("\n#### ")[0]
    return {l.split("|")[1].strip(): [c.strip() for c in l.split("|")[2:-1]] for l in sec.splitlines()
            if l.startswith("| ") and "---" not in l and not l.startswith("| Method")}


def test_an_ilo_regression_shows_on_its_own_line(staged, staged_block):
    rep = report_for(staged, staged_block)
    ilo = slice_rows(rep, "ilo:")
    assert ilo["fake-hurts-ilo"][-1] == "**worse**"
    assert float(ilo["fake-hurts-ilo"][4]) < 0                       # ΔMRR@10 is negative on ilo
    en = slice_rows(rep, "en:")
    assert en["fake-hurts-ilo"][-1] == "better" and float(en["fake-hurts-ilo"][4]) > 0       # English improves
    assert slice_rows(rep, "ilo:")["fake-oracle"][-1] == "better"
    worse = rep.split("#### Where a reranker is clearly worse than no reranking")[1].split("#### Ranking by MRR@10 with")[0]
    lines = [l for l in worse.splitlines() if l.startswith("- ")]
    assert any(l.startswith("- **ilo** (per language, n=32): fake-hurts-ilo lowers MRR@10 from 0.500 to") for l in lines)
    assert not any("fake-oracle" in l or "fake-constant" in l for l in lines)
    assert not any(l.startswith("- **en** (per language") for l in lines)


def test_unchanged_order_is_a_tie_with_zero_difference(staged, staged_block):
    c = slice_rows(report_for(staged, staged_block), "ilo:")["fake-constant"]
    assert c[-1] == "tie" and float(c[4]) == 0.0


def test_ranking_with_baseline_and_ties(staged, staged_block):
    rep = report_for(staged, staged_block)
    sec = rep.split("#### Ranking by MRR@10 with the baseline, with ties")[1].split("\n### ")[0]
    assert "- **all** (n=128) provisional:" in sec and "- **ilo** (n=32) provisional:" in sec
    ilo = next(l for l in sec.splitlines() if l.startswith("- **ilo**"))
    assert ilo.index("fake-oracle") < ilo.index("no rerank") < ilo.index("fake-hurts-ilo")
    assert "Not distinguishable from the top (fake-oracle): no rerank" not in ilo      # the oracle clearly wins on ilo
    assert "no rerank 0.500" in ilo and "fake-constant 0.500" in ilo


def test_no_regression_text_when_nothing_is_worse(results):
    b = rk.rerank_all(results, CHUNKS, QS, [Constant()], FIRST, 20, cache_dir=None)
    assert "None: no slice shows a reranker clearly below the baseline." in report_for(results, b)


# ---------------------------------------------------------------- 5.2
def timed(block, seconds, peak, hw=None):
    b = copy.deepcopy(block)
    for r in b["runs"]:
        r["seconds_per_query"] = {q["id"]: seconds[r["reranker"]] for q in QS}
        r["timing"] = {"hardware": hw, "gpu_peak_gib": peak.get(r["reranker"]), "from_cache": False}
    b["hardware"] = {"gpu": "NVIDIA TEST GPU", "gpu_memory_gib": 6.0, "torch": "2.14.1", "cuda": "13.0", "cpu": "x86_64"}
    return b


def test_slow_flag_hardware_memory_and_precision(results, block):
    b = timed(block, {"fake-overlap": 0.2, "fake-hurts-ilo": 6.5, "fake-constant": 5.0}, {"fake-overlap": 2.5, "fake-hurts-ilo": 9.0})
    rep = report_for(results, b)
    sec = rep.split("### Latency and hardware")[1].split("\n### ")[0]
    assert "NVIDIA TEST GPU (6.0 GiB)" in sec and "NOT comparable with the earlier CPU embedding" in sec
    row = lambda name: next(l for l in sec.splitlines() if l.startswith(f"| {name}"))
    assert "SLOW for interactive chat" in row("fake-hurts-ilo") and "9.0 GiB" in row("fake-hurts-ilo")
    assert "SLOW" not in row("fake-overlap") and "2.5 GiB" in row("fake-overlap")
    assert "SLOW" not in row("fake-constant")                              # exactly 5 s is not over the limit
    assert "| bfloat16 |" in row("fake-constant") and "| float32 |" in row("fake-overlap")
    assert "| 128 | 0.200 | 0.200 |" in row("fake-overlap")                 # queries timed, median, p95


def test_median_and_p95_are_computed_from_the_per_query_times(results, block):
    b = copy.deepcopy(block)
    for r in b["runs"]:
        r["seconds_per_query"] = {q["id"]: (i + 1) / 10 for i, q in enumerate(QS)}          # 0.1 .. 12.8
    sec = report_for(results, b).split("### Latency and hardware")[1]
    row = next(l for l in sec.splitlines() if l.startswith("| fake-overlap"))
    assert f"| {np.median([(i + 1) / 10 for i in range(128)]):.3f} | {np.percentile([(i + 1) / 10 for i in range(128)], 95):.3f} |" in row
    assert "SLOW" in row                                                   # median 6.45 s


def test_real_stage_records_timings_hardware_and_peak(results):
    b = rk.rerank_all(results, CHUNKS, QS, [OverlapReranker()], FIRST, 20, cache_dir=None)
    run = b["runs"][0]
    assert len(run["seconds_per_query"]) == 128 and all(v >= 0 for v in run["seconds_per_query"].values())
    assert set(b["hardware"]) >= {"gpu", "gpu_memory_gib", "torch", "cuda", "cpu", "platform"}
    assert run["timing"]["from_cache"] is False


def test_timings_survive_a_cache_hit_and_are_labelled(results, tmp_path):
    rk.rerank_all(results, CHUNKS, QS, [OverlapReranker()], FIRST, 20, cache_dir=tmp_path)
    b = rk.rerank_all(results, CHUNKS, QS, [OverlapReranker()], FIRST, 20, cache_dir=tmp_path)
    run = b["runs"][0]
    assert run["cache_hit"] and run["timing"]["from_cache"] and len(run["seconds_per_query"]) == 128
    assert "timings read from the score cache" in build_report(DATASET, {**results, "rerank": b})


# ---------------------------------------------------------------- 5.3
def test_run_record_has_every_field(results):
    class WithPrompt(OverlapReranker):
        name = "fake-prompted"
        input_limit = 512
        def config(self):
            return {"model": "org/fake-prompted", "revision": "abc123def456789", "precision": "float32",
                    "prompt_template": "Q: {query}\nD: {document}", "scores": "raw"}
    b = rk.rerank_all(results, CHUNKS, QS, [WithPrompt()], FIRST, 20, cache_dir=None)
    rep = build_report(DATASET, {**results, "rerank": b})
    sec = rep.split("### Run record")[1].split("\n### ")[0]
    for needle in (b["date"], FIRST, "window 20", DATASET["version"], DATASET["content_hash"][:12],
                   DATASET["chunk_snapshot_hash"][:12], "Libraries:", "numpy", "`org/fake-prompted`", "`abc123def456`",
                   "float32", "512", "Q: {query}\\nD: {document}", "Python"):
        assert needle in sec, needle


def test_repeat_run_reproduces_metrics_within_tolerance(results, tmp_path):
    a = {**results, "rerank": rk.rerank_all(results, CHUNKS, QS, [OverlapReranker(), HurtsIlo()], FIRST, 20, cache_dir=tmp_path / "a")}
    b = {**results, "rerank": rk.rerank_all(results, CHUNKS, QS, [OverlapReranker(), HurtsIlo()], FIRST, 20, cache_dir=tmp_path / "b")}
    ok, worst, problems = compare_runs(json.loads(json.dumps(a)), json.loads(json.dumps(b)))
    assert ok and worst == 0.0 and problems == []


def test_repeat_run_that_differs_is_not_reproduced(results):
    a = {**results, "rerank": rk.rerank_all(results, CHUNKS, QS, [OverlapReranker()], FIRST, 20, cache_dir=None)}
    b = json.loads(json.dumps(a))
    b["rerank"]["runs"][0]["metrics"]["10"]["hit1"] += 0.05
    a = json.loads(json.dumps(a))
    ok, worst, problems = compare_runs(a, b)
    assert not ok and worst == pytest.approx(0.05) and any("hit1" in p for p in problems)


def test_repeat_run_with_a_missing_reranker_is_not_reproduced(results):
    a = {**results, "rerank": rk.rerank_all(results, CHUNKS, QS, [OverlapReranker(), HurtsIlo()], FIRST, 20, cache_dir=None)}
    b = {**results, "rerank": rk.rerank_all(results, CHUNKS, QS, [OverlapReranker()], FIRST, 20, cache_dir=None)}
    ok, _, problems = compare_runs(json.loads(json.dumps(a)), json.loads(json.dumps(b)))
    assert not ok and any("present in only one run" in p for p in problems)


def test_several_first_stages_in_one_results_file(results):
    res = json.loads(json.dumps(results))
    res["rankings"]["fake-bow2"] = res["rankings"]["fake-bow"]
    for stage in ("fake-bow:dense", "fake-bow2:dense"):
        rk.add_block(res, rk.rerank_all(res, CHUNKS, QS, [OverlapReranker()], stage, 20, cache_dir=None))
    rk.add_block(res, rk.rerank_all(res, CHUNKS, QS, [OverlapReranker()], "fake-bow:dense", 20, cache_dir=None))   # replaces
    assert len(res["rerank"]) == 2
    rep = build_report(DATASET, res)
    assert "## Reranking against the first stage (`fake-bow:dense`, window 20)" in rep
    assert "## Reranking against the first stage (`fake-bow2:dense`, window 20)" in rep
