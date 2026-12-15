import importlib.util
import json
import sys
from contextlib import contextmanager
from pathlib import Path

import pytest

from retrieval_eval import e2e_full
from retrieval_eval.common import DATA_DIR, PROJECT_ROOT, load_json
from retrieval_eval.e2e_cost import Prices
from retrieval_eval.e2e_run import Service, load_questions, read_records, select_pilot

sys.path.insert(0, str(Path(__file__).parent))
from fake_pipeline import SECRET, FakeRag  # noqa: E402

spec = importlib.util.spec_from_file_location("run_e2e_pilot2", PROJECT_ROOT / "scripts" / "run_e2e_pilot.py")
pilot = importlib.util.module_from_spec(spec)
sys.modules["run_e2e_pilot2"] = pilot
spec.loader.exec_module(pilot)

CHUNKS = load_json(DATA_DIR / "v2" / "chunks.json")
QS = load_questions(DATA_DIR / "e2e" / "questions.json")
MODELS = {"openai": "text-embedding-3-large", "bge-m3-padded": "BAAI/bge-m3+pad1536"}
ALL = ["openai", "bge-m3-padded"]
_NON_EN = [q for q in QS["questions"] if q["language"] != "en"]
# a stand-in translator that sends some questions elsewhere, so the translated and untranslated contexts differ for them
MOVED = {q["question"]: CHUNKS["chunks"][-1 - i]["text"] for i, q in enumerate(_NON_EN[:12])}


def make_serve(started, **cfg):
    @contextmanager
    def serve(emb, translate):
        rag = FakeRag(CHUNKS["chunks"], embedding_model=MODELS[emb], translate=translate, translate_to=MOVED, **cfg)
        url = rag.start()
        started.append((emb, translate))
        try:
            yield Service(url, SECRET)
        finally:
            rag.stop()
    return serve


def stamp(runs):
    runs.mkdir(parents=True, exist_ok=True)
    for e in ALL:
        (runs / f"corpus-{e}.json").write_text(json.dumps({"chunk_snapshot_hash": CHUNKS["snapshot_hash"], "embedding_model": MODELS[e],
                                                          "chunks_loaded": 128}), encoding="utf-8")


@pytest.fixture(scope="module")
def full(tmp_path_factory):
    runs = tmp_path_factory.mktemp("full") / "runs"
    stamp(runs)
    started = []
    pilot.full_run_core(make_serve(started), ALL, QS, CHUNKS, runs, ["r1", "r2", "r3"], "gpt-4o-mini", say=lambda s: None)
    return runs, started


def test_full_run_covers_every_question_three_times_per_translated_arm(full):
    runs, started = full
    for e in ALL:
        for rid in ("r1", "r2", "r3"):
            recs = read_records(runs / f"{e}__translated" / f"{rid}-chat.jsonl")
            assert len(recs) == 192 and not any(r.get("error") for r in recs.values())
        assert len(read_records(runs / f"{e}__untranslated" / "r1-retrieve.jsonl")) == 192
    assert started == [("openai", True), ("openai", False), ("bge-m3-padded", True), ("bge-m3-padded", False)]


def test_untranslated_answers_only_where_context_changed_and_only_non_english(full):
    runs, _ = full
    for e in ALL:
        tr = read_records(runs / f"{e}__translated" / "r1-chat.jsonl")
        ret = read_records(runs / f"{e}__untranslated" / "r1-retrieve.jsonl")
        need = set(e2e_full.changed_non_english(tr, ret))
        moved_ids = {q["id"] for q in _NON_EN[:12]}
        assert need and need <= moved_ids and not any(q.startswith("en-") for q in need)
        for rid in ("r1", "r2", "r3"):
            got = set(read_records(runs / f"{e}__untranslated" / f"{rid}-chat.jsonl"))
            assert got == need


def test_check_passes_on_a_complete_run_and_report_adds_up(full):
    runs, _ = full
    chk = e2e_full.full_check(runs, QS)
    assert chk["problems"] == []
    md = e2e_full.report_markdown(runs, QS, prices=Prices(1.0, 2.0, assumed=False))
    assert "Not ready" not in md and "Both arms share the chunk snapshot" in md and md.splitlines()[2].startswith("> PROVISIONAL")
    cost = e2e_full.actual_cost(runs, Prices(1.0, 2.0, assumed=False))
    n_tr = 192 * 3
    non_en = 144
    translated_calls = n_tr * (300 * 1 + 30 * 2) / 1e6 + 3 * non_en * (60 * 1 + 12 * 2) / 1e6
    assert cost["openai__translated"]["usd"] == pytest.approx(translated_calls)
    assert cost["total_usd"] == pytest.approx(sum(v["usd"] for k, v in cost.items() if k != "total_usd"))


def test_resume_makes_no_new_calls(full):
    runs, _ = full
    before = {p: p.read_text(encoding="utf-8") for p in runs.rglob("*.jsonl")}
    pilot.full_run_core(make_serve([]), ALL, QS, CHUNKS, runs, ["r1", "r2", "r3"], "gpt-4o-mini", say=lambda s: None)
    assert before == {p: p.read_text(encoding="utf-8") for p in runs.rglob("*.jsonl")}


def test_pilot_records_are_reused_as_run_one(tmp_path):
    runs = tmp_path / "runs"
    stamp(runs)
    ids = select_pilot(QS["questions"])
    from retrieval_eval.e2e_run import Arm, run_arm
    rag = FakeRag(CHUNKS["chunks"])
    url = rag.start()
    try:
        run_arm(service=Service(url, SECRET), arm=Arm("openai", True), questions=QS, chunks=CHUNKS, corpus_stamp=load_json(runs / "corpus-openai.json"),
                out_dir=runs, run_id="r1", only_ids=ids, progress=lambda s: None)
    finally:
        rag.stop()
    pre = (runs / "openai__translated" / "r1-chat.jsonl").read_text(encoding="utf-8").splitlines()
    pilot.full_run_core(make_serve([]), ["openai"], QS, CHUNKS, runs, ["r1"], "gpt-4o-mini", say=lambda s: None)
    after = (runs / "openai__translated" / "r1-chat.jsonl").read_text(encoding="utf-8").splitlines()
    assert after[:10] == pre and len(after) == 192


def test_check_names_what_is_missing_or_different(tmp_path):
    runs = tmp_path / "runs"
    stamp(runs)
    pilot.full_run_core(make_serve([]), ALL, QS, CHUNKS, runs, ["r1"], "gpt-4o-mini", say=lambda s: None)
    chk = e2e_full.full_check(runs, QS)                      # r2 and r3 were never run
    assert any("r2" in p and "no answer yet" in p for p in chk["problems"])
    # failed record
    f = runs / "openai__translated" / "r1-chat.jsonl"
    lines = f.read_text(encoding="utf-8").splitlines()
    rec = json.loads(lines[0]); rec["error"] = "boom"; lines[0] = json.dumps(rec)
    f.write_text("\n".join(lines) + "\n", encoding="utf-8")
    assert any("failed record" in p for p in e2e_full.full_check(runs, QS, runs=("r1",))["problems"])
    # another model, another snapshot hash in arm.json
    meta = runs / "bge-m3-padded__translated" / "arm.json"
    m = json.loads(meta.read_text()); m["chunk_snapshot_hash"] = "0" * 64; m["pinned_model"] = "gpt-4o"
    meta.write_text(json.dumps(m))
    ps = " | ".join(e2e_full.full_check(runs, QS, runs=("r1",))["problems"])
    assert "chunk_snapshot_hash" in ps and "pinned_model" in ps


def test_service_setup_mismatch_between_arms_is_a_problem(tmp_path):
    runs = tmp_path / "runs"
    stamp(runs)
    pilot.full_run_core(make_serve([]), ALL, QS, CHUNKS, runs, ["r1"], "gpt-4o-mini", say=lambda s: None)
    meta = runs / "openai__translated" / "arm.json"
    m = json.loads(meta.read_text()); m["service_setup"]["retrievalTopK"] = 9
    meta.write_text(json.dumps(m))
    assert any("set up differently" in p for p in e2e_full.full_check(runs, QS, runs=("r1",))["problems"])


def test_full_flag_is_documented_in_the_script():
    assert "--full" in (PROJECT_ROOT / "scripts" / "run_e2e_pilot.py").read_text(encoding="utf-8")
