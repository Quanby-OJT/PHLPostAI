"""Local language identification with GlotLID (tasks 5.1 to 5.3).

The model is loaded from a file on this machine and no text is sent anywhere. The identifier is a small
interface (`identify(text) -> [(label, probability), ...]`), so tests use a stand-in and the real GlotLID
(fastText) is used only by scripts/e2e_langid.py on the user's machine.

The check is a flag, not a judge: a mismatch is listed for review and never overrides the judge. Short,
low-probability and mixed texts are marked and left out of the agreement rate; texts identified as a
language outside en, fil, ceb and ilo are counted as unsupported and never forced into one of them.
"""
from __future__ import annotations

import hashlib
import json
import re
from collections import defaultdict
from dataclasses import dataclass
from pathlib import Path
from typing import Protocol

from .common import DATA_DIR, LANGUAGES, load_json

LABEL_MAP_PATH = DATA_DIR / "langid" / "label_map.json"
SAMPLES_PATH = DATA_DIR / "langid" / "samples.json"
STATUSES = ("ok", "short", "low-probability", "mixed", "unsupported")
EXCLUDED = ("short", "low-probability", "mixed", "unsupported")   # left out of the agreement rate


class Identifier(Protocol):
    def identify(self, text: str) -> list[tuple[str, float]]: ...


@dataclass(frozen=True)
class LangConfig:
    labels: dict[str, tuple[str, ...]]
    min_chars: int
    min_prob: float
    mixed_prob: float
    top_k: int
    model: dict
    config_hash: str

    def language_of(self, label: str) -> str | None:
        bare = re.sub(r"^__label__", "", label)
        for lang, labs in self.labels.items():
            if bare in labs:
                return lang
        return None


def load_config(path: Path | str | None = None) -> LangConfig:
    raw = load_json(Path(path) if path else LABEL_MAP_PATH)
    labels = {l: tuple(raw["labels"][l]) for l in LANGUAGES}
    return LangConfig(labels, int(raw["min_chars"]), float(raw["min_prob"]), float(raw["mixed_prob"]),
                      int(raw["top_k"]), dict(raw.get("model", {})),
                      hashlib.sha256(json.dumps(raw, sort_keys=True).encode()).hexdigest())


# ---------------------------------------------------------------- the real model

class GlotLID:
    """GlotLID through fastText. Install `fasttext-predict` (inference-only, no numpy, Windows wheels);
    the usual `fasttext` package breaks with numpy 2. Not exercised in the cloud sandbox (huggingface.co is blocked)."""

    def __init__(self, model_path: Path | str | None = None, cfg: LangConfig | None = None, revision: str | None = None):
        import fasttext  # noqa: PLC0415
        cfg = cfg or load_config()
        self.revision = revision
        if model_path is None:
            from huggingface_hub import hf_hub_download  # noqa: PLC0415
            model_path = hf_hub_download(cfg.model["repo"], cfg.model["file"], revision=revision)
        self.model_path = str(model_path)
        m = re.search(r"snapshots[\\/]([0-9a-f]{40})", self.model_path)
        self.resolved_revision = m.group(1) if m else revision
        self.model = fasttext.load_model(self.model_path)
        self.k = cfg.top_k

    def identify(self, text: str) -> list[tuple[str, float]]:
        line = re.sub(r"\s+", " ", text).strip()
        labels, probs = self.model.predict(line, k=self.k)
        return [(str(l), float(p)) for l, p in zip(labels, probs)]


# ---------------------------------------------------------------- one text

def classify(identifier: Identifier, text: str, expected: str | None, cfg: LangConfig) -> dict:
    """Identify one text. `expected` is the language it should be in (None when unknown)."""
    t = (text or "").strip()
    preds = identifier.identify(t) if t else []
    top_label, top_prob = (preds[0] if preds else (None, 0.0))
    lang = cfg.language_of(top_label) if top_label else None
    second = next(((l, p) for l, p in preds[1:] if cfg.language_of(l) not in (None, lang) and p >= cfg.mixed_prob), None)
    if len(t) < cfg.min_chars:
        status = "short"
    elif not preds or lang is None:
        status = "unsupported"
    elif top_prob < cfg.min_prob:
        status = "low-probability"
    elif second:
        status = "mixed"
    else:
        status = "ok"
    return {"label": re.sub(r"^__label__", "", top_label) if top_label else None, "prob": round(top_prob, 4),
            "language": lang, "status": status, "expected": expected,
            "second": {"label": re.sub(r"^__label__", "", second[0]), "prob": round(second[1], 4)} if second else None,
            "match": (lang == expected) if status == "ok" and expected else None,
            "flag": status in ("mixed", "unsupported") or (status == "ok" and expected is not None and lang != expected)}


# ---------------------------------------------------------------- 5.1 mapping check

def _judge_mapping(per_language: dict, cfg: LangConfig) -> tuple[dict, list[str], list[str]]:
    """Label mapping is confirmed for a language when the label GlotLID gives most often for its samples maps to it
    and at least half of the samples map to it. A single sample given a related language's label (for example a short
    Tagalog sentence read as Bikol) is a classifier miss, listed as a note, not a mapping error."""
    problems, notes = [], []
    for lang, d in per_language.items():
        rows = d["samples"]
        for r in rows:
            r["mapped"] = cfg.language_of(r["label"]) if r["label"] else None
        counts: dict[str, int] = {}
        for r in rows:
            counts[r["label"]] = counts.get(r["label"], 0) + 1
        dominant = max(counts, key=counts.get) if counts else None
        d["correct"] = sum(r["mapped"] == lang for r in rows)
        d["dominant_label"] = dominant
        d["labels_seen"] = sorted({r["label"] for r in rows if r["label"]})
        d["labels_ok"] = bool(rows) and cfg.language_of(dominant) == lang and 2 * d["correct"] >= len(rows)
        wrong = [r for r in rows if r["mapped"] != lang]
        if not d["labels_ok"]:
            problems.append(f"{lang}: {d['correct']} of {len(rows)} samples are mapped to {lang} "
                            f"(labels seen: {', '.join(sorted({str(r['label']) for r in wrong}) or ['none'])})")
        elif wrong:
            notes.append(f"{lang}: {len(wrong)} of {len(rows)} sample(s) were given another label "
                         f"({', '.join(f'{r['label']} {r['prob']}' for r in wrong)}): a classifier miss, not a mapping error")
    return per_language, problems, notes


def mapping_check(identifier: Identifier, cfg: LangConfig, samples: dict | None = None) -> dict:
    """Identify the known samples per language and report where the label is not mapped as expected."""
    samples = samples or load_json(SAMPLES_PATH)["samples"]
    per = {}
    for lang in LANGUAGES:
        rows = []
        for text in samples[lang]:
            preds = identifier.identify(text)
            label, prob = (preds[0] if preds else (None, 0.0))
            rows.append({"text": text, "label": re.sub(r"^__label__", "", label) if label else None, "prob": round(prob, 4), "mapped": None})
        per[lang] = {"samples": rows, "n": len(rows)}
    per, problems, notes = _judge_mapping(per, cfg)
    return {"per_language": per, "problems": problems, "notes": notes, "ok": not problems, "config_hash": cfg.config_hash}


def confirm_from_observed(observed: dict, cfg: LangConfig) -> dict:
    """Re-judge a stored observed-labels file against the current label map (no model needed)."""
    per = {l: {"samples": [dict(r) for r in d["samples"]], "n": d["n"]} for l, d in observed["per_language"].items()}
    per, problems, notes = _judge_mapping(per, cfg)
    return {"per_language": per, "problems": problems, "notes": notes, "ok": not problems, "config_hash": cfg.config_hash}


def mapping_report(res: dict, model_info: dict | None = None) -> str:
    L = ["# GlotLID label mapping check", "", f"Config hash `{res['config_hash'][:12]}`. Model: {json.dumps(model_info or {})}", "",
         "| Language | Samples mapped as expected | Labels seen |", "|---|---|---|"]
    for lang, d in res["per_language"].items():
        L.append(f"| {lang} | {d['correct']}/{d['n']} | {', '.join(d['labels_seen'])} |")
    L += ["", "**Mapping OK.**" if res["ok"] else "**Mapping NOT confirmed:** " + "; ".join(res["problems"])]
    if res.get("notes"):
        L += ["", "Notes:"] + [f"- {n}" for n in res["notes"]]
    L += ["", "Samples are model-written and unreviewed. Do not report language-check numbers until this table is read."]
    return "\n".join(L) + "\n"


# ---------------------------------------------------------------- 5.2 replies and agreement with the judge

def check_records(identifier: Identifier, records: dict[str, dict], cfg: LangConfig) -> dict[str, dict]:
    """For every answered record: the question's language (its own check) and the reply's language."""
    out = {}
    for rid, r in sorted(records.items()):
        if r.get("error") or r.get("answer") is None:
            continue
        out[rid] = {"arm": r["arm"], "question_id": r["question_id"], "language": r["language"],
                    "question": classify(identifier, r["question"], r["language"], cfg),
                    "reply": classify(identifier, r["answer"], r["language"], cfg)}
    return out


def agreement_with_judge(checks: dict[str, dict], judged: dict[str, dict]) -> dict:
    """Per question language and per arm: how often the check and the judge's language_correct agree.
    Replies marked short, low-probability, mixed or unsupported are left out of the rate and counted."""
    cell = lambda: {"compared": 0, "agree": 0, "excluded": defaultdict(int)}  # noqa: E731
    by_lang, by_arm, dis = defaultdict(cell), defaultdict(cell), []
    flags = []
    for rid, c in checks.items():
        j = judged.get(rid)
        if j is None:
            continue
        rep = c["reply"]
        if rep["flag"]:
            flags.append({"record_id": rid, "language": c["language"], "detected": rep["language"], "label": rep["label"],
                          "status": rep["status"], "judge_language_correct": j["language_correct"]})
        for tab, key in ((by_lang, c["language"]), (by_arm, c["arm"])):
            if rep["status"] != "ok":
                tab[key]["excluded"][rep["status"]] += 1
                continue
            tab[key]["compared"] += 1
            check_ok = bool(rep["match"])
            if check_ok == bool(j["language_correct"]):
                tab[key]["agree"] += 1
        if rep["status"] == "ok" and bool(rep["match"]) != bool(j["language_correct"]):
            dis.append({"record_id": rid, "language": c["language"], "detected": rep["language"], "label": rep["label"],
                        "prob": rep["prob"], "judge_language_correct": j["language_correct"]})

    def fin(tab):
        return {k: {"compared": v["compared"], "agree": v["agree"], "rate": (v["agree"] / v["compared"]) if v["compared"] else None,
                    "excluded": dict(v["excluded"])} for k, v in sorted(tab.items())}
    return {"per_language": fin(by_lang), "per_arm": fin(by_arm), "disagreements": dis, "review_flags": flags}


def agreement_markdown(ag: dict, *, mapping_ok: bool | None = None) -> str:
    pct = lambda x: "n/a" if x is None else f"{100 * x:.1f}%"  # noqa: E731
    L = ["## Language check (GlotLID) against the judge", "",
         "The check flags; it does not override the judge. Short, low-probability, mixed and unsupported replies are left out of the rate.", ""]
    if mapping_ok is False:
        L += ["> **The label mapping was not confirmed on the known samples; do not rely on these numbers.**", ""]
    for title, key in (("By question language", "per_language"), ("By arm", "per_arm")):
        L += [f"**{title}**", "", f"| {key.split('_')[1].capitalize()} | Compared | Agree | Agreement | Left out |", "|---|---|---|---|---|"]
        for k, v in ag[key].items():
            ex = ", ".join(f"{s} {n}" for s, n in sorted(v["excluded"].items())) or "none"
            L.append(f"| {k} | {v['compared']} | {v['agree']} | {pct(v['rate'])} | {ex} |")
        L.append("")
    if ag["disagreements"]:
        L += ["Disagreements (check and judge differ on the reply language):", ""]
        L += [f"- `{d['record_id']}`: GlotLID {d['label']} ({d['detected']}, {d['prob']}); judge language_correct = {d['judge_language_correct']}"
              for d in ag["disagreements"][:60]]
        if len(ag["disagreements"]) > 60:
            L.append(f"- ... and {len(ag['disagreements']) - 60} more")
    else:
        L.append("No disagreements.")
    if ag["review_flags"]:
        L += ["", f"Replies flagged for review (language differs from the question's, mixed, or unsupported): {len(ag['review_flags'])}. "
              "They are listed in `langcheck.json`; none was changed."]
    return "\n".join(L) + "\n"


# ---------------------------------------------------------------- 5.3 dataset label check

def dataset_flags(identifier: Identifier, questions: dict, chunks: dict, cfg: LangConfig) -> dict:
    """List questions and chunks whose identified language differs from their label. Nothing is changed."""
    flagged, counts = [], {"questions": defaultdict(int), "chunks": defaultdict(int)}
    for kind, items, text_of in (("question", questions["questions"], lambda x: x["question"]),
                                 ("chunk", chunks["chunks"], lambda x: x["text"])):
        for it in items:
            res = classify(identifier, text_of(it), it["language"], cfg)
            counts[kind + "s"][res["status"]] += 1
            if res["status"] != "ok" or res["flag"]:
                if res["status"] == "short":
                    continue            # too short to say anything
                flagged.append({"kind": kind, "id": it["id"], "label": it["language"], "detected": res["language"],
                                "glotlid_label": res["label"], "prob": res["prob"], "status": res["status"],
                                "code_switched": bool(it.get("code_switched")), "distractor": bool(it.get("distractor"))})
    return {"flagged": flagged, "status_counts": {k: dict(v) for k, v in counts.items()}, "config_hash": cfg.config_hash,
            "questions_hash": questions.get("content_hash"), "chunk_snapshot_hash": chunks.get("snapshot_hash")}


def dataset_report(res: dict, model_info: dict | None = None) -> str:
    L = ["# Dataset language label check (GlotLID)", "",
         "> PROVISIONAL: questions and reference answers are model-drafted and not reviewed by native speakers; ceb and ilo results are provisional.",
         "", f"Model: {json.dumps(model_info or {})}. Flags are for human review. No data file was changed.", "",
         "| Kind | " + " | ".join(("ok",) + EXCLUDED[1:]) + " |", "|---|" + "---|" * len(EXCLUDED)]
    for kind in ("questions", "chunks"):
        c = res["status_counts"].get(kind, {})
        L.append(f"| {kind} | " + " | ".join(str(c.get(s, 0)) for s in ("ok",) + EXCLUDED[1:]) + " |")
    L += ["", f"{len(res['flagged'])} item(s) flagged (short texts are not listed).", ""]
    if res["flagged"]:
        L += ["| Kind | Id | Label | Detected | GlotLID label | Probability | Status | Note |", "|---|---|---|---|---|---|---|---|"]
        for f in res["flagged"]:
            note = "code-switched question" if f["code_switched"] else "distractor chunk" if f["distractor"] else ""
            L.append(f"| {f['kind']} | {f['id']} | {f['label']} | {f['detected'] or 'unsupported'} | {f['glotlid_label']} | {f['prob']} | {f['status']} | {note} |")
    return "\n".join(L) + "\n"
