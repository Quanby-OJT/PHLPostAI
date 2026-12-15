# PHLPost multilingual retrieval evaluation

Standalone, offline tool that compares embedders and keyword methods for English, Filipino, Cebuano and Ilocano (`en`, `fil`, `ceb`, `ilo`).
It lives in the PHLPost repository only as a tool: it is not part of the app, the pnpm workspace or CI, and it must never modify the app code, schema or database. The end-to-end run works on a throwaway copy of the repo and on `phlpost_e2e_*` databases only.
Results, decisions and the team guide: `../../docs/embedding-evaluation/README.md`.

## Data-handling rule

Only **synthetic, public, or approved knowledge-base text** may be used in this project: datasets, chunk snapshots, fixtures and anything sent to a hosted model.
No real customer messages, names, phone numbers, email addresses or tracking numbers. The OpenAI reference embedder is the only hosted candidate; send it only synthetic or approved text.
Until native-speaker review exists, every question is `unreviewed` and every result is **provisional**.

## Setup (Python 3.12 or 3.13)

```bash
bash scripts/setup.sh            # creates .venv with pinned dependencies (pyproject.toml)
source .venv/bin/activate
```

Pass a path to put the venv elsewhere: `bash scripts/setup.sh /tmp/eval-venv`.

## Run

```bash
pytest                                        # unit tests
python -m retrieval_eval build-chunks         # data/source/knowledge.yaml -> data/chunks.json
python -m retrieval_eval build-dataset        # data/source/questions.yaml -> data/dataset.json
python -m retrieval_eval validate             # schema, coverage, expected chunks, personal data, hashes
python -m retrieval_eval dataset-report       # provisional label, reviewed/unreviewed counts, drops
python -m retrieval_eval drop-unretrievable --results results.json --out data/dataset.filtered.json
```

```bash
python -m retrieval_eval run --out results.json    # keyword methods plus every candidate; failures are reported, never scored zero
python scripts/check_models.py                     # real-weight check of the local models (see below)
```

```bash
python -m retrieval_eval report --results results.json --out report.md   # comparison report
python -m retrieval_eval compare-runs results-a.json results-b.json      # repeat-run check
```

Reranking (add-reranker-eval): rerank one first stage of a results file and report it beside the no-rerank baseline.

```bash
python -m retrieval_eval run --chunks data/v2/chunks.json --dataset data/v2/dataset.json --out results.json
python -m retrieval_eval rerank --results results.json --first-stage bge-m3-dense:dense --window 20 \
    --rerankers <name> ... --chunks data/v2/chunks.json --dataset data/v2/dataset.json --out results-rerank.json
python -m retrieval_eval report --results results-rerank.json --dataset data/v2/dataset.json --out report.md
```

`--first-stage` is `<candidate>:<method>` (for example `bge-m3-dense:dense`, `bge-m3-dense+sparse:dense`,
`blink-multilingual-64M:dense`) or `keyword:<name>`. Rerankers implement `Reranker` in `rerank.py` and register in
`rerank.ALL_RERANKERS`. Registered: `bge-reranker-v2-m3` (Apache-2.0, raw logits, 512 tokens), `mxbai-rerank-large-v2`
(Apache-2.0, 2B), `tencent-yuanbao-reranker-v1.5-2b` (yes minus no logit; its LICENSE file was read: Apache-2.0 with the Qwen3-4B base under
its own terms) and `jina-reranker-v3.5` (CC BY-NC 4.0, `trust_remote_code`; only the reviewed commit `e8a93f33` loads, from a
local snapshot whose Python files must match the reviewed SHA-256; it is listwise, so scores depend on the other
candidates, and a one-line shape fix is applied to the model's `rerank`, see the adapter docstring). Add your own with `--plugin`. All load in float32
by default; check real weights with `python scripts/check_rerankers.py` (needs the `models` extra, GPU recommended). Scores are
cached under `cache/rerank/` by reranker config, first stage, window and dataset hashes, so a repeat run does not
load the model. Failing rerankers are reported as not evaluated, never as zero.

The whole evaluation in one command (first stages, reranking, report, optional repeat check, read-only check that your
PHLPost clone did not change): `python scripts/run_reranker_eval.py --out-dir runs/<date> --repeat --repo <path to clone>`.
Results go to `results.json` (one rerank block per first stage) and `report.md`; add `--reuse-results` to skip the embedding step.

See `docs/reading-the-report.md`, `docs/adding-a-candidate.md` and `docs/adding-a-reranker.md`.

## Runner

- Metrics (`metrics.py`): hit rate, MRR, precision@k, recall@k and nDCG@k at k = 5 and 10, plus Hit@1 (key `hit1`), defined in the module docstring. Results files carry all of them; the report tables still show Hit, MRR, P and R.
- Candidates (`adapters.py`): OpenAI `text-embedding-3-large` (hosted, needs `OPENAI_API_KEY`, synthetic text only), EmbeddingGemma 2 (task prefixes, float32, finite check), BGE-M3 (dense, and dense plus sparse at 0.4/0.2), blink-multilingual-64M, multilingual-e5-small (`query: ` and `passage: ` prefixes), paraphrase-multilingual-MiniLM-L12-v2 (128-token limit) and voyage-4-nano (needs `trust_remote_code`, so it only loads the pinned commit `587d8d6d`, whose code was read), Qwen3-Embedding-0.6B (card's query instruction, no document prefix). Mistral-Multimodal-Embed-1B was tried and removed: its fixture scores were far below the others.
- Keyword methods: Postgres `english` and `simple` on a throwaway local cluster (`pgkeyword.py`, needs a PostgreSQL server install and `.[postgres]`), and BM25 (`bm25.py`) on `simple`-style tokens.
- Fusion (`fusion.py`): reciprocal rank fusion, 50/50. RRF constant 60 and 50/50 weights match the PHLPost repo's defaults; the repo fuses a pool of 20 per arm, this tool 50.
- A candidate that cannot load or errors is returned as `not_evaluated` with its error.

To use a Postgres you already run (for example the repo's Docker one) instead of a host install, pass an admin DSN:
`python -m retrieval_eval run --pg-dsn "postgresql://USER:PASS@localhost:5432/postgres" --out results.json`.
It creates a temporary database named `retrieval_eval_scratch_<random>`, loads only the synthetic chunks there, and drops it afterwards. The user needs `CREATEDB`. It never reads or writes any other database, so no `db:migrate` or `db:seed` is needed. For a fully separate server: `docker run --rm -d -p 55432:5432 -e POSTGRES_PASSWORD=eval postgres:16`.

### Installing the model libraries and checking real weights

The model libraries are large and the weights come from huggingface.co, so they are not in the default setup:

```bash
bash scripts/setup.sh .venv-models
.venv-models/bin/pip install -e ".[models,openai]"
.venv-models/bin/python scripts/check_models.py            # add --openai with OPENAI_API_KEY set
```

It prints versions, vector sizes, finite checks and scores per candidate. EmbeddingGemma 2 is multimodal and needs `torchvision` and `Pillow`, which the `models` extra installs. It uses only the synthetic data in `data/`.

## Dataset

- `schema/dataset.schema.json` and `schema/chunks.schema.json` define the formats. `data/sample/dataset.sample.json` is a small example.
- `data/source/knowledge.yaml` is **synthetic** stand-in knowledge text (invented fees, hours and durations). Each section becomes one chunk whose id is the sha256 of its NFC-normalized, whitespace-collapsed text. If you swap in exported PHLPost chunks, use the same normalization as the repo's golden set so the ids match.
- `data/source/questions.yaml` holds the question drafts: 32 per language (en, fil, ceb, ilo), 8 per use case, 4 code-switched per language. They reference chunks by key; `build-dataset` resolves keys to ids. The questions were drafted by a model and are all `unreviewed`.
- **Chunk snapshot 2** (`data/v2/`, for the reranker evaluation `add-reranker-eval`): the 28 chunks above plus 100 synthetic distractor chunks from `data/source/distractors.yaml` (25 invented, on-topic postal articles in en, fil, ceb and ilo, marked `distractor: true`). No question expects a distractor, and the validator refuses one that does. The questions and expected chunks are identical to snapshot 1; the dataset version becomes `0.1.0+chunks.2` and `chunk_snapshot_hash` changes, while `content_hash` (questions only) stays the same. Never compare results across snapshots. Rebuild with:

  ```bash
  python -m retrieval_eval build-chunks --source data/source/knowledge.yaml --source data/source/distractors.yaml --snapshot-version 2 --out data/v2/chunks.json
  python -m retrieval_eval build-dataset --chunks data/v2/chunks.json --out data/v2/dataset.json
  python -m retrieval_eval validate --chunks data/v2/chunks.json --dataset data/v2/dataset.json
  ```

  Run on it with `run --chunks data/v2/chunks.json --dataset data/v2/dataset.json`. Snapshot 1 (`data/chunks.json`, `data/dataset.json`) stays the default and unchanged, so the earlier embedding runs still reproduce.
- Edit questions only in the drafts file, bump `version`, then rebuild. The build refuses changed questions under an old version, and `validate` fails on a stale hash.
- To mark a question reviewed, give it `review: {status: reviewed, reviewer_role: ..., date: YYYY-MM-DD}` in the drafts.
- `drop-unretrievable` takes the ranked results of every candidate that ran successfully (`{candidate: {question_id: [chunk ids]}}`) and drops questions that no candidate retrieves in the top k. Drops are listed in the dataset's `dropped` field and counted in the report. Do not pass in candidates that failed.

## Checking the PHLPost repo stays untouched

If you have a local clone (read-only use only):

```bash
bash scripts/check_repo_unchanged.sh snapshot /path/to/PHLPost   # before setup or a run
bash scripts/check_repo_unchanged.sh verify   /path/to/PHLPost   # after; fails on any change
```

## Layout

- `src/retrieval_eval/` package code
- `tests/` unit tests
- `scripts/` setup and safety scripts

## End-to-end embedder eval (add-e2e-embedder-eval)

- Verdict rule: `docs/e2e-verdict-rule.md` (all thresholds; read by `verdict_rule.py`).
- Pipeline notes: `docs/e2e-pipeline-notes.md`; check them with `python scripts/verify_pipeline_notes.py --clone <clone>`.
- Question set: `python -m retrieval_eval build-e2e` writes `data/e2e/questions.json` (192 questions, 48 per language, retrieval-routed, English reference answers, all unreviewed); `python -m retrieval_eval validate-e2e` checks it.
- Run support (group 3): `scripts/run_e2e_pilot.py` (one command for the whole pilot on the user's machine), `docs/e2e-run-guide-windows.md` (what it does, for reference), `scripts/run_e2e_arm.py` (records per arm), `scripts/e2e_pilot_report.py` (tokens and projected cost). The PHLPost copy patch is `scripts/e2e/phlpost-copy.patch` (it changes only `apps/rag` in a throwaway copy).
- Full run (group 6): `python scripts/run_e2e_pilot.py --full ...` (same command and work folder as the pilot), writes `runs/full-run-report.md` and `full-results.zip`.
- Judging and verdict (group 4): `python scripts/e2e_judge.py export --runs <runs>` writes blind items (`judging/judge/`, with `RUBRIC.md` from `docs/e2e-judging-rubric.md`) and a private key (`judging/private/key.json`, never shown to the judge); `import` validates and stores the judge's JSONL; `verdict` applies the registered rule and writes `report.md`, `verdict.json` and `translated-queries.tsv`. It refuses on missing judgments, changed answers, mismatched arms, failed answers, or a rule edited after the export.
- Language check (group 5): `uv pip install fasttext-predict huggingface-hub`, then `python scripts/e2e_langid.py map-check` (read the observed labels first), `replies --runs <runs>` (writes `judging/langcheck.json`, shown in the verdict report as agreement with the judge) and `dataset` (flags questions and chunks whose language differs from their label, changes nothing). Config and thresholds: `data/langid/label_map.json`; known samples: `data/langid/samples.json`.
