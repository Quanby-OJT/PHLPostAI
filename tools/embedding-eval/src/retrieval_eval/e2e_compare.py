"""Paired comparison, strata, refusals, translation comparison and the verdict step (tasks 4.3 to 4.5).

Unit of analysis is the question: for each embedder a question's pass rate is the mean over its runs, and
the two embedders are compared question by question. The verdict itself is decided by verdict_rule.apply_rule,
which reads every threshold from docs/e2e-verdict-rule.md. Only the translated arms enter the verdict; the
translated-versus-untranslated comparison is descriptive.
"""
from __future__ import annotations

import json
import random
from collections import defaultdict
from pathlib import Path

from .common import DATA_DIR, LANGUAGES, load_json
from .e2e_cost import NOTICE, context_changes, load_arm
from .e2e_judge import FIELDS, JudgeError, agreement, collect_chat_records, load_judging, passes, answer_sha
from .langid import agreement_markdown, agreement_with_judge, confirm_from_observed, load_config
from .verdict_rule import VerdictRule, apply_rule, load_rule

RULE_ARMS = {"bge-m3-padded-1536": "bge-m3-padded", "openai-text-embedding-3-large": "openai"}
PADDED_NOTE = "The bge-m3 arm used vectors zero-padded from 1024 to 1536 dimensions. This is not the production migration."
NON_EN = tuple(l for l in LANGUAGES if l != "en")


class VerdictRefused(RuntimeError):
    """The inputs do not allow a verdict; the message says why."""


def mean(xs):
    xs = list(xs)
    return sum(xs) / len(xs) if xs else float("nan")


# ---------------------------------------------------------------- statistics

def paired_bootstrap(diffs: list[float], *, level: float, resamples: int, seed: int) -> tuple[float, float]:
    """Percentile interval of the mean of per-question differences, resampling questions."""
    n = len(diffs)
    if not n:
        raise ValueError("no questions to compare")
    rng = random.Random(seed)
    means = sorted(sum(diffs[rng.randrange(n)] for _ in range(n)) / n for _ in range(resamples))
    lo = means[int((1 - level) / 2 * resamples)]
    hi = means[min(resamples - 1, int((1 + level) / 2 * resamples) - 1)]
    return lo, hi


def pooled_and_language(rows: list[dict]) -> tuple[float, dict[str, float]]:
    """rows: {language, base, cand} per question (pass rates). Gap = candidate minus baseline."""
    gain = mean(r["cand"] - r["base"] for r in rows)
    gaps = {l: mean(r["cand"] - r["base"] for r in rows if r["language"] == l) for l in LANGUAGES
            if any(r["language"] == l for r in rows)}
    return gain, gaps


def strata(rows: list[dict]) -> dict:
    """Split questions by which arm had the source chunk in context (rows: src_base, src_cand as 0..1)."""
    def kind(r):
        b, c = r["src_base"] >= 0.5, r["src_cand"] >= 0.5
        return "both" if b and c else "neither" if not b and not c else "baseline_only" if b else "candidate_only"
    out = {k: {"n": 0, "base": [], "cand": []} for k in ("candidate_only", "baseline_only", "both", "neither")}
    for r in rows:
        s = out[kind(r)]
        s["n"] += 1
        s["base"].append(r["base"])
        s["cand"].append(r["cand"])
    return {k: {"n": v["n"], "base": mean(v["base"]) if v["n"] else None, "cand": mean(v["cand"]) if v["n"] else None}
            for k, v in out.items()}


# ---------------------------------------------------------------- inputs

def _check_arms(rule: VerdictRule, arms: dict[str, dict], questions: dict) -> list[str]:
    """Return the reasons the two translated arms cannot be compared (empty when they can)."""
    probs = []
    keys = ("chunk_snapshot_hash", "question_set_hash", "pinned_model", "questions_in_run")
    a, b = (arms[k]["meta"] for k in ("baseline", "candidate"))
    for k in keys:
        if a.get(k) != b.get(k):
            probs.append(f"the arms disagree on {k}: {a.get(k)!r} vs {b.get(k)!r}")
    for k, m in (("baseline", a), ("candidate", b)):
        if not m.get("translate"):
            probs.append(f"the {k} arm is not a translated arm")
        if m.get("question_set_hash") != questions["content_hash"]:
            probs.append(f"the {k} arm was run on a different question set than {questions['content_hash'][:12]}")
        if m.get("chunk_snapshot_hash") != questions["chunk_snapshot_hash"]:
            probs.append(f"the {k} arm was run on a different chunk snapshot")
    sa, sb = (arms[k]["meta"].get("service_setup") for k in ("baseline", "candidate"))
    if isinstance(sa, dict) and isinstance(sb, dict):
        for k in sorted(set(sa) | set(sb)):
            if k in ("embeddingModel", "embedding_model"):
                continue
            if sa.get(k) != sb.get(k):
                probs.append(f"the services were set up differently: {k} is {sa.get(k)!r} vs {sb.get(k)!r}")
    runs_a = sorted(r for r, m in arms["baseline"]["runs"] if m == "chat")
    runs_b = sorted(r for r, m in arms["candidate"]["runs"] if m == "chat")
    if runs_a != runs_b:
        probs.append(f"the arms have different runs: {runs_a} vs {runs_b}")
    if not runs_a:
        probs.append("no chat runs found")
    return probs


def _per_question(arm: dict, runs: list[str], judged: dict[str, dict]) -> dict[str, dict]:
    out = {}
    for run in runs:
        for qid, r in arm["runs"][(run, "chat")].items():
            d = out.setdefault(qid, {"pass": [], "src": [], "idk": [], "language": r["language"]})
            d["pass"].append(1.0 if passes(judged[r["record_id"]]) else 0.0)
            d["src"].append(1.0 if r.get("source_in_context") else 0.0)
            d["idk"].append(bool(r.get("is_idk")))
    return out


def translated_queries(runs_dir: Path) -> list[dict]:
    """Original and translated query for every translated non-English record, for review."""
    rows = []
    for rid, r in sorted(collect_chat_records(runs_dir).items()):
        if r.get("translate") and r.get("translation_applied"):
            rows.append({"embedder": r["embedder"], "run": r["run_id"], "question_id": r["question_id"],
                         "language": r["language"], "question": r["question"], "retrieval_query": r.get("retrieval_query")})
    return rows


# ---------------------------------------------------------------- the comparison

def compare(runs_dir: Path, judging_dir: Path, questions: dict, *, rule: VerdictRule | None = None,
            rule_changed_ok: bool = False, langid_dir: Path | None = None) -> dict:
    rule = rule or load_rule()
    if rule.candidate not in RULE_ARMS or rule.baseline not in RULE_ARMS:
        raise VerdictRefused(f"the rule names arms this code does not know: {rule.candidate}, {rule.baseline}")
    cand_e, base_e = RULE_ARMS[rule.candidate], RULE_ARMS[rule.baseline]
    key, store = load_judging(judging_dir)
    if key["rule_hash"] != rule.rule_hash and not rule_changed_ok:
        raise VerdictRefused("the verdict rule changed after the export was made (rule hash differs). The rule must "
                             "be fixed before the full run; restore it, or pass --rule-changed-ok and the report will say so")
    if key["question_set_hash"] != questions["content_hash"]:
        raise VerdictRefused("the export was made for a different question set")
    jr = key.get("judge_runs")
    records = {k: r for k, r in collect_chat_records(runs_dir).items() if jr is None or r["run_id"] in jr}
    # the export must cover exactly the records that exist now, unchanged
    exported = {m["record_id"]: m for m in key["items"].values()}
    stale = sorted(r for r in records if not records[r].get("error") and r not in exported)
    changed = sorted(r for r, m in exported.items() if r not in records or answer_sha(records[r]) != m["answer_sha"])
    if stale or changed:
        raise VerdictRefused("the answer records changed after the export (new: %s; changed or gone: %s); export again"
                             % (stale[:5] or "none", changed[:5] or "none"))
    missing = sorted(i for i, m in key["items"].items() if m["record_id"] not in store["second" if m["second_pass"] else "primary"])
    if missing:
        raise VerdictRefused(f"{len(missing)} exported item(s) have no judgment: " + ", ".join(missing[:20])
                             + (" ..." if len(missing) > 20 else ""))
    arms = {"baseline": load_arm(runs_dir, f"{base_e}__translated"), "candidate": load_arm(runs_dir, f"{cand_e}__translated")}
    for k, a in arms.items():
        if not a["meta"]:
            raise VerdictRefused(f"the {k} translated arm has no arm.json in {runs_dir}")
    probs = _check_arms(rule, arms, questions)
    runs = sorted(r for r, m in arms["baseline"]["runs"] if m == "chat")
    all_runs = runs
    if jr:
        runs = [r for r in runs if r in jr]
        if not runs:
            raise VerdictRefused(f"none of the judged runs {jr} exist in the arms")
    errors = [r["record_id"] for a in arms.values() for (run, m), recs in a["runs"].items() if m == "chat"
              for r in recs.values() if r.get("error")]
    if errors:
        probs.append(f"{len(errors)} answer record(s) failed (for example {errors[0]}); re-run them before a verdict")
    if probs:
        raise VerdictRefused("the translated arms cannot be compared:\n  " + "\n  ".join(probs))
    judged = store["primary"]
    pq = {k: _per_question(a, runs, judged) for k, a in arms.items()}
    if set(pq["baseline"]) != set(pq["candidate"]):
        raise VerdictRefused("the arms answered different question lists: "
                             f"{sorted(set(pq['baseline']) ^ set(pq['candidate']))[:5]}")
    for k in pq:
        short = [q for q, d in pq[k].items() if len(d["pass"]) != len(runs)]
        if short:
            raise VerdictRefused(f"the {k} arm lacks some runs for {short[:5]}")
    qids = sorted(pq["baseline"])
    rows = [{"qid": q, "language": pq["baseline"][q]["language"], "base": mean(pq["baseline"][q]["pass"]),
             "cand": mean(pq["candidate"][q]["pass"]), "src_base": mean(pq["baseline"][q]["src"]),
             "src_cand": mean(pq["candidate"][q]["src"])} for q in qids]
    gain, gaps = pooled_and_language(rows)
    lo, hi = paired_bootstrap([r["cand"] - r["base"] for r in rows], level=rule.ci_level,
                              resamples=rule.ci_resamples, seed=rule.ci_seed)
    result = apply_rule(rule, gain, lo, hi, gaps)
    per_lang = {}
    for l in LANGUAGES:
        rs = [r for r in rows if r["language"] == l]
        if rs:
            per_lang[l] = {"n": len(rs), "base": mean(r["base"] for r in rs), "cand": mean(r["cand"] for r in rs), "gap": gaps[l]}
    expected_n = questions["per_language"] * len(LANGUAGES)
    out = {
        "rule": rule, "rule_changed": key["rule_hash"] != rule.rule_hash, "verdict": result, "gain": gain, "ci": (lo, hi),
        "n_questions": len(rows), "expected_questions": expected_n, "runs": runs,
        "pass_rates": {"baseline": mean(r["base"] for r in rows), "candidate": mean(r["cand"] for r in rows)},
        "per_language": per_lang, "strata": strata(rows),
        "idk": _idk_table(pq, arms, runs, judged), "agreement": agreement(store),
        "second_pass_share": key["second_pass_items"] / key["records"],
        "fields": {k: {f: mean(1.0 if judged[r["record_id"]][f] else 0.0 for run in runs
                        for r in arms[k]["runs"][(run, "chat")].values()) for f in FIELDS} for k in arms},
        "translation": _translation(runs_dir, arms, judged, questions, base_e, cand_e, jr), "judged_runs": jr, "generated_runs": all_runs,
        "arm_meta": {k: a["meta"] for k, a in arms.items()}, "key_fingerprint": None,
        "langcheck": _langcheck(judging_dir, judged, langid_dir),
    }
    return out


def _langcheck(judging_dir: Path, judged: dict, langid_dir: Path | None) -> dict | None:
    """GlotLID agreement with the judge, when `e2e_langid.py replies` has been run (reported, never gating)."""
    f = Path(judging_dir) / "langcheck.json"
    if not f.exists():
        return None
    lc = load_json(f)
    obs = Path(langid_dir or DATA_DIR / "langid") / "observed-labels.json"
    mapping_ok = confirm_from_observed(load_json(obs), load_config())["ok"] if obs.exists() else None
    checks = {r: c for r, c in lc["records"].items() if r in judged}
    return {"agreement": agreement_with_judge(checks, judged), "mapping_ok": mapping_ok, "model": lc.get("model"),
            "records": len(lc["records"]), "matched": len(checks)}


def _idk_table(pq, arms, runs, judged) -> dict:
    """Per arm and language: answers that were "I don't know", split by whether the source chunk was in context."""
    out = {}
    for k, a in arms.items():
        per = {}
        for run in runs:
            for qid, r in a["runs"][(run, "chat")].items():
                d = per.setdefault(r["language"], {"records": 0, "idk": 0, "idk_source_in_context": 0, "ids": []})
                d["records"] += 1
                if r.get("is_idk"):
                    d["idk"] += 1
                    if r.get("source_in_context"):
                        d["idk_source_in_context"] += 1
                        d["ids"].append(r["record_id"].split(":", 1)[1])
        out[k] = per
    return out


def _translation(runs_dir, arms, judged, questions, base_e, cand_e, jr=None) -> dict:
    """Descriptive: translated vs untranslated, non-English questions only, per embedder and language."""
    out = {}
    for label, emb in (("baseline", base_e), ("candidate", cand_e)):
        tr, un = arms[label], load_arm(runs_dir, f"{emb}__untranslated")
        ret = next((recs for (run, m), recs in sorted(un["runs"].items()) if m == "retrieve"), {})
        chat_runs = {run: recs for (run, m), recs in un["runs"].items() if m == "chat" and (jr is None or run in jr)}
        first_tr = next(recs for (run, m), recs in sorted(tr["runs"].items()) if m == "chat")
        ch = context_changes(first_tr, ret) if ret else {"changed": [], "same": []}
        changed = set(ch["changed"])
        per = {}
        for lang in NON_EN:
            qs = sorted(q for q, r in first_tr.items() if r["language"] == lang)
            if not qs or not all(q in ret and not ret[q].get("error") for q in qs):
                per[lang] = None
                continue
            tr_pass = {q: mean(1.0 if passes(judged[a["runs"][(run, "chat")][q]["record_id"]]) else 0.0
                               for run in sorted(r for r, m in tr["runs"] if m == "chat" and (jr is None or r in jr)))
                       for a in (tr,) for q in qs}
            un_pass, missing = {}, []
            for q in qs:
                got = [judged[recs[q]["record_id"]] for recs in chat_runs.values() if q in recs and not recs[q].get("error")
                       and recs[q]["record_id"] in judged]
                if q in changed:
                    if got:
                        un_pass[q] = mean(1.0 if passes(j) else 0.0 for j in got)
                    else:
                        missing.append(q)
                else:
                    un_pass[q] = tr_pass[q]      # same ordered context: the translated answer stands for the untranslated one
            use = [q for q in qs if q in un_pass]
            per[lang] = {
                "n": len(qs), "context_changed": sum(q in changed for q in qs),
                "source_rate_translated": mean(1.0 if first_tr[q]["source_in_context"] else 0.0 for q in qs),
                "source_rate_untranslated": mean(1.0 if ret[q]["source_in_context"] else 0.0 for q in qs),
                "pass_translated": mean(tr_pass[q] for q in use) if use else None,
                "pass_untranslated": mean(un_pass[q] for q in use) if use else None,
                "answers_missing": len(missing), "judged_untranslated": sum(q in changed and q in un_pass for q in qs),
            }
        out[label] = {"embedder": emb, "per_language": per}
    return out


# ---------------------------------------------------------------- report

def _pct(x):
    return "n/a" if x is None or x != x else f"{100 * x:.1f}%"


def _sg(x):
    return f"{x:+.3f}"


def report_markdown(res: dict) -> str:
    rule: VerdictRule = res["rule"]
    v = res["verdict"]
    lo, hi = res["ci"]
    cand, base = rule.candidate, rule.baseline
    L = ["# End-to-end embedder comparison", "", f"> {NOTICE}", ""]
    if res["n_questions"] != res["expected_questions"]:
        L += [f"> **Not the full set:** {res['n_questions']} questions were compared, the plan is {res['expected_questions']}. "
              "Do not read this as the verdict.", ""]
    if res["rule_changed"]:
        L += ["> **Rule changed after the export.** The verdict rule differs from the one registered at export time.", ""]
    L += ["## Verdict", ""]
    if v.verdict == "much-better":
        L.append(f"**{cand} is much better than {base} on this data** (provisional: unreviewed questions, one provider, one corpus).")
    elif v.verdict == "language-regression":
        L.append(f"**Not \"much better\": {', '.join(v.regressed_languages)} is worse for {cand} by more than "
                 f"{rule.max_language_drop:.2f}.** The pooled gain and interval otherwise meet the rule.")
    else:
        L.append("**A difference is not shown on this data.** Neither embedder is called better. "
                 "\"Not shown\" does not mean \"equal\".")
    L += ["", "| | Value |", "|---|---|",
          f"| Pass rate, {base} | {_pct(res['pass_rates']['baseline'])} |",
          f"| Pass rate, {cand} | {_pct(res['pass_rates']['candidate'])} |",
          f"| Pooled gain (candidate minus baseline) | {_sg(res['gain'])} (needs at least {rule.min_pooled_gain:.2f}) |",
          f"| Paired interval ({rule.ci_level:.0%}, {rule.ci_resamples} resamples, seed {rule.ci_seed}) | [{_sg(lo)}, {_sg(hi)}] (lower bound must be above 0) |",
          f"| Largest allowed drop in one language | {rule.max_language_drop:.2f} |",
          f"| Questions x runs judged | {res['n_questions']} x {len(res['runs'])}" + (f" (of {len(res['generated_runs'])} generated)" if res.get("judged_runs") else "") + " |"]
    if v.reasons:
        L += ["", "Reasons: " + "; ".join(v.reasons) + "."]
    half = (hi - lo) / 2
    L += ["", f"**Detectable gap.** On these questions the interval is about ±{half:.3f} wide, so a gap smaller than roughly "
          f"{half:.2f} cannot be told from zero. The bar of {rule.min_pooled_gain:.2f} is a chosen practical threshold, not a measured one.",
          "", "## Pass rate by language", "", f"| Language | Questions | {base} | {cand} | Gap | Worse than allowed |", "|---|---|---|---|---|---|"]
    for l, d in res["per_language"].items():
        L.append(f"| {l} | {d['n']} | {_pct(d['base'])} | {_pct(d['cand'])} | {_sg(d['gap'])} | {'yes' if l in v.regressed_languages else 'no'} |")
    L += ["", "Share of answers passing each check:", "", "| Arm | Grounded | Behaviour correct | Language correct |", "|---|---|---|---|"]
    for k, name in (("baseline", base), ("candidate", cand)):
        f = res["fields"][k]
        L.append(f"| {name} | {_pct(f['grounded'])} | {_pct(f['behaviour_correct'])} | {_pct(f['language_correct'])} |")
    L += ["", "## Does retrieval explain the difference?", "",
          "Questions split by which arm had the source chunk in the context it was given (in at least half of the runs). Reported, not part of the rule.", "",
          f"| Source chunk retrieved by | Questions | Pass rate {base} | Pass rate {cand} |", "|---|---|---|---|"]
    names = {"candidate_only": f"{cand} only", "baseline_only": f"{base} only", "both": "both", "neither": "neither"}
    for k in ("candidate_only", "baseline_only", "both", "neither"):
        s = res["strata"][k]
        L.append(f"| {names[k]} | {s['n']} | {_pct(s['base'])} | {_pct(s['cand'])} |")
    L += ["", "## Wrong \"I don't know\"", "",
          "Answers that said \"I don't know\" (every question in this set can be answered from the corpus). "
          "\"With source\" counts those where the source chunk was in the context.", "",
          "| Arm | Language | Answers | I don't know | With source in context |", "|---|---|---|---|---|"]
    for k, name in (("baseline", base), ("candidate", cand)):
        for l in LANGUAGES:
            d = res["idk"][k].get(l)
            if d:
                L.append(f"| {name} | {l} | {d['records']} | {d['idk']} | {d['idk_source_in_context']} |")
    listed = [(name, i) for k, name in (("baseline", base), ("candidate", cand)) for l in LANGUAGES
              for i in (res["idk"][k].get(l) or {"ids": []})["ids"]]
    if listed:
        L += ["", "Records with a wrong refusal although the source chunk was available: " + ", ".join(f"{n}: {i}" for n, i in listed[:40])
              + (" ..." if len(listed) > 40 else "")]
    L += ["", "## Translated versus untranslated query (descriptive, not part of the verdict)", "",
          "Non-English questions only. Retrieval is measured for all of them. An untranslated answer is generated and judged only "
          "where the retrieved context differs from the translated run; where it does not differ, the translated answer's result is used. Pass rates cover only the questions that have an untranslated result, "
          "so both pass columns use the same questions.", "",
          "| Embedder | Language | Questions | Context changed | Source retrieved (translated) | Source retrieved (untranslated) | Pass (translated) | Pass (untranslated) | Untranslated answers missing |",
          "|---|---|---|---|---|---|---|---|---|"]
    for k in ("baseline", "candidate"):
        t = res["translation"][k]
        for l in NON_EN:
            d = t["per_language"].get(l)
            if d is None:
                L.append(f"| {t['embedder']} | {l} | no retrieval-only run | | | | | | |")
            else:
                L.append(f"| {t['embedder']} | {l} | {d['n']} | {d['context_changed']} | {_pct(d['source_rate_translated'])} | "
                         f"{_pct(d['source_rate_untranslated'])} | {_pct(d['pass_translated'])} | {_pct(d['pass_untranslated'])} | {d['answers_missing']} |")
    a = res["agreement"]
    L += ["", "## Judging consistency", ""]
    if a["n"]:
        L.append(f"{a['n']} records ({_pct(res['second_pass_share'])} of all) were judged twice. The two passes agree on pass/fail for "
                 f"{_pct(a['pass'])}; per field: grounded {_pct(a['grounded'])}, behaviour {_pct(a['behaviour_correct'])}, "
                 f"language {_pct(a['language_correct'])}. Mean score gap {a['mean_score_gap']:.2f}.")
    else:
        L.append("No record was judged twice, so judging consistency is unknown.")
    lc = res.get("langcheck")
    L += [""]
    if lc is None:
        L += ["## Language check (GlotLID) against the judge", "", "Not run: no `langcheck.json` next to the judgments (run `scripts/e2e_langid.py replies`)."]
    else:
        L += [agreement_markdown(lc["agreement"], mapping_ok=lc["mapping_ok"]).rstrip()]
        if lc["mapping_ok"] is None:
            L += ["", "The label mapping check (`map-check`) has not been recorded, so the mapping is unconfirmed."]
        L += ["", f"GlotLID model: {lc['model']}. Records checked: {lc['matched']} of {lc['records']} matched to judgments."]
    L += ["", "## Notes", "", f"- {PADDED_NOTE}",
          "- Judging was done offline by Claude, blind to the embedder; the same judge read the reference answers, so judge and "
          "question writer share blind spots.",
          f"- Rule hash `{rule.rule_hash[:12]}` from `docs/{Path(rule.source).name}`; pass means {rule.pass_definition}.",
          f"- Arms compared: {base} vs {cand}, same chunk snapshot `{res['arm_meta']['baseline']['chunk_snapshot_hash'][:12]}` "
          f"and question set `{res['arm_meta']['baseline']['question_set_hash'][:12]}`, model {res['arm_meta']['baseline'].get('pinned_model')}."]
    return "\n".join(L) + "\n"


def write_outputs(res: dict, out_dir: Path, runs_dir: Path) -> dict:
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    rep = out_dir / "report.md"
    rep.write_text(report_markdown(res), encoding="utf-8")
    tq = out_dir / "translated-queries.tsv"
    rows = translated_queries(runs_dir)
    tq.write_text("embedder\trun\tquestion_id\tlanguage\tquestion\tretrieval_query\n" + "".join(
        "\t".join(str(r[k]).replace("\t", " ").replace("\n", " ") for k in
                  ("embedder", "run", "question_id", "language", "question", "retrieval_query")) + "\n" for r in rows), encoding="utf-8")
    v = res["verdict"]
    (out_dir / "verdict.json").write_text(json.dumps({
        "verdict": v.verdict, "gain": res["gain"], "ci": list(res["ci"]), "regressed_languages": list(v.regressed_languages),
        "reasons": list(v.reasons), "n_questions": res["n_questions"], "rule_hash": res["rule"].rule_hash,
        "rule_changed_after_export": res["rule_changed"]}, indent=2) + "\n", encoding="utf-8")
    return {"report": str(rep), "queries": str(tq), "verdict": str(out_dir / "verdict.json")}
