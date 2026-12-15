"""Fuse two first-stage embedders by reciprocal rank fusion and compare with each alone.

Example: bge-m3 for the general case plus Voyage for Cebuano and Ilokano. Only the rankings of the two
candidates are needed, so nothing is trained and no model runs here; the rankings come from `run` results files.
The fused list uses the same RRF as the repo (`fusion.rrf`, constant 60). The weight is the share of the first
candidate. Verdicts are the paired bootstrap on per-question MRR@10 used elsewhere in the report.
"""
from __future__ import annotations

from .fusion import rrf
from .report import _fmt, _rr, _signed, _verdict, scores, slices

WEIGHTS = (0.3, 0.5, 0.7)


def fuse_rankings(a: dict[str, list[str]], b: dict[str, list[str]], weight: float) -> dict[str, list[str]]:
    return {qid: rrf([a[qid], b[qid]], (weight, 1 - weight)) for qid in a}


def combine_report(dataset: dict, name_a: str, rank_a: dict, name_b: str, rank_b: dict, weights=WEIGHTS) -> str:
    qs = dataset["questions"]
    methods = {name_a: rank_a, name_b: rank_b}
    for w in weights:
        methods[f"fused, {w:g} {name_a} + {1 - w:g} {name_b}"] = fuse_rankings(rank_a, rank_b, w)
    best = max((name_a, name_b), key=lambda n: scores(methods[n], qs)[("mrr", 10)])
    out = [f"# Fusing `{name_a}` with `{name_b}`\n",
           f"{len(qs)} questions (provisional: unreviewed questions, synthetic corpus). Reciprocal rank fusion with "
           f"constant 60, the weight is the share of `{name_a}`. The verdict compares MRR@10 of each row with the best "
           f"single candidate, `{best}`, using a paired bootstrap on the same questions; a tie means the difference "
           "is within noise.\n"]
    for section, groups in slices(qs).items():
        if section not in ("Overall", "Per language"):
            continue
        out.append(f"## {section}\n")
        for label, sub in groups.items():
            out += [f"### {label}: {len(sub)} questions\n", "| Method | Hit@1 | MRR@10 | Hit@10 | ΔMRR@10 vs best single | Verdict |",
                    "|---|---|---|---|---|---|"]
            base = scores(methods[best], sub)
            base_rr = _rr(methods[best], sub)
            for name, rk in methods.items():
                s = scores(rk, sub)
                tag = "-" if name == best else _verdict(base_rr, _rr(rk, sub))
                delta = "-" if name == best else _signed(s[("mrr", 10)] - base[("mrr", 10)])
                out.append(f"| {name} | {_fmt(s[('hit1', 10)])} | {_fmt(s[('mrr', 10)])} | {_fmt(s[('hit', 10)])} | {delta} | {tag} |")
            out.append("")
    return "\n".join(out)
