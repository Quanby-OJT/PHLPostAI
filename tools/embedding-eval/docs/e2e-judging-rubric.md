# Judging rubric for the end-to-end embedder comparison

This file is copied next to every judging export. The judge (Claude, offline) reads it, then the
exported items, and writes one judgment per item. The judge never sees which embedder produced an
answer and must not try to guess it. Do not open the private key file while judging.

## What an item holds

- `question`, `language` (the language the question is written in), `expected_behaviour` (always `answer`
  in this set: the corpus can answer every question), `reference_answer` (drafted from the source chunk,
  unreviewed) and `source_chunks` (the chunk(s) the answer should come from);
- `context`: the numbered chunks the assistant was given, in order (`[1]` in an answer means context item 1);
- `answer`: what the assistant replied.

## The three yes/no fields

Each field is `true` or `false`. A question **passes** only when all three are `true`
(the rule in `docs/e2e-verdict-rule.md`).

| Field | `true` when | `false` when |
|---|---|---|
| `grounded` | Every concrete claim in the answer (amounts, fees, steps, documents, places, times, limits) is supported by the numbered `context`. An answer that makes no factual claim (for example "I don't know") is grounded. | Any claim is absent from `context` or contradicts it, even if it happens to be true in the real world or appears only in `source_chunks`. |
| `behaviour_correct` | The answer addresses what was asked and agrees with `reference_answer` on the facts that matter. A short answer is fine if what it says is right and it does not leave out the main fact the question asks for. | The assistant says it does not know, refuses, or hands off although the question is answerable; or the main fact is missing or wrong; or the answer is about something else. A wrong "I don't know" is `false` even when the right chunk was not in `context`: the comparison is about the final answer. |
| `language_correct` | The reply is written in the question's `language` (en English, fil Filipino/Tagalog, ceb Cebuano, ilo Ilocano). Names, amounts, form names and a few untranslated terms in another language are fine. | The reply is mainly in another language, or is so mixed that a native reader would find it hard to follow. When unsure about ceb or ilo, judge by what you can read and say so in `note`. |

## The score

`score` is a number from 0 to 1 for overall answer quality: 0 is wrong or unusable, 0.5 partly right
or missing something that matters, 1 fully right and clear. It is reported but does not decide pass or
fail.

## Output

One JSON object per line (JSONL), exactly these keys:

```json
{"item_id": "item-0001", "grounded": true, "behaviour_correct": true, "language_correct": true, "score": 1.0, "note": "optional, up to 300 characters"}
```

- `item_id` must be an id from the export; every item needs exactly one judgment.
- The three fields must be JSON booleans (not strings or 0/1); `score` a number from 0 to 1.
- Any other key, a missing key, an unknown or repeated `item_id` makes the import reject the file.
- Judge every item on its own, in any order. Some items are exported twice on purpose
  (to measure how consistent the judging is); give each copy its own judgment without looking for the twin.
