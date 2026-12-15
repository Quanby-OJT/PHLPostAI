import sys
from pathlib import Path

import pytest

from retrieval_eval.common import DATA_DIR, load_json
from retrieval_eval.e2e_cost import Prices, context_changes, cost, project, report_markdown
from retrieval_eval.e2e_run import Arm, Service, load_questions, read_records, run_arm, select_pilot

sys.path.insert(0, str(Path(__file__).parent))
from fake_pipeline import SECRET, FakeRag  # noqa: E402

CHUNKS = load_json(DATA_DIR / "v2" / "chunks.json")
QS = load_questions(DATA_DIR / "e2e" / "questions.json")
IDS = select_pilot(QS["questions"])


def _stamp(model):
    return {"chunk_snapshot_hash": CHUNKS["snapshot_hash"], "embedding_model": model}


def _run(tmp, arm, mode="chat", **cfg):
    rag = FakeRag(CHUNKS["chunks"], **cfg)
    url = rag.start()
    try:
        run_arm(service=Service(url, SECRET), arm=arm, questions=QS, chunks=CHUNKS, corpus_stamp=_stamp(arm.embedding_model),
                out_dir=tmp, run_id="r1", mode=mode, only_ids=IDS, progress=lambda s: None)
    finally:
        rag.stop()


@pytest.fixture
def pilot(tmp_path):
    _run(tmp_path, Arm("openai", True))
    _run(tmp_path, Arm("openai", False), mode="retrieve", translate=False)
    return tmp_path


def test_cost_formula():
    assert cost(1_000_000, 1_000_000, Prices(1.0, 2.0)) == pytest.approx(3.0)


def test_projection_matches_a_hand_calculation(pilot):
    # fake service: answer 300 in / 30 out, translation 60 in / 12 out for non-English questions only
    prices = Prices(1.0, 2.0, assumed=False)
    p = project(pilot, prices=prices, embedders=("openai",))
    row = p["embedders"]["openai"]
    per_en = (300 * 1.0 + 30 * 2.0) / 1e6
    per_non_en = ((300 + 60) * 1.0 + (30 + 12) * 2.0) / 1e6
    assert row["cost_per_question"] == pytest.approx((per_en + 3 * per_non_en) / 4)
    assert row["translated_arm_cost"] == pytest.approx(row["cost_per_question"] * 192 * 3)
    assert p["total_cost"] == pytest.approx(row["translated_arm_cost"] + row["untranslated_extra_cost"])


def test_changed_context_share_drives_the_untranslated_extra(pilot):
    p = project(pilot, prices=Prices(1.0, 2.0, assumed=False), embedders=("openai",))
    row = p["embedders"]["openai"]
    t = read_records(pilot / "openai__translated" / "r1-chat.jsonl")
    u = read_records(pilot / "openai__untranslated" / "r1-retrieve.jsonl")
    ch = context_changes(t, u)
    assert set(ch["changed"]) | set(ch["same"]) == set(IDS)
    assert not any(i.startswith("en-") for i in ch["changed"])  # English is never translated
    non_en = [i for i in IDS if not i.startswith("en-")]
    assert row["changed_share_non_en"] == pytest.approx(len([i for i in ch["changed"] if i in non_en]) / len(non_en))
    gen = (300 * 1.0 + 30 * 2.0) / 1e6
    assert row["untranslated_extra_cost"] == pytest.approx(row["changed_share_non_en"] * 144 * 3 * gen)


def test_report_has_notice_measurements_and_projection(pilot):
    md = report_markdown(pilot, prices=Prices(), embedders=("openai", "bge-m3-padded"))
    assert md.splitlines()[2].startswith("> PROVISIONAL")
    assert "ASSUMED defaults" in md and "Projected total" in md and "does not start until the user confirms" in md
    assert "| openai | en |" in md and "bge-m3-padded | no translated records yet" in md
    assert "gpt-4o-mini" in md


def test_errors_are_counted_not_hidden(tmp_path):
    rag = FakeRag(CHUNKS["chunks"], fail_ids={QS["questions"][0]["question"]})
    url = rag.start()
    try:
        run_arm(service=Service(url, SECRET), arm=Arm("openai", True), questions=QS, chunks=CHUNKS,
                corpus_stamp=_stamp("text-embedding-3-large"), out_dir=tmp_path, run_id="r1",
                only_ids=[QS["questions"][0]["id"], QS["questions"][1]["id"]], progress=lambda s: None)
    finally:
        rag.stop()
    p = project(tmp_path, embedders=("openai",))
    assert p["embedders"]["openai"]["translated"]["errors"] == 1
