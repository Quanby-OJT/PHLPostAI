"""Pilot report: measured tokens, projected full-run cost and setup checks (task 3.4).

Reads the records written by e2e_run for the pilot (chat records for the translated arms, chat and
retrieval-only records for the untranslated arms) and projects the full run:

- translated arms: every question, every embedder, `runs` runs, with generation and translation tokens;
- untranslated arms: retrieval only (embedding calls, no model tokens), plus generation (no translation call)
  for the questions whose retrieved context differs from the translated run, `runs` runs.

The prices are inputs, not facts: the defaults are assumed and the report says so.
"""
from __future__ import annotations

import json
from collections import defaultdict
from dataclasses import dataclass
from pathlib import Path

from .common import LANGUAGES
from .e2e_run import read_records

NOTICE = ("PROVISIONAL: questions and reference answers are model-drafted and not reviewed by native speakers; "
          "ceb and ilo results are provisional.")


@dataclass(frozen=True)
class Prices:
    input_per_million: float = 0.15   # USD, ASSUMED for gpt-4o-mini: check the provider's price list
    output_per_million: float = 0.60
    assumed: bool = True


def _tok(usage: dict | None) -> tuple[int, int]:
    return (int(usage.get("promptTokens", 0)), int(usage.get("completionTokens", 0))) if usage else (0, 0)


def cost(p_in: float, p_out: float, prices: Prices) -> float:
    return (p_in * prices.input_per_million + p_out * prices.output_per_million) / 1e6


def load_arm(out_dir: Path, arm_id: str) -> dict:
    d = Path(out_dir) / arm_id
    meta = json.loads((d / "arm.json").read_text(encoding="utf-8")) if (d / "arm.json").exists() else {}
    runs = {}
    for f in sorted(d.glob("*-*.jsonl")):
        run_id, mode = f.stem.rsplit("-", 1)
        runs[(run_id, mode)] = read_records(f)
    return {"meta": meta, "runs": runs}


def _first(arm: dict, mode: str) -> dict:
    for (run_id, m), recs in sorted(arm["runs"].items()):
        if m == mode:
            return recs
    return {}


def measure(records: dict[str, dict]) -> dict:
    ok = [r for r in records.values() if not r.get("error")]
    by_lang = defaultdict(list)
    for r in ok:
        by_lang[r["language"]].append(r)
    per_lang = {}
    for lang, rs in by_lang.items():
        g = [_tok(r.get("token_usage")) for r in rs]
        t = [_tok(r.get("translation_usage")) for r in rs]
        n = len(rs)
        per_lang[lang] = {"n": n, "gen_in": sum(x[0] for x in g) / n, "gen_out": sum(x[1] for x in g) / n,
                          "tr_in": sum(x[0] for x in t) / n, "tr_out": sum(x[1] for x in t) / n}
    return {"n": len(records), "ok": len(ok), "errors": len(records) - len(ok), "per_lang": per_lang,
            "idk": sum(1 for r in ok if r.get("is_idk")), "degraded": sum(1 for r in ok if r.get("degraded")),
            "source_in_context": sum(1 for r in ok if r.get("source_in_context")),
            "unknown_retrieved": sum(r.get("unknown_retrieved", 0) for r in ok),
            "models": sorted({r.get("model") for r in ok if r.get("model")}),
            "translated": sum(1 for r in ok if r.get("translation_applied"))}


def context_changes(translated: dict[str, dict], untranslated_retrieve: dict[str, dict]) -> dict:
    """Question ids whose retrieved chunk list (ids in order) differs between the two settings."""
    changed, same, set_changed, source_lost, source_gained = [], [], [], [], []
    for qid, a in translated.items():
        b = untranslated_retrieve.get(qid)
        if not b or a.get("error") or b.get("error"):
            continue
        (same if a["retrieved_chunk_ids"] == b["retrieved_chunk_ids"] else changed).append(qid)
        if set(a["retrieved_chunk_ids"]) != set(b["retrieved_chunk_ids"]):
            set_changed.append(qid)
        if a["source_in_context"] and not b["source_in_context"]:
            source_lost.append(qid)
        if b["source_in_context"] and not a["source_in_context"]:
            source_gained.append(qid)
    return {"changed": sorted(changed), "same": sorted(same), "set_changed": sorted(set_changed),
            "source_lost": sorted(source_lost), "source_gained": sorted(source_gained)}


def _mean_cost(per_lang: dict, prices: Prices, weights: dict[str, int], with_translation: bool) -> float:
    """Expected USD per question over the full set, weighting each language by its share."""
    fallback = _overall(per_lang)
    total = 0.0
    for lang, w in weights.items():
        m = per_lang.get(lang, fallback)
        p_in = m["gen_in"] + (m["tr_in"] if with_translation else 0)
        p_out = m["gen_out"] + (m["tr_out"] if with_translation else 0)
        total += w * cost(p_in, p_out, prices)
    return total / sum(weights.values())


def _overall(per_lang: dict) -> dict:
    n = sum(m["n"] for m in per_lang.values()) or 1
    return {k: sum(m[k] * m["n"] for m in per_lang.values()) / n for k in ("gen_in", "gen_out", "tr_in", "tr_out")}


def project(out_dir: Path, *, questions: int = 192, runs: int = 3, prices: Prices = Prices(),
            embedders=("openai", "bge-m3-padded")) -> dict:
    weights = {lang: questions // len(LANGUAGES) for lang in LANGUAGES}
    non_en = sum(w for lang, w in weights.items() if lang != "en")
    out = {"embedders": {}, "prices": prices, "questions": questions, "runs": runs}
    total_cost, judge_records = 0.0, 0
    for emb in embedders:
        tr = load_arm(out_dir, f"{emb}__translated")
        un = load_arm(out_dir, f"{emb}__untranslated")
        t_chat = _first(tr, "chat")
        u_ret = _first(un, "retrieve")
        row = {"translated": measure(t_chat) if t_chat else None, "untranslated_chat": None}
        if not t_chat:
            out["embedders"][emb] = row
            continue
        per_q = _mean_cost(row["translated"]["per_lang"], prices, weights, True)
        main = per_q * questions * runs
        ch = context_changes(t_chat, u_ret) if u_ret else None
        non_en_ids = {q for q, r in t_chat.items() if r["language"] != "en"}
        share = (len([q for q in ch["changed"] if q in non_en_ids]) / len(non_en_ids)) if ch and non_en_ids else None
        extra = 0.0
        if share is not None:
            per_gen = _mean_cost(row["translated"]["per_lang"], prices, weights, False)
            extra = share * non_en * runs * per_gen
        u_chat = _first(un, "chat")
        row.update({"set_changed_ids": ch["set_changed"] if ch else None,
                    "source_lost_ids": ch["source_lost"] if ch else None,
                    "source_gained_ids": ch["source_gained"] if ch else None,
                    "cost_per_question": per_q, "translated_arm_cost": main, "changed_share_non_en": share,
                    "changed_ids": ch["changed"] if ch else None, "same_ids": ch["same"] if ch else None, "untranslated_extra_cost": extra,
                    "untranslated_chat": measure(u_chat) if u_chat else None})
        out["embedders"][emb] = row
        total_cost += main + extra
        judge_records += questions + (round(share * non_en) if share is not None else 0)
    out["total_cost"], out["judge_records"] = total_cost, judge_records
    return out


def report_markdown(out_dir: Path, **kw) -> str:
    p = project(out_dir, **kw)
    pr: Prices = p["prices"]
    L = [f"# End-to-end pilot report", "", f"> {NOTICE}", "",
         "Measured on the pilot questions. The projection scales those measurements to the planned full run "
         f"({p['questions']} questions x {p['runs']} runs per translated arm). "
         f"Prices used: {pr.input_per_million} USD per million input tokens and {pr.output_per_million} USD per million "
         f"output tokens" + (" (ASSUMED defaults for gpt-4o-mini: check the provider's price list before relying on them)." if pr.assumed else "."),
         "", "## Setup and health", "",
         "| Embedder | Records | Errors | I don't know | Degraded | Source chunk in context | Unknown chunks | Models | Translated |",
         "|---|---|---|---|---|---|---|---|---|"]
    for emb, row in p["embedders"].items():
        m = row["translated"]
        if not m:
            L.append(f"| {emb} | no translated records yet | | | | | | | |")
            continue
        L.append(f"| {emb} | {m['n']} | {m['errors']} | {m['idk']} | {m['degraded']} | {m['source_in_context']}/{m['ok']} | "
                 f"{m['unknown_retrieved']} | {', '.join(m['models']) or 'none'} | {m['translated']} |")
    L += ["", "## Measured tokens per question (translated arm)", "",
          "| Embedder | Language | n | Answer in | Answer out | Translation in | Translation out |", "|---|---|---|---|---|---|---|"]
    for emb, row in p["embedders"].items():
        for lang in LANGUAGES:
            m = (row["translated"] or {"per_lang": {}})["per_lang"].get(lang)
            if m:
                L.append(f"| {emb} | {lang} | {m['n']} | {m['gen_in']:.0f} | {m['gen_out']:.0f} | {m['tr_in']:.0f} | {m['tr_out']:.0f} |")
    L += ["", "## Translated versus untranslated context (pilot)", "",
          "Non-English questions only (English is never translated). \"Changed\" counts any difference in the "
          "ordered list of retrieved chunks, because order changes the numbering the model sees; this is the "
          "conservative rule used to decide which untranslated answers are generated.", "",
          "| Embedder | Questions | Ordered list changed | Chunk set changed | Source chunk lost without translation | Source chunk gained without translation |",
          "|---|---|---|---|---|---|"]
    for emb, row in p["embedders"].items():
        if row.get("changed_share_non_en") is None:
            L.append(f"| {emb} | n/a: no untranslated retrieval records | | | | |")
            continue
        non_en = lambda ids: len([i for i in (ids or []) if not i.startswith("en-")])  # noqa: E731
        n_all = len([i for i in (row["changed_ids"] or []) + (row.get("same_ids") or []) if not i.startswith("en-")])
        L.append(f"| {emb} | {n_all} | {non_en(row['changed_ids'])} | {non_en(row['set_changed_ids'])} | "
                 f"{non_en(row['source_lost_ids'])} | {non_en(row['source_gained_ids'])} |")
    L += ["", "English questions are never translated, so their context cannot change. The share above is measured on "
          "a handful of questions and is only a rough guide.", "", "## Projected full run", "",
          "| Embedder | Cost per question (translated) | Translated arm | Extra for untranslated answers | Total |", "|---|---|---|---|---|"]
    for emb, row in p["embedders"].items():
        if row["translated"]:
            L.append(f"| {emb} | {row['cost_per_question']:.5f} | {row['translated_arm_cost']:.2f} | "
                     f"{row['untranslated_extra_cost']:.2f} | {row['translated_arm_cost'] + row['untranslated_extra_cost']:.2f} |")
    L += ["", f"**Projected total: {p['total_cost']:.2f} USD** (answer generation and translation calls only; embedding calls and "
          "judging are not included. Judging is done offline by Claude and costs nothing on the provider account.)",
          f"Records to judge: about {p['judge_records']} (one run per translated arm, plus the changed untranslated answers).",
          "", "The full run does not start until the user confirms this report."]
    return "\n".join(L) + "\n"
