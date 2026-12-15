"""Full-run checks and report (task 6.1): both arms share snapshot, questions and setup, nothing is missing,
and the real cost is added up from the measured tokens. Standard library only."""
from __future__ import annotations

from pathlib import Path

from .common import LANGUAGES
from .e2e_cost import NOTICE, Prices, _tok, context_changes, cost, load_arm, measure
from .e2e_run import read_records

RUNS = ("r1", "r2", "r3")


def changed_non_english(translated_chat: dict[str, dict], untranslated_retrieve: dict[str, dict]) -> list[str]:
    """Non-English questions whose ordered retrieved list differs without translation (the ones that get untranslated answers)."""
    ch = context_changes(translated_chat, untranslated_retrieve)["changed"]
    return sorted(q for q in ch if translated_chat[q]["language"] != "en")


def _chat(arm: dict, run: str) -> dict:
    return arm["runs"].get((run, "chat"), {})


def full_check(runs_dir: Path, questions: dict, embedders=("openai", "bge-m3-padded"), runs=RUNS, model="gpt-4o-mini") -> dict:
    """Return {'problems': [...], 'summary': {...}}. Problems stop the judging step; they never change a record."""
    problems, summary = [], {}
    qids = sorted(q["id"] for q in questions["questions"])
    arms = {e: load_arm(runs_dir, f"{e}__translated") for e in embedders}
    unt = {e: load_arm(runs_dir, f"{e}__untranslated") for e in embedders}
    metas = {e: arms[e]["meta"] for e in embedders}
    for e in embedders:
        m = metas[e]
        if not m:
            problems.append(f"{e}: translated arm has no arm.json")
            continue
        if m.get("question_set_hash") != questions["content_hash"]:
            problems.append(f"{e}: translated arm ran a different question set")
        if m.get("pinned_model") != model:
            problems.append(f"{e}: pinned model is {m.get('pinned_model')!r}, expected {model!r}")
        for run in runs:
            recs = _chat(arms[e], run)
            missing = [q for q in qids if q not in recs]
            errors = [q for q, r in recs.items() if r.get("error")]
            if missing:
                problems.append(f"{e} {run}: {len(missing)} question(s) have no answer yet (first: {missing[0]})")
            if errors:
                problems.append(f"{e} {run}: {len(errors)} failed record(s) (first: {errors[0]})")
            odd = sorted({r.get("model") for r in recs.values() if not r.get("error")} - {model})
            if odd:
                problems.append(f"{e} {run}: answered by {odd}, not the pinned {model}")
            bad_hash = [q for q, r in recs.items() if r.get("chunk_snapshot_hash") != questions["chunk_snapshot_hash"]]
            if bad_hash:
                problems.append(f"{e} {run}: {len(bad_hash)} record(s) made on another chunk snapshot")
        ret = next((r for (run, mode), r in sorted(unt[e]["runs"].items()) if mode == "retrieve"), {})
        miss_ret = [q for q in qids if q not in ret or ret[q].get("error")]
        if miss_ret:
            problems.append(f"{e}: untranslated retrieval is missing for {len(miss_ret)} question(s) (first: {miss_ret[0]})")
        else:
            need = changed_non_english(_chat(arms[e], runs[0]), ret) if _chat(arms[e], runs[0]) else []
            for run in runs:
                have = {q for q, r in _chat(unt[e], run).items() if not r.get("error")}
                gap = [q for q in need if q not in have]
                if gap:
                    problems.append(f"{e} {run}: {len(gap)} untranslated answer(s) missing where the context changed (first: {gap[0]})")
            summary[e] = {"changed_non_english": len(need)}
    if len(embedders) == 2 and all(metas.values()):
        a, b = (metas[e] for e in embedders)
        for k in ("chunk_snapshot_hash", "question_set_hash", "pinned_model", "questions_in_run"):
            if a.get(k) != b.get(k):
                problems.append(f"the two translated arms disagree on {k}: {a.get(k)!r} vs {b.get(k)!r}")
        sa, sb = a.get("service_setup") or {}, b.get("service_setup") or {}
        for k in sorted(set(sa) | set(sb)):
            if k != "embeddingModel" and sa.get(k) != sb.get(k):
                problems.append(f"the services were set up differently: {k} is {sa.get(k)!r} vs {sb.get(k)!r}")
        q0 = [set(_chat(arms[e], runs[0])) for e in embedders]
        if q0[0] != q0[1]:
            problems.append("the two translated arms answered different question lists")
    return {"problems": problems, "summary": summary}


def actual_cost(runs_dir: Path, prices: Prices, embedders=("openai", "bge-m3-padded")) -> dict:
    """Cost of the answer and translation calls that were really made (every chat record, any arm and run)."""
    out = {}
    for e in embedders:
        for kind in ("translated", "untranslated"):
            arm = load_arm(runs_dir, f"{e}__{kind}")
            p_in = p_out = n = 0
            for (run, mode), recs in arm["runs"].items():
                if mode != "chat":
                    continue
                for r in recs.values():
                    if r.get("error"):
                        continue
                    n += 1
                    for u in (r.get("token_usage"), r.get("translation_usage")):
                        a, b = _tok(u)
                        p_in += a
                        p_out += b
            out[f"{e}__{kind}"] = {"records": n, "input_tokens": p_in, "output_tokens": p_out, "usd": cost(p_in, p_out, prices)}
    out["total_usd"] = sum(v["usd"] for v in out.values() if isinstance(v, dict))
    return out


def report_markdown(runs_dir: Path, questions: dict, *, prices: Prices = Prices(), embedders=("openai", "bge-m3-padded"), runs=RUNS) -> str:
    chk = full_check(runs_dir, questions, embedders, runs)
    cst = actual_cost(runs_dir, prices, embedders)
    L = ["# End-to-end full run report", "", f"> {NOTICE}", "",
         f"Questions: {len(questions['questions'])} ({questions['per_language']} per language), runs per translated arm: {len(runs)}. "
         f"Prices used: {prices.input_per_million} USD per million input tokens, {prices.output_per_million} USD per million output tokens"
         + (" (ASSUMED defaults)." if prices.assumed else "."), "", "## Checks", ""]
    if chk["problems"]:
        L += ["**Not ready for judging:**", ""] + [f"- {p}" for p in chk["problems"]] + ["", "Run the same command again; it continues where it stopped."]
    else:
        L += ["Both arms share the chunk snapshot, question set, pinned model and service setup; every question has an answer in every run; no record failed."]
    L += ["", "## Health per arm and run", "", "| Arm | Run | Records | Errors | I don't know | Degraded | Source chunk in context | Models |", "|---|---|---|---|---|---|---|---|"]
    for e in embedders:
        for kind in ("translated", "untranslated"):
            arm = load_arm(runs_dir, f"{e}__{kind}")
            for (run, mode), recs in sorted(arm["runs"].items()):
                if mode != "chat":
                    continue
                m = measure(recs)
                L.append(f"| {e} {kind} | {run} | {m['n']} | {m['errors']} | {m['idk']} | {m['degraded']} | {m['source_in_context']}/{m['ok']} | {', '.join(m['models'])} |")
    L += ["", "## Untranslated answers generated (non-English questions where the retrieved context changed)", "",
          "| Embedder | Changed questions |", "|---|---|"]
    for e, s in chk["summary"].items():
        L.append(f"| {e} | {s['changed_non_english']} |")
    L += ["", "## Cost of the answer and translation calls", "", "| Arm | Records | Input tokens | Output tokens | USD |", "|---|---|---|---|---|"]
    for k, v in cst.items():
        if isinstance(v, dict):
            L.append(f"| {k} | {v['records']} | {v['input_tokens']} | {v['output_tokens']} | {v['usd']:.3f} |")
    L += ["", f"**Total: {cst['total_usd']:.2f} USD** (embedding calls and judging are not included; judging is done offline).", "",
          "Next: export for judging with `python scripts/e2e_judge.py export --runs <runs>`." if not chk["problems"] else "Fix the checks above first."]
    return "\n".join(L) + "\n"
