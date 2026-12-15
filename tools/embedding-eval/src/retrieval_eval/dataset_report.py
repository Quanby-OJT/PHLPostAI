"""Dataset status block: the provisional label and review counts every report must carry."""
from __future__ import annotations

from collections import Counter

from .common import LANGUAGES, USE_CASES


def review_counts(dataset: dict) -> dict[str, dict[str, int]]:
    counts = {lang: {"reviewed": 0, "unreviewed": 0} for lang in LANGUAGES}
    for q in dataset["questions"]:
        counts[q["language"]][q["review"]["status"]] += 1
    return counts


def is_provisional(dataset: dict, language: str | None = None) -> bool:
    qs = [q for q in dataset["questions"] if language is None or q["language"] == language]
    return any(q["review"]["status"] != "reviewed" for q in qs) or not qs


def status_markdown(dataset: dict) -> str:
    qs = dataset["questions"]
    counts = review_counts(dataset)
    lines = [f"Dataset version `{dataset['version']}`, hash `{dataset['content_hash'][:12]}`, "
             f"chunk snapshot `{dataset['chunk_snapshot_hash'][:12]}`.", ""]
    if all(q["review"]["status"] == "unreviewed" for q in qs):
        lines.append("> **PROVISIONAL.** None of these questions were checked by a native speaker. "
                     "All scores are provisional, and no ranking is verified for any language.")
    elif is_provisional(dataset):
        lines.append("> **PROVISIONAL.** Some questions are unreviewed. Rankings are provisional "
                     "for every language marked below.")
    else:
        lines.append("All questions are reviewed.")
    lines += ["", "| Language | Reviewed | Unreviewed | Code-switched | Status |", "|---|---|---|---|---|"]
    cs = Counter(q["language"] for q in qs if q["code_switched"])
    for lang in LANGUAGES:
        c = counts[lang]
        lines.append(f"| {lang} | {c['reviewed']} | {c['unreviewed']} | {cs[lang]} | "
                     f"{'provisional' if is_provisional(dataset, lang) else 'reviewed'} |")
    tot_r = sum(c["reviewed"] for c in counts.values())
    tot_u = sum(c["unreviewed"] for c in counts.values())
    lines.append(f"| **all** | {tot_r} | {tot_u} | {sum(cs.values())} | "
                 f"{'provisional' if is_provisional(dataset) else 'reviewed'} |")
    cells = Counter((q["language"], q["use_case"]) for q in qs)
    lines += ["", "| Language | " + " | ".join(USE_CASES) + " |", "|---" * (len(USE_CASES) + 1) + "|"]
    for lang in LANGUAGES:
        lines.append(f"| {lang} | " + " | ".join(str(cells[(lang, uc)]) for uc in USE_CASES) + " |")
    pairs = Counter((q["language"], cl) for q in qs for cl in q["chunk_languages"])
    lines += ["", "Question-to-chunk language pairs (expected chunks): "
              + ", ".join(f"{a}→{b}: {n}" for (a, b), n in sorted(pairs.items()))]
    dropped = dataset.get("dropped", [])
    by_lang = Counter(d["language"] for d in dropped)
    lines += ["", f"Dropped because no candidate retrieved them: **{len(dropped)}**"
              + (" (" + ", ".join(f"{l}: {by_lang[l]}" for l in LANGUAGES if by_lang[l]) + ")" if dropped else "")
              + "."]
    return "\n".join(lines) + "\n"
