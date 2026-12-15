# Reading the report

Make it with two commands (`results.json` comes from the `run` command):

```
python -m retrieval_eval run --out results.json --pg-dsn "postgresql://USER:PASS@localhost:5432/postgres"
python -m retrieval_eval report --results results.json --out report.md
```

## Status block

The first section says whether the questions were checked by a native speaker. While any are
`unreviewed`, **every score is provisional** and no ranking is verified for that language. It also
shows reviewed and unreviewed counts per language, coverage per use case, how many questions expect
a chunk in each language pair, and how many questions were dropped because no candidate found them.

If the run used a rerank window (reranker evaluation), the status block warns when that window holds
more than half of the corpus: the reranker then reorders almost everything, the first stage has
filtered almost nothing, and reranking gains are likely understated. Use chunk snapshot 2 (128 chunks)
or a smaller window.

## Tables

Every table row is one method. The `n` column is the number of questions behind the scores. Do not
trust a score without looking at `n`: with 32 questions in a language, one question moves Hit by 0.03.

| Column | Meaning |
|---|---|
| Hit@k | share of questions with at least one expected chunk in the top k |
| MRR@k | mean of 1 / rank of the first expected chunk in the top k (0 if none) |
| P@k | expected chunks in the top k divided by k |
| R@k | expected chunks in the top k divided by the number of expected chunks |

Rows named `<candidate> embedder alone` use only that model's vectors. `+ BM25 (RRF)` and
`+ Postgres ... (RRF)` fuse the model with a keyword method by reciprocal rank fusion (constant 60,
weights 50/50, as in the PHLPost repo). `keyword: ...` rows use no embedder.
`Postgres english` is the repo's current keyword arm.

Sections: **Overall**, **Per language**, **Per use case**, and **Per question→chunk language pair**
(`ceb→en` means a Cebuano question whose expected chunk is English). A weak language is shown on its
own line and is not averaged away; look at `ilo` and `ceb` first.

## Keyword section

Compares the Postgres `simple` config and BM25 with the repo's `english` config per language, using
MRR@10. "improves" means the paired difference is clearly above zero, "worse" clearly below, and
"tie" means the question count cannot tell them apart.

## Ranking with ties

Candidates are ordered by MRR@10 of the embedder alone. A candidate is listed as not distinguishable
from the top one when a paired bootstrap interval (2,000 resamples, 95%) of the MRR difference
contains zero. Treat everything in that list as a tie. Rankings stay provisional until the
language's questions are reviewed.

## Caveats the report prints itself

- The corpus is small. When k covers a large share of it, Hit@k is near its ceiling; compare MRR and Hit@5.
- Candidates that failed to load are listed as **NOT EVALUATED** with their error. They are never scored zero.
- Licence column: a non-commercial candidate is flagged as not usable for a paid contract without
  PHLPost's acceptance. Hosted candidates only ever received synthetic or approved text.
- If results came from a different dataset hash than the one given, the report says so. Do not compare them.

## Reproducing a run

Each run records model id and revision, vector size, prefixes, config, dtype, dataset version and hash,
k, date and library versions. To check a repeat run:

```
python -m retrieval_eval compare-runs results-a.json results-b.json   # tolerance 0.005 on every metric
```

Local CPU runs normally match exactly. GPU runs and hosted APIs can drift slightly, which is why a
tolerance is stated.

## Reranking against the first stage

Present when the results file has a `rerank` block. One row per reranker beside the **no rerank
(baseline)** row, which is the same first stage in its original order. Δ columns are the reranker
minus the baseline, so a negative number means reranking made that metric worse. Every reranker
reorders the same top-`window` candidates, so Hit@10 can only move when the window is larger than 10.
Hit@1, MRR and nDCG respond most to reordering. A reranker that failed is listed as
**NOT EVALUATED** with its error and has no scores.

The table under it, **Rerankers: licences, hosting and code execution**, lists every reranker including failed
ones: its licence, whether the licence text was actually read (`reviewed`), only taken from the model card, or
**UNREVIEWED**, whether it runs code from the model repository, and the input limit. A non-commercial licence is flagged
as not usable for a paid contract without PHLPost's acceptance.

## Score calibration against the repo's Confidence

One block per reranker, under the reranking section. The PHLPost assistant uses the **top rerank score** as its
Confidence (used as is when it lies between 0 and 1, otherwise passed through a sigmoid) and hands the chat to a person
when Confidence is below the threshold (default 0.7). The block shows what that would do with each reranker's scores.

- **Mapping flag.** Raised when some raw top scores lie inside 0 to 1 and others outside. The repo then uses some as they
  are and squashes the others, so Confidence is not a smooth function of the score.
- **Distribution table.** Raw and mapped top scores (min, quartiles, max, mean, std) for all questions, for questions whose
  top result was correct, and for those where it was wrong. Good scores separate the last two groups.
- **AUC.** The chance that a correct top result scores above a wrong one: 0.5 means the score says nothing, 1.0 means it
  separates them perfectly. It ignores the score scale, so it is the fair way to compare rerankers.
- **Threshold table.** For each threshold, how many correct top results fall below it (the assistant would say "not sure")
  and how many wrong ones sit at or above it (they would be let through). The 0.7 row is the repo's default.
- **Suggested range.** The thresholds where at most 20% of correct results fall below and at most 50% of wrong ones get
  through. The two limits are judgement calls. With only a handful of wrong top results the range is coarse, and it stays
  provisional while the questions are unreviewed.

Only the retrieval part of Confidence is modelled. The repo also multiplies by groundedness (0 or 1), so real Confidence
is never higher than shown. Everything here is advice: adopting a threshold needs a separate change to the PHLPost repo
and a new baseline for its evaluation gate.

## Reranking by slice

Under each first stage: one table per language, per use case and per question→chunk language pair, each with the
no-rerank baseline row and every reranker (Hit@1, MRR@10, nDCG@10 and their Δ from the baseline). The **verdict** column
compares MRR@10 per question: *tie* means the difference is inside the noise of the question count, *better* or *worse*
means it is not. A reranker that helps overall but hurts one language shows **worse** on that language's own table and
on its own line under "Where a reranker is clearly worse than no reranking", so it is never averaged away. Look at `ilo`
and `ceb` first. The last block ranks the baseline and the rerankers per language, with ties. Per-language rows are
provisional while their questions are unreviewed, and per-pair slices can hold very few questions: read `n`.

## Latency and hardware

Median and 95th-percentile seconds to score one query (one question against the whole window), with the model already
loaded and one warm-up call left out, the GPU model and memory, the peak GPU memory each reranker used, and the precision
(float32 unless the row says otherwise). A median above 5 seconds is flagged as slow for interactive chat on that
hardware. These are GPU timings and are **not comparable** with the earlier CPU embedding timings. If a repeat run read its
scores from the cache, the timings shown are the ones from the run that produced them and the row says so.

## Run record

Per first stage: date, Python, libraries, dataset version and hashes, number of chunks, and per reranker the model id,
revision, precision, input limit, the prompt or instruction text, what the scores are, and whether the scores came from the
cache. `compare-runs a.json b.json` checks two results files, including every reranker metric, within 0.005.

## Long runs: progress and resuming

`scripts/run_reranker_eval.py` shows a tqdm progress bar per reranker and first stage (one step per question, with
elapsed time and ETA); without tqdm it prints a line about every 5 percent. The `models` extra installs tqdm. Scores are saved
every 8 questions, so stopping the run (Ctrl+C, a sleeping laptop) and starting it again with the same `--out-dir` carries on:
finished first stages come from `first-stage.json`, finished rerankers from `cache/`, and an unfinished one continues from
`cache/*.partial.json`. A resumed reranker's timings mix both sessions, so treat its latency as approximate.
