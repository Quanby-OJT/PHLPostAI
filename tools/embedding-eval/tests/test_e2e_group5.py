import hashlib
import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parent))
from e2e_standin import CHUNKS, QS, judge_all, write_arm  # noqa: E402

from retrieval_eval.common import DATA_DIR, LANGUAGES, load_json  # noqa: E402
from retrieval_eval.e2e_compare import compare, report_markdown  # noqa: E402
from retrieval_eval.e2e_judge import collect_chat_records, export_items, import_judgments  # noqa: E402
from retrieval_eval.langid import (agreement_markdown, agreement_with_judge, check_records, classify,  # noqa: E402
                                   dataset_flags, dataset_report, load_config, mapping_check, mapping_report, confirm_from_observed)
from retrieval_eval.verdict_rule import load_rule  # noqa: E402

CFG = load_config()
MARKERS = {"eng_Latn": {"the ": 2, " you ": 2, " and ": 1, "how do": 3, " is ": 1, "your ": 1, "a ": 0},
           "tgl_Latn": {" ang ": 1, " ng ": 2, " sa ": 1, "paano": 3, " mga ": 2, "magdala": 3, "maaari": 3, "magkano": 3, "makukuha": 3},
           "ceb_Latn": {" nga ": 2, " ug ": 3, " kay ": 2, "unsaon": 3, "palihug": 3, "alang": 3, "paingon": 3, "gitagoan": 3, "narehistro nga": 3},
           "ilo_Latn": {" ti ": 2, " ken ": 3, " iti ": 3, "kasano": 3, "mabalin kadi": 3, "papanno": 3, "naidulin": 3, "mano ti": 3}}


class Fake:
    """Stand-in classifier: counts marker words. Text containing 'XYZ-LANG' is identified as an unmapped language."""
    def __init__(self, certainty=0.95):
        self.certainty = certainty
        self.calls = []

    def identify(self, text):
        self.calls.append(text)
        t = f" {text.lower()} "
        if "xyz-lang" in t:
            return [("__label__pam_Latn", 0.9)]
        score = {lab: sum(t.count(m) * w for m, w in ms.items()) for lab, ms in MARKERS.items()}
        ranked = sorted(score.items(), key=lambda kv: -kv[1])
        if ranked[0][1] == 0:
            return [("__label__deu_Latn", 0.4)]
        top, second = ranked[0], ranked[1]
        probs = [(f"__label__{top[0]}", self.certainty)]
        if second[1]:
            probs.append((f"__label__{second[0]}", min(0.45, 0.5 * second[1] / top[1])))
        return probs


# ------------------------------------------------------------ 5.1 mapping check

def test_config_maps_the_four_languages_and_strips_prefix():
    assert CFG.language_of("__label__eng_Latn") == "en" and CFG.language_of("tgl_Latn") == "fil"
    assert CFG.language_of("fil_Latn") == "fil" and CFG.language_of("__label__ceb_Latn") == "ceb"
    assert CFG.language_of("__label__ilo_Latn") == "ilo" and CFG.language_of("deu_Latn") is None


def test_samples_file_covers_every_language():
    s = load_json(DATA_DIR / "langid" / "samples.json")["samples"]
    assert set(s) == set(LANGUAGES) and all(len(v) >= 5 for v in s.values())


def test_mapping_check_passes_with_a_good_classifier_and_reports_labels():
    res = mapping_check(Fake(), CFG)
    assert res["ok"], res["problems"]
    assert res["per_language"]["fil"]["labels_seen"] == ["tgl_Latn"]
    assert "Mapping OK" in mapping_report(res, {"revision": "abc"})


def test_mapping_check_names_the_language_that_is_not_mapped():
    class Bad(Fake):
        def identify(self, text):
            r = super().identify(text)
            return [("__label__fil_Latn_x" if l.endswith("tgl_Latn") else l, p) for l, p in r]
    res = mapping_check(Bad(), CFG)
    assert not res["ok"] and any(p.startswith("fil: 0 of 6") and "fil_Latn_x" in p for p in res["problems"])
    assert "NOT confirmed" in mapping_report(res)


def test_one_sibling_label_miss_is_a_note_not_a_mapping_error():
    class OneMiss(Fake):
        def identify(self, text):
            if text.startswith("Paano ako mag-aaplay"):
                return [("__label__bcl_Latn", 0.51)]
            return super().identify(text)
    res = mapping_check(OneMiss(), CFG)
    assert res["ok"] and res["per_language"]["fil"]["correct"] == 5 and res["per_language"]["fil"]["dominant_label"] == "tgl_Latn"
    assert any("bcl_Latn 0.51" in n and "classifier miss" in n for n in res["notes"])
    assert "Mapping OK" in mapping_report(res) and "classifier miss" in mapping_report(res)


def test_half_wrong_or_wrong_dominant_label_is_a_mapping_error():
    class Half(Fake):
        def identify(self, text):
            return [("__label__bcl_Latn", 0.9)] if text.startswith(("Paano", "Magdala", "Magkano", "Maaari")) else super().identify(text)
    res = mapping_check(Half(), CFG)
    assert not res["ok"] and res["problems"][0].startswith("fil: 2 of 6")


def test_stored_observation_is_rejudged_with_the_current_map():
    res = mapping_check(Fake(), CFG)
    again = confirm_from_observed(json.loads(json.dumps(res)), CFG)
    assert again["ok"]
    stricter = load_config()
    object.__setattr__(stricter, "labels", {**stricter.labels, "fil": ("fil_Latn",)})
    assert not confirm_from_observed(json.loads(json.dumps(res)), stricter)["ok"]


def test_unknown_label_is_unsupported_not_forced_into_a_language():
    r = classify(Fake(), "This sentence XYZ-LANG has a label outside the four languages.", "en", CFG)
    assert r["status"] == "unsupported" and r["language"] is None and r["match"] is None and r["flag"]


# ------------------------------------------------------------ 5.2 short, mixed, mismatched

def test_short_text_is_low_confidence_and_not_flagged():
    r = classify(Fake(), "Salamat po", "fil", CFG)
    assert r["status"] == "short" and r["match"] is None and not r["flag"]


def test_low_probability_is_left_out():
    r = classify(Fake(certainty=0.3), "Paano ako mag-aaplay para sa Postal ID sa post office?", "fil", CFG)
    assert r["status"] == "low-probability" and r["match"] is None


def test_mixed_text_is_flagged_and_left_out():
    class Mixed:
        def identify(self, text):
            return [("__label__ceb_Latn", 0.6), ("__label__eng_Latn", 0.35)]
    r = classify(Mixed(), "Unsaon nako pag-apply sa Postal ID and what do I bring?", "ceb", CFG)
    assert r["status"] == "mixed" and r["flag"] and r["match"] is None and r["second"]["label"] == "eng_Latn"


def test_mismatch_is_a_flag_with_a_match_value():
    ok = classify(Fake(), "Paano ako mag-aaplay para sa Postal ID sa post office?", "fil", CFG)
    bad = classify(Fake(), "How do I apply for the Postal ID and what do you need?", "fil", CFG)
    assert ok["status"] == "ok" and ok["match"] is True and not ok["flag"]
    assert bad["status"] == "ok" and bad["match"] is False and bad["flag"] and bad["language"] == "en"


def test_no_text_means_unsupported_or_short_never_a_crash():
    assert classify(Fake(), "", "en", CFG)["status"] == "short"
    assert classify(Fake(), None, "en", CFG)["status"] == "short"


def _checks_and_judgments(tmp_path, bad_lang_for):
    runs = Path(tmp_path) / "runs"
    for e in ("openai", "bge-m3-padded"):
        write_arm(runs, e, True, lambda e, q, i: True)
    export_items(runs, runs / "judging", QS, CHUNKS, rule_hash=load_rule().rule_hash)
    return runs


def test_agreement_table_by_hand():
    def ck(arm, lang, reply_lang, status="ok"):
        return {"arm": arm, "language": lang, "reply": {"status": status, "match": (reply_lang == lang) if status == "ok" else None,
                                                         "flag": status in ("mixed", "unsupported") or (status == "ok" and reply_lang != lang), "language": reply_lang,
                                                         "label": reply_lang, "prob": 0.9}}
    checks = {"a:r1:1": ck("a", "ceb", "ceb"), "a:r1:2": ck("a", "ceb", "en"), "a:r1:3": ck("a", "ceb", "ceb"),
              "b:r1:4": ck("b", "ceb", "en"), "b:r1:5": ck("b", "ilo", "ilo", status="short"), "b:r1:6": ck("b", "ilo", "ilo")}
    judged = {"a:r1:1": {"language_correct": True}, "a:r1:2": {"language_correct": False}, "a:r1:3": {"language_correct": False},
              "b:r1:4": {"language_correct": True}, "b:r1:5": {"language_correct": True}, "b:r1:6": {"language_correct": True}}
    ag = agreement_with_judge(checks, judged)
    ceb = ag["per_language"]["ceb"]
    assert (ceb["compared"], ceb["agree"]) == (4, 2) and ceb["rate"] == 0.5
    ilo = ag["per_language"]["ilo"]
    assert (ilo["compared"], ilo["agree"], ilo["excluded"]) == (1, 1, {"short": 1})
    assert ag["per_arm"]["a"]["rate"] == pytest.approx(2 / 3) and ag["per_arm"]["b"]["rate"] == pytest.approx(0.5)
    assert sorted(d["record_id"] for d in ag["disagreements"]) == ["a:r1:3", "b:r1:4"]
    assert {f["record_id"] for f in ag["review_flags"]} == {"a:r1:2", "b:r1:4"} | set()
    md = agreement_markdown(ag)
    assert "`a:r1:3`" in md and "does not override the judge" in md


def test_unsupported_replies_are_counted_not_forced():
    checks = {"a:r1:1": {"arm": "a", "language": "ilo", "reply": {"status": "unsupported", "match": None, "flag": True,
                                                                  "language": None, "label": "pam_Latn", "prob": 0.9}}}
    ag = agreement_with_judge(checks, {"a:r1:1": {"language_correct": False}})
    assert ag["per_language"]["ilo"]["compared"] == 0 and ag["per_language"]["ilo"]["excluded"] == {"unsupported": 1}
    assert ag["review_flags"][0]["status"] == "unsupported"


def test_check_records_runs_on_every_answer_and_sends_text_nowhere(tmp_path):
    runs = _checks_and_judgments(tmp_path, None)
    fake = Fake()
    recs = collect_chat_records(runs)
    out = check_records(fake, recs, CFG)
    assert len(out) == 384 and len(fake.calls) == 768            # question and reply of each record, only through the identifier
    r = next(iter(out.values()))
    assert set(r) == {"arm", "question_id", "language", "question", "reply"}


def test_report_includes_language_agreement_when_langcheck_exists(tmp_path):
    runs = _checks_and_judgments(tmp_path, None)
    j = runs / "judging"
    import_judgments(j, [judge_all(j)])
    res = compare(runs, j, QS)
    assert "Not run" in report_markdown(res) and res["langcheck"] is None
    recs = collect_chat_records(runs)
    (j / "langcheck.json").write_text(json.dumps({"model": {"revision": "r"}, "config_hash": CFG.config_hash,
                                                  "records": check_records(Fake(), recs, CFG)}), encoding="utf-8")
    res = compare(runs, j, QS, langid_dir=tmp_path / "nolangid")
    text = report_markdown(res)
    assert "Language check (GlotLID) against the judge" in text and "mapping check" in text   # mapping not recorded
    assert res["langcheck"]["matched"] == 384
    # stand-in answers are English markers ("answer to"), so non-English replies disagree with a language_correct=true judge
    assert res["verdict"].verdict in ("much-better", "not-shown", "language-regression")


# ------------------------------------------------------------ 5.3 dataset label check

def _hash_tree(paths):
    return {str(p): hashlib.sha256(Path(p).read_bytes()).hexdigest() for p in paths}


def test_dataset_check_lists_flags_and_changes_nothing(tmp_path):
    files = [DATA_DIR / "e2e" / "questions.json", DATA_DIR / "v2" / "chunks.json"]
    before = _hash_tree(files)
    qs = load_json(files[0])
    chunks = load_json(files[1])
    mislabelled = dict(qs["questions"][0], id="zz-mislabelled", language="ilo", question="How do I apply for the Postal ID and what do you need?")
    qs2 = dict(qs, questions=qs["questions"][:40] + [mislabelled])
    res = dataset_flags(Fake(), qs2, chunks, CFG)
    ids = [f["id"] for f in res["flagged"]]
    assert "zz-mislabelled" in ids
    f = next(f for f in res["flagged"] if f["id"] == "zz-mislabelled")
    assert f["label"] == "ilo" and f["detected"] == "en"
    assert res["status_counts"]["questions"]["ok"] >= 1
    md = dataset_report(res, {"revision": "x"})
    assert "zz-mislabelled" in md and "No data file was changed" in md and "not reviewed by native speakers" in md
    assert _hash_tree(files) == before


def test_dataset_check_skips_short_texts_in_the_flag_list():
    qs = {"questions": [{"id": "q1", "language": "en", "question": "Hi", "code_switched": False}], "content_hash": "h"}
    res = dataset_flags(Fake(), qs, {"chunks": [], "snapshot_hash": "s"}, CFG)
    assert res["flagged"] == [] and res["status_counts"]["questions"] == {"short": 1}


def test_langid_module_sends_nothing_over_the_network():
    src = (Path(__file__).parents[1] / "src" / "retrieval_eval" / "langid.py").read_text(encoding="utf-8")
    for bad in ("requests", "urllib", "http.client", "socket", "openai"):
        assert bad not in src


def test_glotlid_wrapper_uses_fasttext_predict_shape_and_records_revision(monkeypatch, tmp_path):
    import types
    seen = {}

    class FakeModel:
        def predict(self, text, k=1):
            seen["text"], seen["k"] = text, k
            return ("__label__tgl_Latn", "__label__eng_Latn"), (0.91, 0.05)

    mod = types.ModuleType("fasttext")
    mod.load_model = lambda path: seen.setdefault("path", path) and FakeModel()
    monkeypatch.setitem(sys.modules, "fasttext", mod)
    from retrieval_eval.langid import GlotLID
    path = tmp_path / "models--cis-lmu--glotlid" / "snapshots" / ("a" * 40) / "model.bin"
    g = GlotLID(path, CFG)
    assert g.identify("Paano ako\nmag-aaplay?\n") == [("__label__tgl_Latn", 0.91), ("__label__eng_Latn", 0.05)]
    assert "\n" not in seen["text"] and seen["k"] == CFG.top_k and g.resolved_revision == "a" * 40


def test_script_stops_with_instructions_when_fasttext_is_missing(monkeypatch, capsys):
    monkeypatch.setitem(sys.modules, "fasttext", None)
    sys.path.insert(0, str(Path(__file__).parents[1] / "scripts"))
    import importlib
    mod = importlib.import_module("e2e_langid")
    assert mod.main(["map-check", "--model-path", "x"]) == 1
    assert "fasttext-predict" in capsys.readouterr().out
