# End-to-end embedder comparison

> PROVISIONAL: questions and reference answers are model-drafted and not reviewed by native speakers; ceb and ilo results are provisional.

## Verdict

**A difference is not shown on this data.** Neither embedder is called better. "Not shown" does not mean "equal".

| | Value |
|---|---|
| Pass rate, openai-text-embedding-3-large | 94.8% |
| Pass rate, bge-m3-padded-1536 | 90.6% |
| Pooled gain (candidate minus baseline) | -0.042 (needs at least 0.10) |
| Paired interval (95%, 10000 resamples, seed 20261211) | [-0.083, +0.000] (lower bound must be above 0) |
| Largest allowed drop in one language | 0.10 |
| Questions x runs judged | 192 x 1 (of 1 generated) |

Reasons: pooled gain -0.042 is below 0.10; interval [-0.083, +0.000] does not exclude zero.

**Detectable gap.** On these questions the interval is about ±0.042 wide, so a gap smaller than roughly 0.04 cannot be told from zero. The bar of 0.10 is a chosen practical threshold, not a measured one.

## Pass rate by language

| Language | Questions | openai-text-embedding-3-large | bge-m3-padded-1536 | Gap | Worse than allowed |
|---|---|---|---|---|---|
| en | 48 | 95.8% | 95.8% | +0.000 | no |
| fil | 48 | 100.0% | 97.9% | -0.021 | no |
| ceb | 48 | 100.0% | 91.7% | -0.083 | no |
| ilo | 48 | 83.3% | 77.1% | -0.062 | no |

Share of answers passing each check:

| Arm | Grounded | Behaviour correct | Language correct |
|---|---|---|---|
| openai-text-embedding-3-large | 96.9% | 95.8% | 99.5% |
| bge-m3-padded-1536 | 96.9% | 94.3% | 94.8% |

## Does retrieval explain the difference?

Questions split by which arm had the source chunk in the context it was given (in at least half of the runs). Reported, not part of the rule.

| Source chunk retrieved by | Questions | Pass rate openai-text-embedding-3-large | Pass rate bge-m3-padded-1536 |
|---|---|---|---|
| bge-m3-padded-1536 only | 2 | 0.0% | 100.0% |
| openai-text-embedding-3-large only | 7 | 85.7% | 0.0% |
| both | 183 | 96.2% | 94.0% |
| neither | 0 | n/a | n/a |

## Wrong "I don't know"

Answers that said "I don't know" (every question in this set can be answered from the corpus). "With source" counts those where the source chunk was in the context.

| Arm | Language | Answers | I don't know | With source in context |
|---|---|---|---|---|
| openai-text-embedding-3-large | en | 48 | 1 | 1 |
| openai-text-embedding-3-large | fil | 48 | 0 | 0 |
| openai-text-embedding-3-large | ceb | 48 | 0 | 0 |
| openai-text-embedding-3-large | ilo | 48 | 0 | 0 |
| bge-m3-padded-1536 | en | 48 | 1 | 0 |
| bge-m3-padded-1536 | fil | 48 | 1 | 0 |
| bge-m3-padded-1536 | ceb | 48 | 2 | 0 |
| bge-m3-padded-1536 | ilo | 48 | 1 | 0 |

Records with a wrong refusal although the source chunk was available: openai-text-embedding-3-large: r1:en-e2e-n31

## Translated versus untranslated query (descriptive, not part of the verdict)

Non-English questions only. Retrieval is measured for all of them. An untranslated answer is generated and judged only where the retrieved context differs from the translated run; where it does not differ, the translated answer's result is used. Pass rates cover only the questions that have an untranslated result, so both pass columns use the same questions.

| Embedder | Language | Questions | Context changed | Source retrieved (translated) | Source retrieved (untranslated) | Pass (translated) | Pass (untranslated) | Untranslated answers missing |
|---|---|---|---|---|---|---|---|---|
| openai | fil | 48 | 48 | 100.0% | 79.2% | 100.0% | 79.2% | 0 |
| openai | ceb | 48 | 48 | 100.0% | 64.6% | 100.0% | 62.5% | 0 |
| openai | ilo | 48 | 48 | 95.8% | 52.1% | 83.3% | 56.2% | 0 |
| bge-m3-padded | fil | 48 | 41 | 97.9% | 85.4% | 97.9% | 85.4% | 0 |
| bge-m3-padded | ceb | 48 | 45 | 93.8% | 75.0% | 91.7% | 75.0% | 0 |
| bge-m3-padded | ilo | 48 | 48 | 95.8% | 66.7% | 77.1% | 64.6% | 0 |

## Judging consistency

67 records (10.0% of all) were judged twice. The two passes agree on pass/fail for 100.0%; per field: grounded 100.0%, behaviour 100.0%, language 100.0%. Mean score gap 0.00.

## Language check (GlotLID) against the judge

Not run: no `langcheck.json` next to the judgments (run `scripts/e2e_langid.py replies`).

## Notes

- The bge-m3 arm used vectors zero-padded from 1024 to 1536 dimensions. This is not the production migration.
- Judging was done offline by Claude, blind to the embedder; the same judge read the reference answers, so judge and question writer share blind spots.
- Rule hash `5ecc43605b90` from `docs/e2e-verdict-rule.md`; pass means grounded AND behaviour_correct AND language_correct.
- Arms compared: openai-text-embedding-3-large vs bge-m3-padded-1536, same chunk snapshot `0cb8eef92d12` and question set `2a0aa42e5152`, model gpt-4o-mini.
