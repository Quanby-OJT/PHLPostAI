# Pre-registered verdict rule for the end-to-end embedder comparison

Status: **registered before any pilot or full run** (change `add-e2e-embedder-eval`).
All numbers live in the one fenced block below. The verdict code reads them from this
file (`src/retrieval_eval/verdict_rule.py`) and nowhere else, so changing a number here
is the only edit needed. Change them **before the full run**, never after seeing results;
the report prints the rule hash, and a run whose hash differs from the registered one is flagged.

The thresholds are **chosen practical thresholds, not measured ones**. 0.10 is a judgment
call: roughly the gap that would justify a migration, and about the smallest gap 192
questions can show. It was kept at 0.10 by the user's decision and is easy to change.

```verdict-rule
version: 1
arms:
  candidate: bge-m3-padded-1536
  baseline: openai-text-embedding-3-large
# A question passes when the judge marks it grounded, behaviour correct and language correct.
pass_definition: grounded AND behaviour_correct AND language_correct
min_pooled_gain: 0.10        # candidate pass rate minus baseline pass rate, pooled over all languages
max_language_drop: 0.10      # no language may be worse for the candidate by more than this
ci:
  method: paired bootstrap over questions (percentile)
  level: 0.95
  resamples: 10000
  seed: 20261211
  must_exclude_zero: true    # lower bound must be above 0
unit_of_analysis: question   # both arms answer the same questions, so differences are paired per question
reported_not_gating:
  - retrieval-win strata (only one arm had the source chunk in context vs both or neither)
  - wrong "I don't know" rate per arm and language
```

## How the verdict reads

- **Much better on this data**: gain >= `min_pooled_gain`, the interval's lower bound is above 0,
  and no language is worse by more than `max_language_drop`. Still provisional.
- **Not shown on this data**: gain below the bar, or the interval includes zero. Neither
  embedder is called better, and "not shown" is not "equal".
- **Language regression**: a language is worse for the candidate by more than `max_language_drop`.
  The report names it and the verdict is not "much better".

## Caveats the report must repeat

- Questions and reference answers are model-drafted and not reviewed by native speakers;
  ceb and ilo verdicts are provisional.
- With 192 questions and a pass rate near 0.7, a gap of 0.10 is detectable only roughly.
- The bge-m3 arm uses zero-padded vectors; this is not the production migration.
