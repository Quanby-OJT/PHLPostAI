"""Progress bar and resume for long reranker runs."""
import json

import pytest

from fakes import OverlapReranker
from retrieval_eval import rerank as rk
from retrieval_eval.common import DATA_DIR, load_json

CHUNKS = load_json(DATA_DIR / "v2" / "chunks.json")["chunks"]
DS = load_json(DATA_DIR / "v2" / "dataset.json")
QS = DS["questions"][:20]
META = {k: DS[k] for k in ("version", "content_hash", "chunk_snapshot_hash")}
FIRST = {q["id"]: [c["id"] for c in CHUNKS][:20] for q in QS}


def test_progress_wraps_the_question_loop_with_total_and_description():
    calls = []
    def progress(iterable, desc="", total=None, initial=0):
        calls.append((desc, total, initial))
        return iterable
    run = rk.run_reranker(OverlapReranker(), CHUNKS, QS, FIRST, "stage:dense", 20, META, None, progress=progress)
    assert run["status"] == "evaluated" and calls == [("stage:dense / fake-overlap", 20, 0)]


def test_disabled_progress_returns_the_iterable_untouched():
    items = [1, 2, 3]
    assert rk.make_progress(False)(items, desc="x", total=3) is items


def test_plain_fallback_prints_percent_and_eta_to_stderr(capsys, monkeypatch):
    import builtins
    real = builtins.__import__
    monkeypatch.setattr(builtins, "__import__", lambda n, *a, **k: (_ for _ in ()).throw(ImportError()) if n == "tqdm" else real(n, *a, **k))
    assert list(rk.make_progress(True)(range(40), desc="stage / model", total=40)) == list(range(40))
    err = capsys.readouterr().err
    assert "stage / model: 2/40 (5%)" in err and "stage / model: 40/40 (100%)" in err and "left" in err


def test_tqdm_is_used_when_installed():
    pytest.importorskip("tqdm")
    bar = rk.make_progress(True)(range(3), desc="d", total=3)
    assert type(bar).__name__ == "tqdm" and list(bar) == [0, 1, 2]


def test_interrupted_run_resumes_from_the_partial_scores(tmp_path, monkeypatch):
    monkeypatch.setattr(rk, "SAVE_EVERY", 4)

    class Dies(OverlapReranker):
        """Fails on the 11th question, like a crash or Ctrl-C part way through."""
        def score_pairs(self, pairs):
            self.calls = getattr(self, "calls", 0) + 1
            if self.calls == 1 + 11:                       # 1 warm-up call, then questions 1..10 succeed
                raise RuntimeError("laptop went to sleep")
            return super().score_pairs(pairs)

    first = Dies()
    out = rk.run_reranker(first, CHUNKS, QS, FIRST, "stage:dense", 20, META, tmp_path)
    assert out["status"] == "not_evaluated" and "went to sleep" in out["error"]
    partial = next(tmp_path.glob("*.partial.json"))
    saved = json.loads(partial.read_text())
    assert len(saved["scores"]) == 8 and len(saved["seconds_per_query"]) == 8          # saved at 4 and 8; question 9 and 10 not saved
    assert list(tmp_path.glob("*.json")) == [partial]                                   # partial only, no final cache

    seen = []
    def progress(iterable, desc="", total=None, initial=0):
        seen.append((total, initial))
        return iterable
    second = OverlapReranker()
    run = rk.run_reranker(second, CHUNKS, QS, FIRST, "stage:dense", 20, META, tmp_path, progress=progress)
    assert run["status"] == "evaluated" and seen == [(20, 8)]                          # the bar starts at 8 of 20
    assert second.pairs_scored == 2 + 12 * 20                                          # warm-up + only the 12 missing questions
    assert not list(tmp_path.glob("*.partial.json")) and len(list(tmp_path.glob("*.json"))) == 1
    fresh = rk.run_reranker(OverlapReranker(), CHUNKS, QS, FIRST, "stage:dense", 20, META, None)
    assert run["rankings"] == fresh["rankings"] and run["scores"] == fresh["scores"]   # resuming changes nothing


def test_driver_reuses_finished_first_stages_after_a_restart(tmp_path):
    from fakes import BagOfWords
    from retrieval_eval import adapters, rerank_run as rr
    saved_c, saved_r = dict(adapters.ALL_CANDIDATES), dict(rk.ALL_RERANKERS)
    adapters.ALL_CANDIDATES["fake-bow"] = BagOfWords
    rk.ALL_RERANKERS["fake-overlap"] = OverlapReranker
    try:
        logs = []
        rr.run_full(tmp_path, ["fake-overlap"], ("fake-bow",), 20, log=logs.append)
        assert (tmp_path / "first-stage.json").exists() and any("fake-bow: evaluated" in l for l in logs)
        logs.clear()
        rr.run_full(tmp_path, ["fake-overlap"], ("fake-bow",), 20, log=logs.append)
        assert any("reusing first-stage results" in l for l in logs) and not any("fake-bow: evaluated" in l for l in logs)
    finally:
        adapters.ALL_CANDIDATES.clear(); adapters.ALL_CANDIDATES.update(saved_c)
        rk.ALL_RERANKERS.clear(); rk.ALL_RERANKERS.update(saved_r)


# ---------------------------------------------------------------- a cache from another machine with a slightly different first stage
def test_cached_scores_for_a_different_candidate_pool_are_not_reused(tmp_path):
    rk.run_reranker(OverlapReranker(), CHUNKS, QS, FIRST, "stage:dense", 20, META, tmp_path)
    shifted = {qid: ids[1:] + [CHUNKS[-1]["id"]] if CHUNKS[-1]["id"] not in ids else ids for qid, ids in FIRST.items()}
    second = OverlapReranker()
    run = rk.run_reranker(second, CHUNKS, QS, shifted, "stage:dense", 20, META, tmp_path)
    assert run["status"] == "evaluated" and not run["cache_hit"] and second.pairs_scored > 0
    assert all(set(run["scores"][q["id"]]) == set(shifted[q["id"]][:20]) for q in QS)


def test_cache_is_reused_when_the_pool_is_the_same_even_if_its_order_changed(tmp_path):
    rk.run_reranker(OverlapReranker(), CHUNKS, QS, FIRST, "stage:dense", 20, META, tmp_path)
    reordered = {qid: list(reversed(ids[:20])) + ids[20:] for qid, ids in FIRST.items()}
    second = OverlapReranker()
    run = rk.run_reranker(second, CHUNKS, QS, reordered, "stage:dense", 20, META, tmp_path)
    assert run["cache_hit"] and second.pairs_scored == 0


def test_partial_scores_for_a_changed_pool_are_dropped_on_resume(tmp_path, monkeypatch):
    monkeypatch.setattr(rk, "SAVE_EVERY", 2)
    class Dies(OverlapReranker):
        def score_pairs(self, pairs):
            self.calls = getattr(self, "calls", 0) + 1
            if self.calls == 6:
                raise RuntimeError("stop")
            return super().score_pairs(pairs)
    rk.run_reranker(Dies(), CHUNKS, QS, FIRST, "stage:dense", 20, META, tmp_path)
    assert len(json.loads(next(tmp_path.glob("*.partial.json")).read_text())["scores"]) == 4
    changed = {qid: (ids[1:] + [CHUNKS[-1]["id"]] if qid in {q["id"] for q in QS[:2]} and CHUNKS[-1]["id"] not in ids else ids)
               for qid, ids in FIRST.items()}
    second = OverlapReranker()
    run = rk.run_reranker(second, CHUNKS, QS, changed, "stage:dense", 20, META, tmp_path)
    assert run["status"] == "evaluated" and second.pairs_scored == 2 + 18 * 20             # 2 questions rescored, 2 kept
