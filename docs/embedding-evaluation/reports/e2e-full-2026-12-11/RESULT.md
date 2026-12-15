# End-to-end answer evaluation: result (2026-12-11)

> **PROVISIONAL.** Questions and reference answers are model-drafted and not reviewed by native speakers; ceb and ilo results are provisional. The knowledge base is synthetic. One run per arm.

## Verdict (pre-registered rule): **a difference is not shown on this data**

Question: does the PHLPost answer pipeline give better final answers with bge-m3 (zero-padded to 1536 dimensions) than with OpenAI `text-embedding-3-large`?

| | OpenAI | bge-m3 (padded) |
|---|---|---|
| Pass rate (grounded and behaviour correct and language correct), 192 questions | 94.8% | 90.6% |
| Gain, bge-m3 minus OpenAI | | **-0.042** |
| Paired bootstrap 95% interval (10,000 resamples, seed 20261211) | | [-0.083, +0.000] |

The rule needed a gain of at least +0.10, an interval above zero and no language worse by more than 0.10. The gain is below the bar and the interval does not exclude zero, so neither embedder is called better. Nominally bge-m3 is slightly worse. No language crossed the -0.10 limit.

| Language | OpenAI | bge-m3 | Gap |
|---|---|---|---|
| en | 95.8% | 95.8% | 0.000 |
| fil | 100.0% | 97.9% | -0.021 |
| ceb | 100.0% | 91.7% | -0.083 |
| ilo | 83.3% | 77.1% | -0.062 |

## What drove the difference

- **Retrieval misses behind bge-m3.** The source chunk was in the 5 retrieved chunks for 190 of 192 questions with OpenAI and 185 of 192 with bge-m3. Both arms retrieved it for 183 questions; only OpenAI for 7; only bge-m3 for 2. The bge-m3 misses are mostly questions built to resemble a near-duplicate distractor chunk (for example "Can I use my Postal ID as proof of identity at a bank?" failed in all four languages). The assistant then answered "I don't know", often in English, which fails the behaviour and language checks.
- **Ilocano generation.** gpt-4o-mini writes poor Ilocano in both arms (garbled or contradictory answers). This is a generation problem, not an embedding problem.
- **Ranking is still better with bge-m3.** MRR@5 of the source chunk with translation: en 0.936 against 0.906, fil 0.931 against 0.901, ceb 0.878 against 0.867, ilo 0.905 against 0.821. The answer only needs the chunk to be among the five passed to the model, so better ranking does not become better answers here.

## Why this differs from the retrieval reports

The pipeline translates non-English questions to English with the chat model before retrieval. That removes most of the cross-language handicap OpenAI had in the retrieval reports. Without translation, bge-m3 retrieves better (source chunk in context 156 of 192 against 142), but without translation both arms lose a lot of answer quality.

## Translated against untranslated (descriptive, not part of the verdict)

Non-English questions. An untranslated answer was generated and judged only where the retrieved list changed; elsewhere the translated result stands in.

| Embedder | Language | Source retrieved, translated | Source retrieved, untranslated | Pass, translated | Pass, untranslated |
|---|---|---|---|---|---|
| OpenAI | fil | 100.0% | 79.2% | 100.0% | 79.2% |
| OpenAI | ceb | 100.0% | 64.6% | 100.0% | 62.5% |
| OpenAI | ilo | 95.8% | 52.1% | 83.3% | 56.2% |
| bge-m3 | fil | 97.9% | 85.4% | 97.9% | 85.4% |
| bge-m3 | ceb | 93.8% | 75.0% | 91.7% | 75.0% |
| bge-m3 | ilo | 95.8% | 66.7% | 77.1% | 64.6% |

Current pipeline (OpenAI with translation) against bge-m3 without translation: about 94% against 75% on non-English questions. Dropping translation to let bge-m3 shine would make answers worse.

## Process and checks

- Run: `run_e2e_pilot.py --full --runs 1`, cost 0.10 USD (answers and translation). Both arms: same chunk snapshot `0cb8eef92d12`, same question set `2a0aa42e5152`, model gpt-4o-mini pinned, profile baseline, cache off, no reranker. 0 failed records.
- Judging: 734 items (667 records plus 67 repeats), exported blind (no arm, run, score or token field), judged by a Claude Opus 5.5 session that had no access to this project's conversation, rubric in `tools/embedding-eval/docs/e2e-judging-rubric.md`. All 67 repeated items were judged the same way (agreement 100%, mean score gap 0.00).
- Rule: `tools/embedding-eval/docs/e2e-verdict-rule.md`, hash `5ecc43605b90`, unchanged since before the first run.
- Not done: GlotLID check of reply languages against the judge (needs `langcheck.json` from the user's machine); runs 2 and 3 (not needed: the gain is far from the +0.10 bar).

## Limits

Synthetic knowledge base; questions and reference answers written by a model, no native-speaker review; judge and question writer share a model family; one chat model (gpt-4o-mini); one run; bge-m3 vectors zero-padded (not the production migration); the knowledge base is almost all English documents with foreign-language questions, so mixed-language documents are barely tested; 13 of 34 new questions per language were deliberately aimed at near-duplicate distractors.

Full report with all numbers: `judging-report.md` next to this file.
