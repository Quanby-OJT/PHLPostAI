# End-to-end pilot report

> PROVISIONAL: questions and reference answers are model-drafted and not reviewed by native speakers; ceb and ilo results are provisional.

Measured on the pilot questions. The projection scales those measurements to the planned full run (192 questions x 3 runs per translated arm). Prices used: 0.15 USD per million input tokens and 0.6 USD per million output tokens.

## Setup and health

| Embedder | Records | Errors | I don't know | Degraded | Source chunk in context | Unknown chunks | Models | Translated |
|---|---|---|---|---|---|---|---|---|
| openai | 10 | 0 | 0 | 0 | 10/10 | 0 | gpt-4o-mini | 8 |
| bge-m3-padded | 10 | 0 | 0 | 0 | 10/10 | 0 | gpt-4o-mini | 8 |

## Measured tokens per question (translated arm)

| Embedder | Language | n | Answer in | Answer out | Translation in | Translation out |
|---|---|---|---|---|---|---|
| openai | en | 2 | 726 | 47 | 0 | 0 |
| openai | fil | 2 | 836 | 29 | 93 | 16 |
| openai | ceb | 3 | 841 | 25 | 96 | 15 |
| openai | ilo | 3 | 821 | 39 | 101 | 16 |
| bge-m3-padded | en | 2 | 731 | 28 | 0 | 0 |
| bge-m3-padded | fil | 2 | 836 | 45 | 93 | 15 |
| bge-m3-padded | ceb | 3 | 867 | 24 | 96 | 14 |
| bge-m3-padded | ilo | 3 | 820 | 37 | 101 | 16 |

## Translated versus untranslated context (pilot)

Non-English questions only (English is never translated). "Changed" counts any difference in the ordered list of retrieved chunks, because order changes the numbering the model sees; this is the conservative rule used to decide which untranslated answers are generated.

| Embedder | Questions | Ordered list changed | Chunk set changed | Source chunk lost without translation | Source chunk gained without translation |
|---|---|---|---|---|---|
| openai | 8 | 8 | 8 | 2 | 0 |
| bge-m3-padded | 8 | 7 | 6 | 0 | 0 |

English questions are never translated, so their context cannot change. The share above is measured on a handful of questions and is only a rough guide.

## Projected full run

| Embedder | Cost per question (translated) | Translated arm | Extra for untranslated answers | Total |
|---|---|---|---|---|
| openai | 0.00016 | 0.09 | 0.06 | 0.15 |
| bge-m3-padded | 0.00016 | 0.09 | 0.05 | 0.15 |

**Projected total: 0.30 USD** (answer generation and translation calls only; embedding calls and judging are not included. Judging is done offline by Claude and costs nothing on the provider account.)
Records to judge: about 654 (one run per translated arm, plus the changed untranslated answers).

The full run does not start until the user confirms this report.
