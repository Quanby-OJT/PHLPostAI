"""add-reranker-eval group 2: Reranker interface, rerank stage with cache, baseline in the report."""
import json

import numpy as np
import pytest

from fakes import BagOfWords, BrokenReranker, OverlapReranker, ReverseReranker
from retrieval_eval import rerank as rk
from retrieval_eval.cli import main
from retrieval_eval.common import DATA_DIR, load_json, write_json
from retrieval_eval.metrics import evaluate
from retrieval_eval.report import build_report
from retrieval_eval.run import run_all

V2_CHUNKS = load_json(DATA_DIR / "v2" / "chunks.json")["chunks"]
V2_DATASET = load_json(DATA_DIR / "v2" / "dataset.json")
QS = V2_DATASET["questions"]
META = {k: V2_DATASET[k] for k in ("version", "content_hash", "chunk_snapshot_hash")}
FIRST = "fake-bow:dense"


@pytest.fixture(scope="module")
def results():
    from retrieval_eval import adapters
    saved = dict(adapters.ALL_CANDIDATES)
    adapters.ALL_CANDIDATES["fake-bow"] = BagOfWords
    try:
        res = run_all(V2_CHUNKS, QS, ["fake-bow"], use_postgres=False, dataset_meta=META)
    finally:
        adapters.ALL_CANDIDATES.clear(); adapters.ALL_CANDIDATES.update(saved)
    return json.loads(json.dumps(res))


# ---------------------------------------------------------------- 2.1 interface and fake
def mini():
    chunks = [{"id": i, "text": t} for i, t in
              [("a", "alpha tracking number receipt"), ("b", "beta parcel rates"), ("c", "gamma postal id fee"),
               ("d", "delta po box rental")]]
    qs = [{"id": "q1", "question": "postal id fee", "expected_chunk_ids": ["c"]}]
    return chunks, qs


def test_interface_is_abstract():
    with pytest.raises(TypeError):
        rk.Reranker()


def test_fake_reorders_candidates_inside_the_window_only():
    chunks, qs = mini()
    first = {"q1": ["a", "b", "c", "d"]}                      # expected chunk is third
    out = rk.run_reranker(OverlapReranker(), chunks, qs, first, "x:dense", window=3, cache_dir=None, ks=(1, 3))
    assert out["status"] == "evaluated"
    assert out["rankings"]["q1"] == ["c", "a", "b", "d"]       # c rises to the top, d stays outside the window
    assert out["baseline_metrics"][1]["hit1"] == 0.0 and out["metrics"][1]["hit1"] == 1.0
    assert out["input_limit"] == 512 and out["remote_code"] is False


def test_window_hides_chunks_from_the_reranker():
    chunks, qs = mini()
    first = {"q1": ["a", "b", "c", "d"]}
    out = rk.run_reranker(OverlapReranker(), chunks, qs, first, "x:dense", window=2, cache_dir=None, ks=(1, 3))
    assert out["rankings"]["q1"] == ["a", "b", "c", "d"]       # c is outside the pool, so it cannot move up
    assert set(out["scores"]["q1"]) == {"a", "b"}


def test_ties_keep_first_stage_order():
    assert rk.rerank_order(["a", "b", "c"], [0.5, 0.5, 0.5]) == ["a", "b", "c"]
    assert rk.rerank_order(["a", "b", "c"], [0.1, 0.9, 0.9]) == ["b", "c", "a"]


def test_every_reranker_gets_identical_candidates(results):
    block = rk.rerank_all(results, V2_CHUNKS, QS, [OverlapReranker(), ReverseReranker()], FIRST, 20, cache_dir=None)
    first = results["rankings"]["fake-bow"]["dense"]
    for run in block["runs"]:
        for q in QS:
            assert set(run["scores"][q["id"]]) == set(first[q["id"]][:20])
            assert run["rankings"][q["id"]][20:] == first[q["id"]][20:]


def test_overlap_reranker_helps_and_reverse_hurts_the_top(results):
    block = rk.rerank_all(results, V2_CHUNKS, QS, [OverlapReranker(), ReverseReranker()], FIRST, 20, cache_dir=None)
    good, bad = block["runs"]
    base = good["baseline_metrics"][10]
    assert bad["metrics"][10]["hit1"] < base["hit1"]
    assert bad["metrics"][10]["mrr"] < base["mrr"]
    assert good["metrics"][10]["hit1"] > base["hit1"] and good["metrics"][10]["mrr"] > base["mrr"]
    # reranking only permutes the window, so anything found anywhere in the window is still found at k=20
    first = results["rankings"]["fake-bow"]["dense"]
    for q in QS:
        for run in (good, bad):
            assert set(run["rankings"][q["id"]][:20]) == set(first[q["id"]][:20])


def test_failing_reranker_is_not_evaluated_not_zero_not_dropped(results):
    block = rk.rerank_all(results, V2_CHUNKS, QS, [BrokenReranker(), OverlapReranker()], FIRST, 20, cache_dir=None)
    broken, ok = block["runs"]
    assert broken["status"] == "not_evaluated" and "weights could not be downloaded" in broken["error"]
    assert "metrics" not in broken and "rankings" not in broken
    assert ok["status"] == "evaluated"


def test_non_finite_scores_fail_the_reranker():
    class Nan(OverlapReranker):
        def score_pairs(self, pairs): return np.full(len(pairs), np.nan)
    chunks, qs = mini()
    out = rk.run_reranker(Nan(), chunks, qs, {"q1": ["a", "b"]}, "x:dense", cache_dir=None)
    assert out["status"] == "not_evaluated" and "non-finite" in out["error"]


def test_wrong_number_of_scores_fails_the_reranker():
    class Short(OverlapReranker):
        def score_pairs(self, pairs): return np.zeros(len(pairs) - 1)
    chunks, qs = mini()
    assert rk.run_reranker(Short(), chunks, qs, {"q1": ["a", "b"]}, "x:dense", cache_dir=None)["status"] == "not_evaluated"


def test_unknown_first_stage_is_a_clear_error(results):
    with pytest.raises(KeyError, match="was not evaluated"):
        rk.first_stage_rankings(results, "nope:dense")
    with pytest.raises(KeyError, match="no method"):
        rk.first_stage_rankings(results, "fake-bow:nope")
    assert rk.first_stage_rankings(results, "keyword:bm25") is results["keyword_rankings"]["bm25"]


# ---------------------------------------------------------------- 2.2 cache
def test_repeat_run_reads_the_cache_and_matches(results, tmp_path):
    first = results["rankings"]["fake-bow"]["dense"]
    r1 = OverlapReranker()
    a = rk.run_reranker(r1, V2_CHUNKS, QS, first, FIRST, 20, META, tmp_path)
    assert not a["cache_hit"] and r1.loaded == 1 and r1.pairs_scored == len(QS) * 20 + 2     # +2: one untimed warm-up call
    assert len(a["seconds_per_query"]) == len(QS)
    r2 = OverlapReranker()
    b = rk.run_reranker(r2, V2_CHUNKS, QS, first, FIRST, 20, META, tmp_path)
    assert b["cache_hit"] and r2.loaded == 0 and r2.pairs_scored == 0        # the model was never loaded
    assert b["rankings"] == a["rankings"]
    for k in (5, 10):
        for key, v in a["metrics"][k].items():
            assert b["metrics"][k][key] == pytest.approx(v, abs=1e-9)


@pytest.mark.parametrize("change", ["window", "first_stage", "dataset", "config"])
def test_cache_is_keyed_by_model_first_stage_window_and_dataset(results, tmp_path, change):
    first = results["rankings"]["fake-bow"]["dense"]
    rk.run_reranker(OverlapReranker(), V2_CHUNKS, QS, first, FIRST, 20, META, tmp_path)
    r, args = OverlapReranker(), dict(window=20, first_stage=FIRST, meta=META)
    if change == "window": args["window"] = 10
    if change == "first_stage": args["first_stage"] = "fake-bow:other"
    if change == "dataset": args["meta"] = {**META, "chunk_snapshot_hash": "0" * 64}
    if change == "config": r.config = lambda: {"model": "fake-overlap", "precision": "bfloat16"}
    out = rk.run_reranker(r, V2_CHUNKS, QS, first, args["first_stage"], args["window"], args["meta"], tmp_path)
    assert not out["cache_hit"] and r.pairs_scored > 0


def test_failed_run_writes_no_cache(results, tmp_path):
    first = results["rankings"]["fake-bow"]["dense"]
    rk.run_reranker(BrokenReranker(), V2_CHUNKS, QS, first, FIRST, 20, META, tmp_path)
    assert list(tmp_path.glob("*.json")) == []


# ---------------------------------------------------------------- 2.3 report and CLI
def test_report_shows_baseline_and_reranker_with_difference(results):
    block = rk.rerank_all(results, V2_CHUNKS, QS, [OverlapReranker(), BrokenReranker()], FIRST, 20, cache_dir=None)
    report = build_report(V2_DATASET, {**results, "rerank": block})
    assert "## Reranking against the first stage" in report
    assert f"First stage `{FIRST}`, candidate window 20, 128 questions (provisional)" in report
    sec = report.split("## Reranking against the first stage")[1].split("\n## ")[0].split("### Rerankers:")[0]
    rows = {l.split("|")[1].strip(): [c.strip() for c in l.split("|")[2:-1]] for l in sec.splitlines()
            if l.startswith("| ") and "---" not in l and not l.startswith("| Method")}
    base, good = rows["**no rerank (baseline)**"], rows["fake-overlap"]
    run = block["runs"][0]
    assert base[0] == f"{run['baseline_metrics'][10]['hit1']:.3f}" and base[1] == "-"
    assert good[0] == f"{run['metrics'][10]['hit1']:.3f}"
    delta = run["metrics"][10]["hit1"] - run["baseline_metrics"][10]["hit1"]
    assert good[1] == f"{delta:+.3f}"
    assert "**NOT EVALUATED**: RuntimeError: reranker weights could not be downloaded" in sec
    assert "### Rerankers: licences, hosting and code execution" in report
    assert "rerank window" not in report            # 20 of 128 chunks: no warning


def test_report_warns_when_the_rerank_window_covers_most_of_the_corpus(results):
    block = rk.rerank_all(results, V2_CHUNKS, QS, [OverlapReranker()], FIRST, 100, cache_dir=None)
    assert "rerank window of 100 covers 78% of the 128-chunk corpus" in build_report(V2_DATASET, {**results, "rerank": block})


def test_cli_rerank_end_to_end(results, tmp_path, monkeypatch, capsys):
    monkeypatch.setitem(rk.ALL_RERANKERS, "fake-overlap", OverlapReranker)
    monkeypatch.setitem(rk.ALL_RERANKERS, "fake-broken-reranker", BrokenReranker)
    res_in, res_out, rep = tmp_path / "res.json", tmp_path / "res2.json", tmp_path / "report.md"
    write_json(res_in, results)
    args = ["rerank", "--results", str(res_in), "--first-stage", FIRST, "--window", "20",
            "--rerankers", "fake-overlap", "fake-broken-reranker", "--cache-dir", str(tmp_path / "c"),
            "--chunks", str(DATA_DIR / "v2" / "chunks.json"), "--dataset", str(DATA_DIR / "v2" / "dataset.json"),
            "--out", str(res_out)]
    assert main(args) == 0
    out = capsys.readouterr().out
    assert "fake-overlap: evaluated" in out and "fake-broken-reranker: not_evaluated" in out
    assert main(args) == 0 and "fake-overlap: evaluated (cache)" in capsys.readouterr().out
    assert main(["report", "--results", str(res_out), "--dataset", str(DATA_DIR / "v2" / "dataset.json"),
                 "--out", str(rep)]) == 0
    assert "no rerank (baseline)" in rep.read_text(encoding="utf-8")


def test_cli_rerank_refuses_results_from_another_snapshot(results, tmp_path, capsys):
    res_in = tmp_path / "res.json"
    write_json(res_in, results)
    code = main(["rerank", "--results", str(res_in), "--first-stage", FIRST, "--rerankers", "x",
                 "--out", str(tmp_path / "o.json")])           # default dataset is snapshot 1
    assert code == 1 and "different dataset or chunk snapshot" in capsys.readouterr().out


def test_cli_rerank_rejects_unknown_reranker(results, tmp_path, capsys):
    res_in = tmp_path / "res.json"
    write_json(res_in, results)
    code = main(["rerank", "--results", str(res_in), "--first-stage", FIRST, "--rerankers", "nope",
                 "--chunks", str(DATA_DIR / "v2" / "chunks.json"), "--dataset", str(DATA_DIR / "v2" / "dataset.json"),
                 "--out", str(tmp_path / "o.json")])
    assert code == 1 and "unknown rerankers" in capsys.readouterr().out


# ---------------------------------------------------------------- memory is released after every reranker
def test_stage_unloads_every_reranker_also_after_a_failure(monkeypatch):
    freed = []
    monkeypatch.setattr(rk, "release_memory", lambda: freed.append(1))
    chunks, qs = mini()
    first = {"q1": ["a", "b", "c", "d"]}
    for cls in (OverlapReranker, BrokenReranker):
        r = cls()
        r.model = object()                                   # something that holds memory
        rk.run_reranker(r, chunks, qs, first, "x:dense", cache_dir=None)
        assert r.model is None
    assert len(freed) == 2


def test_cache_hit_also_unloads(tmp_path, monkeypatch):
    chunks, qs = mini()
    first = {"q1": ["a", "b", "c", "d"]}
    rk.run_reranker(OverlapReranker(), chunks, qs, first, "x:dense", dataset_meta=META, cache_dir=tmp_path)
    r = OverlapReranker(); r.model = object()
    assert rk.run_reranker(r, chunks, qs, first, "x:dense", dataset_meta=META, cache_dir=tmp_path)["cache_hit"]
    assert r.model is None


def test_real_adapters_drop_their_model_on_unload():
    from retrieval_eval import rerankers as rr
    for cls in (rr.BgeRerankerAdapter, rr.MxbaiRerankerAdapter, rr.TencentYuanbaoAdapter, rr.JinaRerankerAdapter):
        a = cls()
        a.model = a.tokenizer = object()
        a.unload()
        assert a.model is None and getattr(a, "tokenizer", None) is None


# ---------------------------------------------------------------- fusion (blend instead of replace)
def test_fuse_order_weight_zero_is_pure_reranking_and_one_is_the_first_stage():
    pool = ["a", "b", "c", "d"]
    scores = [0.1, 0.9, 0.5, 0.2]
    assert rk.fuse_order(pool, scores, 0.0) == rk.rerank_order(pool, scores) == ["b", "c", "d", "a"]
    assert rk.fuse_order(pool, scores, 1.0) == pool


def test_fuse_order_blends_both_ranks_and_ignores_score_scale():
    pool = ["a", "b", "c"]
    # first stage says a>b>c; reranker says b>a>c. An even blend ties a and b (first-stage order wins);
    # leaning on the reranker puts b first.
    scores = [0.5, 0.9, 0.1]
    assert rk.fuse_order(pool, scores, 0.5) == ["a", "b", "c"]
    assert rk.fuse_order(pool, scores, 0.4) == ["b", "a", "c"]
    assert rk.fuse_order(pool, scores, 0.4) == rk.fuse_order(pool, [-50.0, 1000.0, -99.0], 0.4)


def test_run_reranker_reports_fusion_rows_and_leaves_replace_unchanged():
    chunks, qs = mini()
    first = {"q1": ["a", "b", "c", "d"]}
    out = rk.run_reranker(OverlapReranker(), chunks, qs, first, "x:dense", window=3, cache_dir=None, ks=(1, 3))
    assert out["rankings"]["q1"] == ["c", "a", "b", "d"]
    assert set(out["fusion"]) == {str(w) for w in rk.FUSION_WEIGHTS}
    for f in out["fusion"].values():
        assert sorted(f["rankings"]["q1"]) == ["a", "b", "c", "d"] and f["rankings"]["q1"][3] == "d"
        assert 1 in f["metrics"]


def test_report_shows_fusion_rows_beside_replace_rows(results):
    block = rk.rerank_all(results, V2_CHUNKS, QS, [OverlapReranker()], FIRST, cache_dir=None)
    res = dict(results); rk.add_block(res, block)
    text = build_report(V2_DATASET, res)
    assert "| fake-overlap" in text and "first-stage weight 0.5" in text
    assert "extra experiment" in text
