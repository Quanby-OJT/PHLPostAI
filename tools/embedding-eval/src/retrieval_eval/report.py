"""Comparison report (tasks 4.1 to 4.3) and reproducibility check (task 4.2).

Everything is computed from the saved rankings and the dataset, so the report and the
results file cannot disagree. Scores always carry the number of questions behind them.
"""
from __future__ import annotations

import numpy as np

from .common import LANGUAGES, USE_CASES
from .dataset_report import is_provisional, status_markdown
from .metrics import METRIC_KEYS, question_metrics

KS = (5, 10)
TIE_ALPHA_BOOT = 2000          # bootstrap resamples for the tie test
METHOD_LABELS = {
    "dense": "embedder alone",
    "dense+bm25": "+ BM25 (RRF)",
    "dense+pg-english": "+ Postgres english (RRF)",
    "dense+pg-simple": "+ Postgres simple (RRF)",
}
KEYWORD_LABELS = {"bm25": "keyword: BM25", "pg-english": "keyword: Postgres english (repo's)",
                  "pg-simple": "keyword: Postgres simple"}
TOL_DEFAULT = 0.005


def window_warning(window: int | None, n_chunks: int | None) -> str | None:
    """Warn when the rerank window covers more than half the corpus (add-reranker-eval task 1.3).

    A reranker can only reorder the window it is given. When the window holds most of the
    corpus, the first stage has barely filtered anything and Hit@window is near 1 for every
    method, so reranking gains are likely understated. `results["rerank_window"]` carries the
    window; the rerank stage (task 2.2) sets it.
    """
    if not window or not n_chunks or window * 2 <= n_chunks:
        return None
    return (f"> **WARNING.** The rerank window of {window} covers {min(window / n_chunks, 1):.0%} of the "
            f"{n_chunks}-chunk corpus, more than half. Reranking gains are likely understated: use a larger "
            "corpus (chunk snapshot 2 adds distractors) or a smaller window.\n")


# ---------------------------------------------------------------- building blocks
def method_rows(results: dict) -> list[tuple[str, str, dict[str, list[str]]]]:
    """(label, kind, rankings) for every scored method. kind is 'embedder', 'fused' or 'keyword'."""
    rows = []
    for cand, methods in results.get("rankings", {}).items():
        for m, rk in methods.items():
            rows.append((f"{cand} {METHOD_LABELS.get(m, m)}", "embedder" if m == "dense" else "fused", rk))
    for m, rk in results.get("keyword_rankings", {}).items():
        rows.append((KEYWORD_LABELS.get(m, f"keyword: {m}"), "keyword", rk))
    return rows


def slices(questions: list[dict]) -> dict[str, dict[str, list[dict]]]:
    """Section name -> slice label -> questions."""
    out: dict[str, dict[str, list[dict]]] = {"Overall": {"all questions": list(questions)}}
    out["Per language"] = {l: [q for q in questions if q["language"] == l] for l in LANGUAGES}
    out["Per use case"] = {u: [q for q in questions if q["use_case"] == u] for u in USE_CASES}
    pairs: dict[str, list[dict]] = {}
    for q in questions:
        for cl in sorted(set(q["chunk_languages"])):
            pairs.setdefault(f"{q['language']}→{cl}", []).append(q)
    out["Per question→chunk language pair"] = dict(sorted(pairs.items()))
    return out


def scores(rankings: dict[str, list[str]], qs: list[dict], ks=KS) -> dict:
    out = {"n": len(qs)}
    for k in ks:
        rows = [question_metrics(rankings[q["id"]], q["expected_chunk_ids"], k) for q in qs]
        for key in METRIC_KEYS:
            out[(key, k)] = sum(r[key] for r in rows) / len(rows) if rows else float("nan")
    return out


def _fmt(x) -> str:
    return "n/a" if x != x else f"{x:.3f}"


def table(rows: list[tuple[str, dict]], ks=KS) -> str:
    head = ["Method", "n"] + [f"{name}@{k}" for k in ks for name in ("Hit", "MRR", "P", "R")]
    lines = ["| " + " | ".join(head) + " |", "|" + "---|" * len(head)]
    for label, sc in rows:
        cells = [label, str(sc["n"])] + [_fmt(sc[(key, k)]) for k in ks for key in ("hit", "mrr", "precision", "recall")]
        lines.append("| " + " | ".join(cells) + " |")
    return "\n".join(lines)


def _rr(rankings, qs, k=10) -> np.ndarray:
    return np.array([question_metrics(rankings[q["id"]], q["expected_chunk_ids"], k)["mrr"] for q in qs])


def paired_ci(a: np.ndarray, b: np.ndarray, n_boot: int = TIE_ALPHA_BOOT, seed: int = 0) -> tuple[float, float]:
    """95% bootstrap interval of mean(a - b) over the same questions (deterministic)."""
    d = a - b
    if len(d) == 0:
        return (float("nan"), float("nan"))
    rng = np.random.default_rng(seed)
    means = d[rng.integers(0, len(d), size=(n_boot, len(d)))].mean(axis=1)
    return float(np.percentile(means, 2.5)), float(np.percentile(means, 97.5))


def ranking_with_ties(candidates: dict[str, dict[str, list[str]]], qs: list[dict], k: int = 10):
    """Order candidates by mean MRR@k; list those not distinguishable from the top one.

    Two candidates are tied when the paired bootstrap interval of their MRR difference
    contains zero, which is what the question count can support.
    """
    if not candidates:
        return None
    rr = {c: _rr(rk, qs, k) for c, rk in candidates.items()}
    order = sorted(rr, key=lambda c: (-rr[c].mean(), c))
    top = order[0]
    tied = []
    for c in order[1:]:
        lo, hi = paired_ci(rr[top], rr[c])
        if lo <= 0 <= hi:
            tied.append(c)
    return {"order": order, "means": {c: float(rr[c].mean()) for c in order}, "top": top, "tied_with_top": tied}


def reranker_notes(rerank: dict) -> list[str]:
    """Licence, hosting and code-execution facts for every reranker, including ones that failed to load."""
    out = ["### Rerankers: licences, hosting and code execution\n",
           "| Reranker | Status | Licence | Licence text | Runs | Remote code | Input limit | Notes |",
           "|---|---|---|---|---|---|---|---|"]
    for r in rerank["runs"]:
        ok = r["status"] == "evaluated"
        rev = r.get("license_review", "unreviewed")
        lic = {"reviewed": "reviewed" + (f": {r['license_note']}" if r.get("license_note") else ""),
               "card": "taken from the model card, licence file not read",
               }.get(rev, "**UNREVIEWED**")
        notes = []
        if r.get("non_commercial"):
            notes.append("**NON-COMMERCIAL licence: not usable for a paid contract without PHLPost's acceptance**")
        if r.get("remote_code"):
            rev_pin = (r.get("config") or {}).get("revision")
            notes.append("runs code from the model repository" + (f"; reviewed commit `{str(rev_pin)[:12]}`" if ok else ""))
        if not ok:
            notes.append("not adoptable until it loads")
        out.append("| " + " | ".join([
            r["reranker"], "evaluated" if ok else f"**NOT EVALUATED**: {r.get('error', 'unknown error')}",
            r.get("license", "unknown"), lic, "hosted" if r.get("hosted") else "local",
            "yes (`trust_remote_code`)" if r.get("remote_code") else "no",
            str(r.get("input_limit") or "not set"), "; ".join(notes) or "-"]) + " |")
    out.append("")
    return out


ADVISORY = ("**This section is advice, not a change.** The suggested ranges are starting points for a later change to "
            "the PHLPost repository. Adopting any threshold, or a different score mapping, needs that separate change "
            "and a new baseline for the repo's evaluation gate. Nothing in the PHLPost repository, its settings or its "
            "default threshold of 0.7 was changed by this evaluation.")


def _pct(x: float) -> str:
    return "n/a" if x != x else f"{x * 100:.1f}%"


def _stat_row(label: str, d: dict) -> str:
    if not d["n"]:
        return f"| {label} | 0 | " + " | ".join(["n/a"] * 7) + " |"
    return f"| {label} | {d['n']} | " + " | ".join(_fmt(d[k]) for k in ("min", "p25", "median", "p75", "max", "mean", "std")) + " |"


def calibration_section(dataset: dict, rerank: dict) -> list[str]:
    """How each reranker's top score would behave as the assistant's Confidence (add-reranker-eval group 4)."""
    from .calibration import DEFAULT_THRESHOLD, MAX_CORRECT_BELOW, MAX_WRONG_ABOVE, calibrate
    qs = dataset["questions"]
    prov = " (provisional)" if is_provisional(dataset, None) else ""
    out = ["### Score calibration against the repo's Confidence\n",
           f"{len(qs)} questions{prov}. The repo uses the top rerank score as Confidence: used as is when it lies in "
           "0 to 1, otherwise passed through a sigmoid, and the chat is handed to a person when Confidence is below "
           f"the threshold (default {DEFAULT_THRESHOLD}). A top result is *correct* when the first-ranked chunk is "
           "an expected one. Only the retrieval part of Confidence is modelled; the repo also multiplies by "
           "groundedness, so real Confidence is never higher than shown here.\n", ADVISORY + "\n"]
    for run in rerank["runs"]:
        if run["status"] != "evaluated":
            out.append(f"#### {run['reranker']}\n\n**NOT EVALUATED**: {run.get('error', 'unknown error')}\n")
            continue
        cal = calibrate(run.get("top_scores", {}), run.get("scores"))
        n = len(cal["records"])
        if not n:
            out.append(f"#### {run['reranker']}\n\nNo stored top scores in this run.\n")
            continue
        n_in = round(cal["share_inside_unit"] * n)
        out.append(f"#### {run['reranker']}\n")
        if cal["straddles"]:
            out.append(f"> **Mapping flag: raw top scores straddle 0 to 1.** {n_in} of {n} top scores lie inside 0 to 1 and "
                       f"are used as is; the other {n - n_in} go through a sigmoid. The same model's scores are "
                       "therefore mapped two different ways, so Confidence is not a smooth function of the score. "
                       "Fix the mapping in the same repo change as the threshold.\n")
        elif n_in == n:
            out.append("All raw top scores lie inside 0 to 1, so the repo uses them as is (no sigmoid).\n")
        else:
            out.append("All raw top scores lie outside 0 to 1, so the repo applies its sigmoid to every one.\n")
        out += ["| Top score | n | min | p25 | median | p75 | max | mean | std |", "|---|---|---|---|---|---|---|---|---|"]
        for view, name in (("top_raw", "raw"), ("mapped", "after repo mapping")):
            for grp, gname in (("all", "all questions"), ("correct", "top result correct"), ("wrong", "top result wrong")):
                out.append(_stat_row(f"{name}, {gname}", cal["distributions"][view][grp]))
        out.append("")
        out.append(f"Separation of correct from wrong top results (AUC of the raw score, 0.5 = none, 1 = perfect, "
                   f"independent of the score scale): **{_fmt(cal['auc'])}**.\n")
        out += ["| Threshold | Correct top results below it (answered \"not sure\") | Wrong top results at or above it (let through) |",
                "|---|---|---|"]
        for r in cal["sweep"]:
            mark = " **(default)**" if abs(r["threshold"] - DEFAULT_THRESHOLD) < 1e-9 else ""
            out.append(f"| {r['threshold']:.2f}{mark} | {r['correct_below']} of {r['correct_total']} "
                       f"({_pct(r['correct_below_share'])}) | {r['wrong_through']} of {r['wrong_total']} "
                       f"({_pct(r['wrong_through_share'])}) |")
        rng = cal["suggested_range"]
        out.append("")
        if rng["low"] is None:
            out.append(f"Suggested threshold range: **none**. {rng['reason']}.\n")
        else:
            out.append(f"Suggested threshold range: **{rng['low']:.2f} to {rng['high']:.2f}**, the values on a 0.01 grid "
                       f"where at most {MAX_CORRECT_BELOW:.0%} of correct top results fall below it and at most "
                       f"{MAX_WRONG_ABOVE:.0%} of wrong ones are let through. Those two limits are judgement calls, "
                       "not findings; with few wrong top results the range is coarse.\n")
    return out


SLOW_SECONDS = 5.0            # median seconds per query above which a reranker is flagged slow for interactive chat


def _verdict(base_rr: np.ndarray, rr: np.ndarray) -> str:
    """Paired bootstrap on per-question MRR@10: a difference whose interval contains zero is a tie."""
    lo, hi = paired_ci(rr, base_rr)
    return "tie" if lo <= 0 <= hi else ("better" if lo > 0 else "**worse**")


def slice_sections(dataset: dict, block: dict, results: dict) -> list[str]:
    """Per language, per use case and per question-to-chunk language pair, each reranker against the baseline.

    Every slice has its own table, so a regression in one language is never averaged away. The verdict column
    compares MRR@10 per question; a difference inside the bootstrap interval is a tie. Counts are small in slices,
    so read the n column.
    """
    from .rerank import first_stage_rankings
    qs = dataset["questions"]
    base = first_stage_rankings(results, block["first_stage"])
    ok = [r for r in block["runs"] if r["status"] == "evaluated"]
    out = [f"### Reranking by slice: `{block['first_stage']}`, window {block['window']}\n",
           "Δ is reranker minus baseline (the same first stage without reranking). The verdict compares MRR@10 per "
           "question: *tie* means the difference is within the noise of the question count, *better* or *worse* "
           "means it is not. Per-language rows are provisional while their questions are unreviewed.\n"]
    if not ok:
        return out + ["No reranker was evaluated, so there are no slices to show.\n"]
    worse: list[str] = []
    cols = [("Hit@1", ("hit1", 10)), ("MRR@10", ("mrr", 10)), ("nDCG@10", ("ndcg", 10))]
    for section, parts in slices(qs).items():
        if section == "Overall":
            continue
        out.append(f"#### {section}\n")
        for label, sub in parts.items():
            if not sub:
                continue
            tag = " (provisional)" if is_provisional(dataset, label if label in LANGUAGES else None) else ""
            b = scores(base, sub)
            b_rr = _rr(base, sub)
            out += [f"##### {label}: {len(sub)} questions{tag}\n",
                    "| Method | n | " + " | ".join(f"{n} | Δ{n}" for n, _ in cols) + " | MRR@10 verdict |",
                    "|---|---|" + "---|---|" * len(cols) + "---|",
                    f"| **no rerank (baseline)** | {b['n']} | " + " | ".join(f"{_fmt(b[k])} | -" for _, k in cols) + " | - |"]
            for run in ok:
                r = scores(run["rankings"], sub)
                verdict = _verdict(b_rr, _rr(run["rankings"], sub))
                out.append(f"| {run['reranker']} | {r['n']} | " + " | ".join(
                    f"{_fmt(r[k])} | {_signed(r[k] - b[k])}" for _, k in cols) + f" | {verdict} |")
                if verdict == "**worse**":
                    worse.append(f"- **{label}** ({section.lower()}, n={len(sub)}): {run['reranker']} lowers MRR@10 from "
                                 f"{_fmt(b[('mrr', 10)])} to {_fmt(r[('mrr', 10)])} ({_signed(r[('mrr', 10)] - b[('mrr', 10)])}).")
            out.append("")
    out += ["#### Where a reranker is clearly worse than no reranking\n"]
    out += worse or ["None: no slice shows a reranker clearly below the baseline."]
    out.append("")
    out += ["#### Ranking by MRR@10 with the baseline, with ties\n",
            "The first stage without reranking takes part as `no rerank`. A tie means the paired difference from the "
            "top entry is within noise.\n"]
    cands = {"no rerank": base, **{r["reranker"]: r["rankings"] for r in ok}}
    for lang in ("all",) + LANGUAGES:
        sub = qs if lang == "all" else [q for q in qs if q["language"] == lang]
        info = ranking_with_ties(cands, sub)
        if not info:
            continue
        prov = is_provisional(dataset, None if lang == "all" else lang)
        order = ", ".join(f"{c} {info['means'][c]:.3f}" for c in info["order"])
        tie = (f"Not distinguishable from the top ({info['top']}): {', '.join(info['tied_with_top'])}."
               if info["tied_with_top"] else "No entry ties with the top one.")
        out.append(f"- **{lang}** (n={len(sub)}){' provisional' if prov else ''}: {order}. {tie}")
    out.append("")
    return out


def _percentile(values: list[float], q: float) -> float:
    return float(np.percentile(np.asarray(values, dtype=np.float64), q)) if values else float("nan")


def latency_section(block: dict) -> list[str]:
    """Median and p95 scoring time per query, the hardware, GPU memory and precision, with the slow flag."""
    hw = block.get("hardware") or {}
    gpu = f"{hw['gpu']} ({hw['gpu_memory_gib']} GiB)" if hw.get("gpu") else "no GPU (CPU)"
    out = [f"### Latency and hardware: `{block['first_stage']}`, window {block['window']}\n",
           f"Hardware: {gpu}; torch {hw.get('torch') or 'n/a'}, CUDA {hw.get('cuda') or 'n/a'}; {hw.get('cpu') or '?'}. "
           f"One query means one question scored against {block['window']} candidates, with the model already "
           "loaded and one warm-up call excluded. GPU times are NOT comparable with the earlier CPU embedding "
           f"timings. A median above {SLOW_SECONDS:g} seconds is flagged as slow for interactive chat.\n",
           "| Reranker | Precision | Queries timed | Median s | p95 s | Peak GPU memory | Flag |", "|---|---|---|---|---|---|---|"]
    for r in block["runs"]:
        if r["status"] != "evaluated":
            out.append(f"| {r['reranker']} | - | - | - | - | - | **NOT EVALUATED** |")
            continue
        secs = list((r.get("seconds_per_query") or {}).values())
        timing = r.get("timing") or {}
        med = _percentile(secs, 50)
        flag = []
        if secs and med > SLOW_SECONDS:
            flag.append(f"**SLOW for interactive chat on this hardware (median over {SLOW_SECONDS:g} s)**")
        if timing.get("from_cache"):
            thw = timing.get("hardware") or {}
            flag.append("timings read from the score cache" + (f" (taken on {thw['gpu']})" if thw.get("gpu") else ""))
        if not secs:
            flag.append("no timings recorded")
        peak = timing.get("gpu_peak_gib")
        prec = (r.get("config") or {}).get("precision", "unknown")
        out.append(f"| {r['reranker']} | {prec} | {len(secs)} | {_fmt(med)} | {_fmt(_percentile(secs, 95))} | "
                   f"{'n/a' if peak is None else f'{peak:.1f} GiB'} | {'; '.join(flag) or '-'} |")
    out += ["", "Precision is float32 unless a row says otherwise. A half-precision run is a separate, labelled "
                "variant, because precision can change scores.\n"]
    return out


def run_record_section(block: dict, dataset: dict) -> list[str]:
    ds = block.get("dataset") or {}
    out = [f"### Run record: `{block['first_stage']}`, window {block['window']}\n",
           f"- Date: {block.get('date', 'unknown')}; Python {block.get('python', '?')}; k = {', '.join(map(str, block.get('ks', KS)))}",
           f"- Dataset `{ds.get('version', dataset['version'])}`, hash `{str(ds.get('content_hash', dataset['content_hash']))[:12]}`, "
           f"chunk snapshot `{str(ds.get('chunk_snapshot_hash', dataset['chunk_snapshot_hash']))[:12]}`; {block.get('n_chunks', '?')} chunks",
           "- Libraries: " + (", ".join(f"{k} {v}" for k, v in block.get("libraries", {}).items()) or "not recorded"),
           f"- Reproducibility tolerance: metrics from a repeat run agree within {TOL_DEFAULT} (see `compare-runs`).\n",
           "| Reranker | Model | Revision | Precision | Input limit | Prompt or instruction | Scores | Cache |",
           "|---|---|---|---|---|---|---|---|"]
    for r in block["runs"]:
        if r["status"] != "evaluated":
            out.append(f"| {r['reranker']} | - | - | - | {r.get('input_limit') or 'not set'} | - | - | - |")
            continue
        c = r.get("config") or {}
        prompt = c.get("prompt_template") or c.get("instruction") or ("none (model card gives none)" if "instruction" in c else "none")
        prompt = str(prompt).replace("\n", "\\n").replace("|", "\\|")
        out.append(f"| {r['reranker']} | `{c.get('model', '?')}` | `{str(c.get('revision', '?'))[:12]}` | "
                   f"{c.get('precision', 'unknown')} | {r.get('input_limit') or c.get('max_length') or 'not set'} | "
                   f"{prompt} | {c.get('scores', '-')} | {'hit' if r.get('cache_hit') else 'miss'} |")
    out.append("")
    return out


def _signed(x: float) -> str:
    return "n/a" if x != x else f"{x:+.3f}"


def rerank_section(dataset: dict, rerank: dict, results: dict, multi: bool = False) -> list[str]:
    """Each reranker beside the no-rerank baseline (the same first stage, unreranked), with the difference."""
    qs = dataset["questions"]
    first_stage, window = rerank["first_stage"], rerank["window"]
    from .rerank import first_stage_rankings
    base = first_stage_rankings(results, first_stage)
    cols = [("Hit@1", ("hit1", 10)), ("MRR@10", ("mrr", 10)), ("nDCG@10", ("ndcg", 10)), ("Hit@10", ("hit", 10))]
    prov = " (provisional)" if is_provisional(dataset, None) else ""
    out = ["## Reranking against the first stage" + (f" (`{first_stage}`, window {window})" if multi else "") + "\n",
           f"First stage `{first_stage}`, candidate window {window}, {len(qs)} questions{prov}. The baseline is the "
           "same first stage without reranking; every reranker received identical candidates. "
           "Δ is reranker minus baseline.\n",
           "| Method | " + " | ".join(f"{n} | Δ{n}" for n, _ in cols) + " |", "|---|" + "---|---|" * len(cols)]
    b = scores(base, qs)
    out.append("| **no rerank (baseline)** | " + " | ".join(f"{_fmt(b[k])} | -" for _, k in cols) + " |")
    for run in rerank["runs"]:
        if run["status"] != "evaluated":
            out.append(f"| {run['reranker']} | **NOT EVALUATED**: {run.get('error', 'unknown error')} |" + " |" * (2 * len(cols) - 1))
            continue
        r = scores(run["rankings"], qs)
        out.append(f"| {run['reranker']} | " + " | ".join(f"{_fmt(r[k])} | {_signed(r[k] - b[k])}" for _, k in cols) + " |")
        for f in (run.get("fusion") or {}).values():
            fr = scores(f["rankings"], qs)
            out.append(f"| {run['reranker']} + first stage, first-stage weight {f['weight']:g} | " + " | ".join(
                f"{_fmt(fr[k])} | {_signed(fr[k] - b[k])}" for _, k in cols) + " |")
    out.append("")
    if any(run.get("fusion") for run in rerank["runs"] if run["status"] == "evaluated"):
        out += ["The `+ first stage` rows blend ranks instead of replacing the order: each candidate scores "
                "w/(60+first-stage rank) + (1-w)/(60+reranker rank), where w is the first-stage weight and 60 is the "
                "repo's RRF constant. Only ranks are used, so the reranker's score scale does not matter. They are an "
                "extra experiment; the plain reranker rows are what the repo does today (replace the order). "
                "Per-slice tables, calibration and latency use the plain rows only.\n"]
    return (out + reranker_notes(rerank) + calibration_section(dataset, rerank) + slice_sections(dataset, rerank, results)
            + latency_section(rerank) + run_record_section(rerank, dataset))


# ---------------------------------------------------------------- the report
def build_report(dataset: dict, results: dict) -> str:
    qs = dataset["questions"]
    ks = tuple(results.get("ks", KS))
    rows = method_rows(results)
    out: list[str] = ["# Multilingual retrieval comparison\n"]

    out += ["## Status\n", status_markdown(dataset)]
    n_chunks = results.get("n_chunks")
    from .rerank import rerank_blocks
    blocks = rerank_blocks(results)
    windows = sorted({results["rerank_window"]} if results.get("rerank_window") else {b["window"] for b in blocks})
    for w in windows:
        warn = window_warning(w, n_chunks)
        if warn:
            out.append(warn)
    if n_chunks and n_chunks <= 40:
        out.append(f"The corpus has only {n_chunks} chunks, so k=10 reaches {min(10 / n_chunks, 1):.0%} of it. "
                   "Hit@10 is close to its ceiling and separates candidates poorly; read MRR and Hit@5 first.\n")
    ds = results.get("dataset", {})
    if ds and (ds.get("content_hash") != dataset["content_hash"] or ds.get("version") != dataset["version"]):
        out.append(f"> **WARNING.** The results were produced on dataset `{ds.get('version')}` "
                   f"(`{str(ds.get('content_hash'))[:12]}`), not the dataset given here. Do not compare them.\n")

    # run record, candidates, licences
    out += ["## Run record\n",
            f"- Date: {results.get('date', 'unknown')}; k = {', '.join(map(str, ks))}; Python {results.get('python', '?')}",
            f"- Dataset `{dataset['version']}` hash `{dataset['content_hash'][:12]}`, chunk snapshot `{dataset['chunk_snapshot_hash'][:12]}`",
            "- Libraries: " + (", ".join(f"{k} {v}" for k, v in results.get("libraries", {}).items()) or "not recorded"),
            f"- Reproducibility tolerance: metrics from a repeat run agree within {TOL_DEFAULT} (see `compare-runs`).\n",
            "## Candidates, licences and data handling\n",
            "| Candidate | Status | Vector size | Revision | Licence | Runs | Notes |", "|---|---|---|---|---|---|---|"]
    for c in results.get("candidates", []):
        cfg = c.get("config", {})
        ok = c["status"] == "evaluated"
        notes = []
        if c.get("non_commercial"):
            notes.append("**NON-COMMERCIAL licence: not usable for a paid contract without PHLPost's acceptance**")
        if c.get("hosted"):
            notes.append("sends text to a hosted service; only synthetic or approved text was sent")
        extra = {k: v for k, v in cfg.items() if k not in ("model", "revision", "dimensions")}
        if extra:
            notes.append("config: " + ", ".join(f"{k}={v!r}" for k, v in extra.items()))
        out.append("| " + " | ".join([
            f"{c['candidate']} (`{cfg.get('model', '?')}`)" if ok else c["candidate"],
            "evaluated" if ok else f"**NOT EVALUATED**: {c.get('error', 'unknown error')}",
            str(c.get("vector_size", "-")), f"`{str(cfg.get('revision', '-'))[:12]}`", c.get("license", "unknown"),
            "hosted" if c.get("hosted") else "local", "; ".join(notes) or "-"]) + " |")
    for m, e in results.get("keyword_errors", {}).items():
        out.append(f"| keyword: {m} | **NOT EVALUATED**: {e} | - | - | - | - | - |")
    out.append("")

    # tables
    for section, parts in slices(qs).items():
        out.append(f"## {section}\n")
        for label, sub in parts.items():
            if not sub:
                continue
            tag = " (provisional)" if is_provisional(dataset, label if label in LANGUAGES else None) else ""
            out += [f"### {label}: {len(sub)} questions{tag}\n", table([(m, scores(rk, sub, ks)) for m, _, rk in rows], ks), ""]

    for block in blocks:
        out += rerank_section(dataset, block, results, multi=len(blocks) > 1)

    # keyword comparison
    kw = results.get("keyword_rankings", {})
    if "pg-english" in kw:
        out += ["## Keyword methods against the repo's `english` config (k=10)\n",
                "| Language | n | english MRR | simple MRR | BM25 MRR | simple vs english | BM25 vs english |", "|---|---|---|---|---|---|---|"]
        for lang in LANGUAGES:
            sub = [q for q in qs if q["language"] == lang]
            if not sub:
                continue
            base = _rr(kw["pg-english"], sub)
            cells = [lang, str(len(sub)), _fmt(base.mean())]
            verdicts = []
            for m in ("pg-simple", "bm25"):
                if m in kw:
                    r = _rr(kw[m], sub)
                    cells.append(_fmt(r.mean()))
                    lo, hi = paired_ci(r, base)
                    verdicts.append("tie" if lo <= 0 <= hi else ("improves" if lo > 0 else "worse"))
                else:
                    cells.append("n/a")
                    verdicts.append("n/a")
            out.append("| " + " | ".join(cells[:3] + [cells[3], cells[4]] + verdicts) + " |")
        out.append("")

    # ranking with ties, per language
    out += ["## Ranking by MRR@10 (embedder alone), with ties\n",
            "Candidates whose paired difference from the top one is within noise are shown as tied. "
            "A language stays provisional while any of its questions is unreviewed.\n"]
    embedders = {c: m["dense"] for c, m in results.get("rankings", {}).items() if "dense" in m}
    for lang in ("all",) + LANGUAGES:
        sub = qs if lang == "all" else [q for q in qs if q["language"] == lang]
        info = ranking_with_ties(embedders, sub)
        if not info:
            continue
        prov = is_provisional(dataset, None if lang == "all" else lang)
        order = ", ".join(f"{c} {info['means'][c]:.3f}" for c in info["order"])
        tie = (f"Not distinguishable from the top ({info['top']}): {', '.join(info['tied_with_top'])}."
               if info["tied_with_top"] else "No candidate ties with the top one.")
        out.append(f"- **{lang}** (n={len(sub)}){' provisional' if prov else ''}: {order}. {tie}")
    out.append("")
    dropped = dataset.get("dropped", [])
    out.append(f"Questions dropped because no candidate retrieved them: {len(dropped)}.\n")
    return "\n".join(out)


# ---------------------------------------------------------------- reproducibility
def _flat_metrics(results: dict) -> dict[tuple, float]:
    flat = {}
    for c in results.get("candidates", []):
        if c["status"] != "evaluated":
            continue
        for m, by_k in c["metrics"].items():
            for k, vals in by_k.items():
                for key, v in vals.items():
                    flat[(c["candidate"], m, str(k), key)] = v
    for m, by_k in results.get("keyword", {}).items():
        for k, vals in by_k.items():
            for key, v in vals.items():
                flat[("keyword", m, str(k), key)] = v
    from .rerank import rerank_blocks
    for b in rerank_blocks(results):
        for r in b["runs"]:
            if r["status"] != "evaluated":
                continue
            for which in ("baseline_metrics", "metrics"):
                for k, vals in r[which].items():
                    for key, v in vals.items():
                        flat[("rerank", f"{b['first_stage']}@{b['window']}", r["reranker"], which, str(k), key)] = v
    return flat


def compare_runs(a: dict, b: dict, tol: float = TOL_DEFAULT) -> tuple[bool, float, list[str]]:
    """True when both runs hold the same metrics, within `tol`, for the same dataset."""
    problems = []
    da, db = a.get("dataset", {}), b.get("dataset", {})
    if da.get("content_hash") != db.get("content_hash"):
        problems.append("runs used different dataset hashes")
    if da.get("chunk_snapshot_hash") != db.get("chunk_snapshot_hash"):
        # dataset v2 keeps the question hash and changes only the chunks, so the question hash is not enough
        problems.append("runs used different chunk snapshots (corpora), so their metrics are not comparable")
    fa, fb = _flat_metrics(a), _flat_metrics(b)
    for key in sorted(set(fa) ^ set(fb)):
        problems.append(f"{'/'.join(key)} present in only one run")
    worst = 0.0
    for key in sorted(set(fa) & set(fb)):
        diff = abs(fa[key] - fb[key])
        worst = max(worst, diff)
        if diff > tol:
            problems.append(f"{'/'.join(key)}: {fa[key]:.6f} vs {fb[key]:.6f}")
    return (not problems), worst, problems
