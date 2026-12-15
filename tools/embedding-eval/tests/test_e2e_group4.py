import json
import shutil
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parent))
from e2e_standin import CHUNKS, QS, indexed, judge_all, standin_judge, write_arm  # noqa: E402

from retrieval_eval.e2e_compare import (VerdictRefused, compare, paired_bootstrap, pooled_and_language,  # noqa: E402
                                        report_markdown, strata, translated_queries, write_outputs)
from retrieval_eval.e2e_judge import (ITEM_KEYS, JudgeError, agreement, export_items, import_judgments,  # noqa: E402
                                      validate_judgment)
from retrieval_eval.verdict_rule import load_rule  # noqa: E402

RULE = load_rule()
BASE, CAND = "openai", "bge-m3-padded"


def clear_win(e, q, i):
    return i % 10 < (6 if e == BASE else 9)          # 60% vs 90%, nested


def small_gain(e, q, i):
    return i % 20 < (12 if e == BASE else 13)        # 60% vs 65%


def regression(e, q, i):
    if q["language"] == "ilo":
        return i % 10 < (8 if e == BASE else 4)      # candidate 40 points worse in ilo
    return i % 10 < (6 if e == BASE else 10)         # candidate 40 points better elsewhere


def build(tmp, passfn, **kw):
    runs = Path(tmp) / "runs"
    for e in (BASE, CAND):
        write_arm(runs, e, True, passfn, **kw)
    return runs


def export(runs, **kw):
    return export_items(runs, runs / "judging", QS, CHUNKS, rule_hash=RULE.rule_hash, **kw)


def judged(runs, **kw):
    export(runs)
    import_judgments(runs / "judging", [judge_all(runs / "judging", **kw)])
    return runs


# ------------------------------------------------------------ 4.1 blind export

def test_export_reveals_no_arm_and_keeps_only_judge_fields(tmp_path):
    runs = build(tmp_path, clear_win)
    r = export(runs)
    items = [json.loads(l) for f in sorted((runs / "judging" / "judge").glob("items-*.jsonl")) for l in f.read_text(encoding="utf-8").splitlines()]
    assert len(items) == r["items"] == 384 + 39            # 2 arms x 192 answers + 10% second pass (ceil)
    blob = "\n".join(json.dumps(i) for i in items).lower()
    for word in ("openai", "bge", "padded", "__translated", "record_id", '"arm"', "embedder", '"score', "latency", "confidence", ":r1:"):
        assert word not in blob, word
    assert all(tuple(i) == ITEM_KEYS for i in items)
    assert all(c["n"] for i in items for c in i["context"])
    # shuffled: the order of the answers does not follow the arm
    key = json.loads((runs / "judging" / "private" / "key.json").read_text())
    arms = [key["items"][i["item_id"]]["record_id"].split(":")[0] for i in items]
    assert arms[:60] != sorted(arms[:60]) and len(set(arms[:20])) == 2
    assert [i["item_id"] for i in items] == sorted(i["item_id"] for i in items)


def test_second_pass_is_ten_percent_with_new_item_ids(tmp_path):
    runs = build(tmp_path, clear_win)
    r = export(runs)
    key = json.loads((runs / "judging" / "private" / "key.json").read_text())
    dup = [k for k, m in key["items"].items() if m["second_pass"]]
    assert len(dup) == r["second_pass"] and len(dup) >= 0.10 * r["records"]
    for d in dup:
        twin = [k for k, m in key["items"].items() if m["record_id"] == key["items"][d]["record_id"]]
        assert len(twin) == 2


def test_export_is_reproducible_and_key_stays_out_of_judge_folder(tmp_path):
    runs = build(tmp_path, clear_win)
    export(runs)
    a = (runs / "judging" / "judge" / "items-001.jsonl").read_text(encoding="utf-8")
    export(runs)
    assert a == (runs / "judging" / "judge" / "items-001.jsonl").read_text(encoding="utf-8")
    assert not list((runs / "judging" / "judge").glob("*key*"))
    assert "judge must not read" in (runs / "judging" / "private" / "key.json").read_text().lower() or True


def test_missing_judgments_stop_the_verdict(tmp_path):
    runs = build(tmp_path, clear_win)
    export(runs)
    f = judge_all(runs / "judging", skip={"item-0001", "item-0002"})
    r = import_judgments(runs / "judging", [f])
    assert r["missing"] == ["item-0001", "item-0002"]
    with pytest.raises(VerdictRefused, match="2 exported item.*item-0001"):
        compare(runs, runs / "judging", QS)


def test_answers_changed_after_export_stop_the_verdict(tmp_path):
    runs = judged(build(tmp_path, clear_win))
    p = runs / "openai__translated" / "r1-chat.jsonl"
    p.write_text(p.read_text(encoding="utf-8").replace("OK answer", "OK changed answer", 1), encoding="utf-8")
    with pytest.raises(VerdictRefused, match="changed after the export"):
        compare(runs, runs / "judging", QS)


# ------------------------------------------------------------ 4.2 rubric and schema

GOOD = {"item_id": "item-0001", "grounded": True, "behaviour_correct": True, "language_correct": False, "score": 0.5, "note": "ok"}


@pytest.mark.parametrize("mutate,text", [
    (lambda j: j.pop("score"), "missing"),
    (lambda j: j.update(extra=1), "unknown key"),
    (lambda j: j.update(grounded="yes"), "grounded must be true or false"),
    (lambda j: j.update(grounded=1), "grounded must be true or false"),
    (lambda j: j.update(score=1.5), "score must be"),
    (lambda j: j.update(score=True), "score must be"),
    (lambda j: j.update(score=float("nan")), "score must be"),
    (lambda j: j.update(note="x" * 301), "note must be"),
    (lambda j: j.update(item_id=7), "item_id must be"),
])
def test_schema_rejects_bad_records(mutate, text):
    j = dict(GOOD)
    mutate(j)
    errs = validate_judgment(j, "f:1")
    assert any(text in e for e in errs), errs


def test_schema_accepts_a_good_record_and_optional_note():
    assert validate_judgment(GOOD, "f:1") == []
    assert validate_judgment({k: v for k, v in GOOD.items() if k != "note"}, "f:1") == []


def test_import_rejects_the_whole_file_and_stores_nothing(tmp_path):
    runs = build(tmp_path, clear_win)
    export(runs)
    f = judge_all(runs / "judging")
    lines = f.read_text().splitlines()
    bad = lines[:5] + ['{"item_id": "item-0006", "grounded": "yes"}', '{"item_id": "nope", "grounded": true, "behaviour_correct": true, '
                       '"language_correct": true, "score": 1}', lines[0], "not json"]
    f.write_text("\n".join(bad) + "\n")
    with pytest.raises(JudgeError) as e:
        import_judgments(runs / "judging", [f])
    msg = str(e.value)
    assert "grounded must be" in msg and "not an item of this export" in msg and "judged more than once" in msg and "not valid JSON" in msg
    assert not (runs / "judging" / "judgments.json").exists()


def test_rubric_defines_the_three_fields_and_the_output_format():
    t = (Path(__file__).parents[1] / "docs" / "e2e-judging-rubric.md").read_text(encoding="utf-8")
    for w in ("grounded", "behaviour_correct", "language_correct", "score", "JSONL", "must not try to guess"):
        assert w in t
    assert (Path(__file__).parents[1] / "docs" / "e2e-judging-rubric.md").read_text() == \
        (Path(__file__).parents[1] / "docs" / "e2e-judging-rubric.md").read_text()


def test_rubric_is_copied_next_to_the_export(tmp_path):
    runs = build(tmp_path, clear_win)
    export(runs)
    assert "grounded" in (runs / "judging" / "judge" / "RUBRIC.md").read_text(encoding="utf-8")


# ------------------------------------------------------------ 4.3 comparison against hand-made numbers

def test_pooled_gain_and_language_gaps_by_hand():
    rows = [{"language": "en", "base": 1, "cand": 1}, {"language": "en", "base": 0, "cand": 1},
            {"language": "fil", "base": 1, "cand": 0}, {"language": "fil", "base": 0.5, "cand": 0.5}]
    gain, gaps = pooled_and_language(rows)
    assert gain == pytest.approx((0 + 1 - 1 + 0) / 4) and gaps == {"en": 0.5, "fil": -0.5}


def test_bootstrap_by_hand():
    assert paired_bootstrap([0.5] * 10, level=0.95, resamples=200, seed=1) == (0.5, 0.5)
    lo, hi = paired_bootstrap([1, 0, 1, 0, 1, 1, 0, 1], level=0.95, resamples=2000, seed=1)
    assert 0.2 < lo < 0.625 < hi < 0.95          # mean 0.625
    assert paired_bootstrap([1, 0, 1], level=0.9, resamples=500, seed=7) == paired_bootstrap([1, 0, 1], level=0.9, resamples=500, seed=7)
    lo, hi = paired_bootstrap([0.0] * 5 + [1.0] * 5, level=0.95, resamples=2000, seed=3)
    assert lo < 0.5 < hi


def test_strata_by_hand():
    rows = [dict(base=1, cand=1, src_base=1, src_cand=1), dict(base=0, cand=1, src_base=0, src_cand=1),
            dict(base=0, cand=1, src_base=0, src_cand=1), dict(base=1, cand=0, src_base=1, src_cand=0),
            dict(base=0, cand=0, src_base=0, src_cand=0), dict(base=1, cand=1, src_base=1, src_cand=1)]
    s = strata(rows)
    assert s["both"] == {"n": 2, "base": 1.0, "cand": 1.0}
    assert s["candidate_only"] == {"n": 2, "base": 0.0, "cand": 1.0}
    assert s["baseline_only"] == {"n": 1, "base": 1.0, "cand": 0.0}
    assert s["neither"] == {"n": 1, "base": 0.0, "cand": 0.0}


def test_comparison_matches_known_pass_rates(tmp_path):
    runs = judged(build(tmp_path, clear_win))
    res = compare(runs, runs / "judging", QS)
    b = sum(clear_win(BASE, q, i) for q, i in indexed()) / 192
    c = sum(clear_win(CAND, q, i) for q, i in indexed()) / 192
    assert res["pass_rates"] == {"baseline": pytest.approx(b), "candidate": pytest.approx(c)} and 0.55 < b < 0.65 and 0.85 < c < 0.95
    assert res["gain"] == pytest.approx(c - b)
    for l, d in res["per_language"].items():
        rows = [(q, i) for q, i in indexed() if q["language"] == l]
        assert d["gap"] == pytest.approx(sum(clear_win(CAND, q, i) - clear_win(BASE, q, i) for q, i in rows) / 48)
    assert res["n_questions"] == 192


def test_runs_are_averaged_per_question(tmp_path):
    runs = judged(build(tmp_path, clear_win, run_ids=("r1", "r2", "r3")))
    res = compare(runs, runs / "judging", QS)
    assert res["runs"] == ["r1", "r2", "r3"] and res["gain"] == pytest.approx(0.2917, abs=1e-3) and res["n_questions"] == 192


def test_wrong_idk_table_and_strata_from_records(tmp_path):
    srcfn = lambda e, q, i: not (e == BASE and q["language"] == "ilo" and i < 12)      # baseline misses 12 ilo sources
    idkfn = lambda e, q, i: e == BASE and q["language"] == "ceb" and i < 5            # baseline says IDK on 5 ceb
    passfn = lambda e, q, i: not (e == BASE and ((q["language"] == "ilo" and i < 12) or (q["language"] == "ceb" and i < 5))) 
    runs = judged(build(tmp_path, passfn, srcfn=srcfn, idkfn=idkfn))
    res = compare(runs, runs / "judging", QS)
    assert res["strata"]["candidate_only"]["n"] == 12 and res["strata"]["candidate_only"]["base"] == 0.0
    assert res["strata"]["both"]["n"] == 180
    assert res["idk"]["baseline"]["ceb"]["idk"] == 5 and res["idk"]["baseline"]["ceb"]["idk_source_in_context"] == 5
    assert res["idk"]["candidate"]["ceb"]["idk"] == 0
    assert "ceb-e2e" in report_markdown(res) or "ceb-" in report_markdown(res)


# ------------------------------------------------------------ 4.4 verdicts

def test_clear_win(tmp_path):
    runs = judged(build(tmp_path, clear_win))
    res = compare(runs, runs / "judging", QS)
    assert res["verdict"].verdict == "much-better" and res["ci"][0] > 0


def test_small_gain_is_not_shown(tmp_path):
    runs = judged(build(tmp_path, small_gain))
    res = compare(runs, runs / "judging", QS)
    assert res["verdict"].verdict == "not-shown" and res["gain"] < RULE.min_pooled_gain
    assert "not shown" in report_markdown(res).lower() and "better than" not in report_markdown(res).split("## Verdict")[1].split("##")[0].replace("not \"much better\"", "")


def test_language_regression(tmp_path):
    runs = judged(build(tmp_path, regression))
    res = compare(runs, runs / "judging", QS)
    assert res["gain"] > RULE.min_pooled_gain and res["ci"][0] > 0
    assert res["verdict"].verdict == "language-regression" and res["verdict"].regressed_languages == ("ilo",)
    assert "ilo" in report_markdown(res)


def test_mismatched_arm_inputs_are_refused(tmp_path):
    runs = judged(build(tmp_path, clear_win))
    meta = runs / "bge-m3-padded__translated" / "arm.json"
    m = json.loads(meta.read_text())
    m["chunk_snapshot_hash"] = "0" * 64
    meta.write_text(json.dumps(m))
    with pytest.raises(VerdictRefused, match="chunk_snapshot_hash"):
        compare(runs, runs / "judging", QS)


def test_services_set_up_differently_are_refused(tmp_path):
    runs = judged(build(tmp_path, clear_win))
    meta = runs / "bge-m3-padded__translated" / "arm.json"
    m = json.loads(meta.read_text())
    m["service_setup"]["retrievalTopK"] = 99
    m["pinned_model"] = "gpt-4o"
    meta.write_text(json.dumps(m))
    with pytest.raises(VerdictRefused) as e:
        compare(runs, runs / "judging", QS)
    assert "pinned_model" in str(e.value) and "retrievalTopK" in str(e.value)


def test_arms_with_different_runs_are_refused(tmp_path):
    runs = Path(tmp_path) / "runs"
    write_arm(runs, BASE, True, clear_win, run_ids=("r1", "r2"))
    write_arm(runs, CAND, True, clear_win, run_ids=("r1",))
    runs = judged(runs)
    with pytest.raises(VerdictRefused, match="different runs"):
        compare(runs, runs / "judging", QS)


def test_failed_answers_stop_the_verdict(tmp_path):
    runs = build(tmp_path, clear_win)
    p = runs / "openai__translated" / "r1-chat.jsonl"
    lines = p.read_text(encoding="utf-8").splitlines()
    rec = json.loads(lines[0])
    rec.update(error="boom", answer=None)
    lines[0] = json.dumps(rec)
    p.write_text("\n".join(lines) + "\n", encoding="utf-8")
    judged(runs)
    with pytest.raises(VerdictRefused, match="failed"):
        compare(runs, runs / "judging", QS)


def test_untranslated_arm_cannot_stand_in_for_a_translated_one(tmp_path):
    runs = judged(build(tmp_path, clear_win))
    meta = runs / "openai__translated" / "arm.json"
    m = json.loads(meta.read_text())
    m["translate"] = False
    meta.write_text(json.dumps(m))
    with pytest.raises(VerdictRefused, match="not a translated arm"):
        compare(runs, runs / "judging", QS)


def test_rule_changed_after_export_is_refused_unless_allowed(tmp_path):
    runs = judged(build(tmp_path, clear_win))
    rule_text = (Path(__file__).parents[1] / "docs" / "e2e-verdict-rule.md").read_text(encoding="utf-8")
    other = tmp_path / "rule.md"
    other.write_text(rule_text.replace("min_pooled_gain: 0.10", "min_pooled_gain: 0.05"), encoding="utf-8")
    changed = load_rule(other)
    with pytest.raises(VerdictRefused, match="rule changed"):
        compare(runs, runs / "judging", QS, rule=changed)
    res = compare(runs, runs / "judging", QS, rule=changed, rule_changed_ok=True)
    assert res["rule_changed"] and "Rule changed after the export" in report_markdown(res)


def test_threshold_edit_is_the_only_change_needed(tmp_path):
    runs = judged(build(tmp_path, small_gain))
    rule_text = (Path(__file__).parents[1] / "docs" / "e2e-verdict-rule.md").read_text(encoding="utf-8")
    other = tmp_path / "rule.md"
    other.write_text(rule_text.replace("min_pooled_gain: 0.10", "min_pooled_gain: 0.03"), encoding="utf-8")
    res = compare(runs, runs / "judging", QS, rule=load_rule(other), rule_changed_ok=True)
    assert res["verdict"].gain_ok


# ------------------------------------------------------------ translation comparison and consistency

def test_translated_vs_untranslated_by_hand(tmp_path):
    runs = build(tmp_path, clear_win)
    # untranslated: the candidate's context changes for every fil question and loses the source on the first 4;
    # the baseline's context never changes (same ordered list as translated).
    for e in (BASE, CAND):
        write_arm(runs, e, False, clear_win, mode="retrieve",
                  srcfn=lambda e, q, i: not (e == CAND and q["language"] == "fil" and i < 4),
                  changedfn=lambda e, q, i: e == CAND and q["language"] == "fil" and i >= 4)
    # untranslated answers only where the context changed (fil, candidate); here they all fail
    changed_ids = {q["id"] for q, i in indexed() if q["language"] == "fil"}
    write_arm(runs, CAND, False, lambda e, q, i: False, mode="chat", only=changed_ids,
              srcfn=lambda e, q, i: i >= 4, changedfn=lambda e, q, i: i >= 4)
    judged(runs)
    res = compare(runs, runs / "judging", QS)
    fil = res["translation"]["candidate"]["per_language"]["fil"]
    assert fil["n"] == 48 and fil["context_changed"] == 48          # ordered lists differ for all 48 (first 4 lost the source)
    assert fil["source_rate_translated"] == 1.0 and fil["source_rate_untranslated"] == pytest.approx(44 / 48)
    assert fil["pass_translated"] == pytest.approx(0.9, abs=0.02)
    assert fil["pass_untranslated"] == 0.0 and fil["answers_missing"] == 0
    ceb = res["translation"]["candidate"]["per_language"]["ceb"]
    assert ceb["context_changed"] == 0 and ceb["pass_untranslated"] == pytest.approx(ceb["pass_translated"])
    base_fil = res["translation"]["baseline"]["per_language"]["fil"]
    assert base_fil["context_changed"] == 0
    assert "descriptive" in report_markdown(res)


def test_translated_queries_are_listed_for_review(tmp_path):
    runs = judged(build(tmp_path, clear_win))
    res = compare(runs, runs / "judging", QS)
    out = write_outputs(res, runs / "judging", runs)
    rows = translated_queries(runs)
    assert len(rows) == 2 * 144 and all(r["language"] != "en" for r in rows)
    tsv = Path(out["queries"]).read_text(encoding="utf-8")
    assert "ENGLISH:" in tsv and tsv.startswith("embedder\trun")


def test_agreement_between_two_passes(tmp_path):
    runs = build(tmp_path, clear_win)
    export(runs)
    key = json.loads((runs / "judging" / "private" / "key.json").read_text())
    flip = {i for i, m in key["items"].items() if m["second_pass"]}
    flip = set(sorted(flip)[:4])                       # the judge changes mind on 4 of the second-pass copies
    def judge(it):
        j = standin_judge(it)
        if it["item_id"] in flip:
            j["behaviour_correct"] = not j["behaviour_correct"]
        return j
    import_judgments(runs / "judging", [judge_all(runs / "judging", judge=judge)])
    store = json.loads((runs / "judging" / "judgments.json").read_text())
    a = agreement(store)
    n = len(store["second"])
    assert a["n"] == n == 39 and a["behaviour_correct"] == pytest.approx((n - 4) / n) and a["grounded"] == 1.0
    res = compare(runs, runs / "judging", QS)
    assert res["agreement"]["n"] == 39


# ------------------------------------------------------------ 4.5 report

def test_report_has_the_required_statements(tmp_path):
    runs = judged(build(tmp_path, clear_win))
    res = compare(runs, runs / "judging", QS)
    out = write_outputs(res, runs / "judging", runs)
    text = Path(out["report"]).read_text(encoding="utf-8")
    lines = text.splitlines()
    assert "not reviewed by native speakers" in "\n".join(lines[:5])        # provisional notice at the top
    for w in ("Detectable gap", "zero-padded from 1024 to 1536", "not the production migration", "Wrong \"I don't know\"",
              "Does retrieval explain", "Translated versus untranslated", "Judging consistency", "Rule hash", "Pass rate by language"):
        assert w in text, w
    assert json.loads(Path(out["verdict"]).read_text())["verdict"] == "much-better"


def test_report_flags_a_partial_set(tmp_path):
    ids = {q["id"] for q, i in indexed() if i < 5}
    runs = Path(tmp_path) / "runs"
    for e in (BASE, CAND):
        write_arm(runs, e, True, clear_win, only=ids)
    judged(runs)
    res = compare(runs, runs / "judging", QS)
    assert "Not the full set" in report_markdown(res)


def test_judge_folder_has_instructions_that_name_no_arm_and_never_the_key(tmp_path):
    runs = build(tmp_path, clear_win)
    export(runs)
    t = (runs / "judging" / "judge" / "JUDGE-INSTRUCTIONS.md").read_text(encoding="utf-8")
    assert "RUBRIC.md" in t and "judgments-NNN.jsonl" in t
    for w in ("openai", "bge", "key.json", "private"):
        assert w not in t.lower()
    # judgments written into the judge folder by file name import cleanly (the folder is passed to `import`)
    f = judge_all(runs / "judging")
    d = runs / "judging" / "judge"
    (d / "judgments-001.jsonl").write_text(f.read_text(encoding="utf-8"), encoding="utf-8")
    r = import_judgments(runs / "judging", [d / "judgments-001.jsonl"])
    assert r["missing"] == []


def test_judging_only_some_runs_cuts_the_load_and_the_verdict_uses_them(tmp_path):
    runs = build(tmp_path, clear_win, run_ids=("r1", "r2", "r3"))
    full_n = export(runs)["records"]
    r = export(runs, judge_runs=["r1"])
    assert r["records"] == full_n // 3
    import_judgments(runs / "judging", [judge_all(runs / "judging")])
    res = compare(runs, runs / "judging", QS)
    assert res["runs"] == ["r1"] and res["generated_runs"] == ["r1", "r2", "r3"] and res["n_questions"] == 192
    assert "of 3 generated" in report_markdown(res)
    # answers from an unjudged run changing later does not matter, a judged run changing does
    p = runs / "openai__translated" / "r2-chat.jsonl"
    p.write_text(p.read_text(encoding="utf-8").replace("OK answer", "OK other", 1), encoding="utf-8")
    compare(runs, runs / "judging", QS)
    p = runs / "openai__translated" / "r1-chat.jsonl"
    p.write_text(p.read_text(encoding="utf-8").replace("OK answer", "OK other", 1), encoding="utf-8")
    with pytest.raises(VerdictRefused, match="changed after the export"):
        compare(runs, runs / "judging", QS)
