"""5.5: the one-command full run (first stages, reranking, report, repeat check, repo-unchanged check)."""
import subprocess

import pytest

from fakes import BagOfWords, OverlapReranker
from retrieval_eval import adapters
from retrieval_eval import rerank as rk
from retrieval_eval import rerank_run as rr
from retrieval_eval.common import load_json


class TouchesRepo(OverlapReranker):
    """A reranker that (wrongly) writes into the repo while loading: the run must notice."""
    name = "fake-touches-repo"
    repo = None
    def load(self): (self.repo / "oops.txt").write_text("changed")


@pytest.fixture
def registered():
    saved_c, saved_r = dict(adapters.ALL_CANDIDATES), dict(rk.ALL_RERANKERS)
    adapters.ALL_CANDIDATES["fake-bow"] = BagOfWords
    rk.ALL_RERANKERS["fake-overlap"] = OverlapReranker
    rk.ALL_RERANKERS["fake-touches-repo"] = TouchesRepo
    yield
    adapters.ALL_CANDIDATES.clear(); adapters.ALL_CANDIDATES.update(saved_c)
    rk.ALL_RERANKERS.clear(); rk.ALL_RERANKERS.update(saved_r)


def make_repo(path):
    path.mkdir()
    git = lambda *a: subprocess.run(["git", "-C", str(path), "-c", "user.name=t", "-c", "user.email=t@example.com", *a],
                                    check=True, capture_output=True)
    git("init", "-q"); (path / "a.txt").write_text("a"); git("add", "."); git("commit", "-q", "-m", "init")
    return path


def test_full_run_writes_results_report_and_reproduces(tmp_path, registered):
    logs = []
    code = rr.run_full(tmp_path / "out", ["fake-overlap"], ("fake-bow",), 20, "float32", repo=make_repo(tmp_path / "repo"),
                       repeat=True, log=logs.append)
    text = "\n".join(logs)
    assert code == 0 and "REPRODUCED: largest metric difference 0.000000" in text and "unchanged" in text
    res = load_json(tmp_path / "out" / "results.json")
    assert [b["first_stage"] for b in res["rerank"]] == ["fake-bow:dense"]
    assert res["rerank"][0]["runs"][0]["status"] == "evaluated"
    rep = (tmp_path / "out" / "report.md").read_text(encoding="utf-8")
    assert "Reranking against the first stage" in rep and "### Latency and hardware" in rep and "### Run record" in rep
    assert "Summary (provisional" in text and "fake-bow:dense / fake-overlap: MRR@10" in text
    assert (tmp_path / "out" / "results-repeat.json").exists()


def test_second_run_reads_the_cache(tmp_path, registered):
    logs = []
    rr.run_full(tmp_path / "out", ["fake-overlap"], ("fake-bow",), 20, log=logs.append)
    logs.clear()
    rr.run_full(tmp_path / "out", ["fake-overlap"], ("fake-bow",), 20, log=logs.append)
    assert any("scores read from cache" in l for l in logs)


def test_a_change_to_the_repo_during_the_run_fails_it(tmp_path, registered):
    repo = make_repo(tmp_path / "repo")
    TouchesRepo.repo = repo
    logs = []
    code = rr.run_full(tmp_path / "out", ["fake-touches-repo"], ("fake-bow",), 20, repo=repo, log=logs.append)
    assert code == 1 and any(l.startswith("FAIL: PHLPost clone") for l in logs)


def test_unknown_reranker_and_unevaluated_first_stage(tmp_path, registered):
    logs = []
    assert rr.run_full(tmp_path / "o1", ["nope"], ("fake-bow",), 20, log=logs.append) == 2
    logs.clear()
    # a first stage that failed to load is skipped with a message, not scored
    class Broken(BagOfWords):
        name = "fake-broken"
        def load(self): raise RuntimeError("no weights")
    adapters.ALL_CANDIDATES["fake-broken"] = Broken
    assert rr.run_full(tmp_path / "o2", ["fake-overlap"], ("fake-broken", "fake-bow"), 20, log=logs.append) == 0
    text = "\n".join(logs)
    assert "skipped first stage fake-broken:dense" in text and "fake-bow:dense / fake-overlap: evaluated" in text
    assert [b["first_stage"] for b in load_json(tmp_path / "o2" / "results.json")["rerank"]] == ["fake-bow:dense"]


def test_reuse_results_from_another_snapshot_is_refused(tmp_path, registered):
    from retrieval_eval.common import DATA_DIR, write_json
    old = {"dataset": {"chunk_snapshot_hash": "0" * 64}}
    write_json(tmp_path / "old.json", old)
    logs = []
    assert rr.run_full(tmp_path / "o", ["fake-overlap"], ("fake-bow",), 20, reuse_results=tmp_path / "old.json", log=logs.append) == 2
    assert any("different chunk snapshot" in l for l in logs)
