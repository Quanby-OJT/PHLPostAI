"""Pre-registered verdict rule for the end-to-end embedder comparison.

Every threshold is read from docs/e2e-verdict-rule.md (one fenced `verdict-rule`
block). No number is repeated in code, so editing that file is the only change
needed before the full run.
"""
from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass, field
from pathlib import Path

import yaml

from .common import PROJECT_ROOT

RULE_PATH = PROJECT_ROOT / "docs" / "e2e-verdict-rule.md"
_BLOCK = re.compile(r"```verdict-rule\s*\n(.*?)\n```", re.DOTALL)
_TOL = 1e-9


class RuleError(ValueError):
    pass


@dataclass(frozen=True)
class VerdictRule:
    candidate: str
    baseline: str
    min_pooled_gain: float
    max_language_drop: float
    ci_level: float
    ci_resamples: int
    ci_seed: int
    must_exclude_zero: bool
    pass_definition: str
    rule_hash: str
    source: str


@dataclass(frozen=True)
class RuleResult:
    verdict: str  # much-better | not-shown | language-regression
    gain_ok: bool
    interval_ok: bool
    regressed_languages: tuple[str, ...]
    reasons: tuple[str, ...] = field(default_factory=tuple)


def load_rule(path: Path | str | None = None) -> VerdictRule:
    p = Path(path) if path else RULE_PATH
    text = p.read_text(encoding="utf-8")
    m = _BLOCK.search(text)
    if not m:
        raise RuleError(f"{p}: no ```verdict-rule block found")
    block = m.group(1)
    try:
        raw = yaml.safe_load(block)
        ci = raw["ci"]
        rule = VerdictRule(
            candidate=str(raw["arms"]["candidate"]),
            baseline=str(raw["arms"]["baseline"]),
            min_pooled_gain=float(raw["min_pooled_gain"]),
            max_language_drop=float(raw["max_language_drop"]),
            ci_level=float(ci["level"]),
            ci_resamples=int(ci["resamples"]),
            ci_seed=int(ci["seed"]),
            must_exclude_zero=bool(ci["must_exclude_zero"]),
            pass_definition=str(raw["pass_definition"]),
            rule_hash=hashlib.sha256(block.strip().encode("utf-8")).hexdigest(),
            source=str(p),
        )
    except (KeyError, TypeError, ValueError) as exc:
        raise RuleError(f"{p}: malformed verdict-rule block: {exc!r}") from exc
    if not 0 < rule.min_pooled_gain <= 1 or not 0 <= rule.max_language_drop <= 1:
        raise RuleError("thresholds must be in (0, 1] for the gain and [0, 1] for the language drop")
    if not 0 < rule.ci_level < 1:
        raise RuleError("ci level must be between 0 and 1")
    return rule


def apply_rule(
    rule: VerdictRule,
    pooled_gain: float,
    ci_low: float,
    ci_high: float,
    language_gaps: dict[str, float],
) -> RuleResult:
    """Apply the rule to a pooled gain (candidate minus baseline), its paired interval and
    per-language gaps (same sign). A language regresses when its gap is below -max_language_drop."""
    if ci_low > ci_high:
        raise RuleError("interval is reversed")
    gain_ok = pooled_gain >= rule.min_pooled_gain - _TOL
    interval_ok = (ci_low > 0) if rule.must_exclude_zero else True
    regressed = tuple(sorted(l for l, g in language_gaps.items() if g < -rule.max_language_drop - _TOL))
    reasons = []
    if not gain_ok:
        reasons.append(f"pooled gain {pooled_gain:+.3f} is below {rule.min_pooled_gain:.2f}")
    if not interval_ok:
        reasons.append(f"interval [{ci_low:+.3f}, {ci_high:+.3f}] does not exclude zero")
    if regressed:
        reasons.append("worse by more than the allowed drop: " + ", ".join(regressed))
    if not gain_ok or not interval_ok:
        verdict = "not-shown"
    elif regressed:
        verdict = "language-regression"
    else:
        verdict = "much-better"
    return RuleResult(verdict, gain_ok, interval_ok, regressed, tuple(reasons))
