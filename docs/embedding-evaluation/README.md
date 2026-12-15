# Embedding, reranker and end-to-end evaluation

Evidence and tools for one question: **should PHLPost move its retrieval from OpenAI `text-embedding-3-large` to BAAI/bge-m3, and does a reranker help?** Everything was measured on a **synthetic** knowledge base with **model-drafted questions that no native speaker has reviewed**, so all results are provisional (most of all Cebuano and Ilocano).

- Read first: [`final-report.md`](final-report.md) (all three evaluations, with the open points before any decision).
- The answer-quality test alone: [`reports/e2e-full-2026-12-11/RESULT.md`](reports/e2e-full-2026-12-11/RESULT.md).
- Code, data and scripts: [`../../tools/embedding-eval/`](../../tools/embedding-eval/).

## What it found, in five lines

1. In retrieval-only tests bge-m3 beats OpenAI (MRR@10 0.860 against 0.726), mostly for Filipino, Cebuano and Ilocano questions whose answer chunk is in English.
2. Behind PHLPost's translate-to-English step that advantage does not reach the final answers: 90.6% against 94.8% pass rate on 192 judged questions, verdict "not shown" under a rule fixed before the run.
3. No tested reranker improved on bge-m3 alone.
4. The translate step matters more than the embedder: switching it off costs about 20 points on non-English questions.
5. Open: native-speaker review, hosting cost of bge-m3, a knowledge base with documents in several languages, Ilocano answer quality.

## How the team can use it

| You want to | Do this |
|---|---|
| Understand or defend the decision | Read `final-report.md`; the tables come from the files in `reports/`. |
| Test a new embedder or reranker for retrieval | Follow `tools/embedding-eval/docs/adding-a-candidate.md` or `adding-a-reranker.md`, then `python -m retrieval_eval run` / `rerank` / `report` (commands in the tool's README). Compare only runs on the same chunk snapshot. |
| Re-check answer quality after a pipeline change (new embedder, prompt, model, translation step) | Run the end-to-end evaluation (below). It uses the repo's own RAG service, so it tests what customers get. |
| Reuse the judging method | `tools/embedding-eval/docs/e2e-judging-rubric.md` (rubric), `e2e-verdict-rule.md` (rule fixed before running), `scripts/e2e_judge.py` (blind export, import, paired verdict). |
| Add real PHLPost questions or approved chunks | Edit `data/source/*.yaml`, rebuild with `python -m retrieval_eval build-chunks / build-dataset / build-e2e`, validate, and run again. Never use real customer messages or personal data. |

### Set up (once)

```bash
cd tools/embedding-eval
uv venv && uv pip install -e ".[dev]"      # Python 3.12 or 3.13
pytest                                      # 365 tests, about 1 minute, no models needed
```

Model libraries (torch, sentence-transformers, FlagEmbedding) are an optional extra: `uv pip install -e ".[models,openai]"`. Weights are downloaded from huggingface.co.

### Run the end-to-end evaluation

Needs git, uv, Docker with your PostgreSQL container, a local Redis, an OpenAI key (`OPENAI_API_KEY`, or in `apps/rag/.env`), and for bge-m3 a few GB of downloads. It never touches the real repo or databases: it clones the repo into a work folder **outside** it, applies `tools/embedding-eval/scripts/e2e/phlpost-copy.patch` (changes only `apps/rag` in that copy) and uses databases named `phlpost_e2e_*`.

```bash
cd tools/embedding-eval
python scripts/run_e2e_pilot.py --phlpost-repo <path to this repo> --work <folder outside the repo> --check-only
python scripts/run_e2e_pilot.py --phlpost-repo <repo> --work <folder> --price-in 0.15 --price-out 0.60            # 10-question pilot, about 0.01 USD
python scripts/run_e2e_pilot.py --full --runs 1 --phlpost-repo <repo> --work <folder> --price-in 0.15 --price-out 0.60   # all 192 questions, about 0.10 USD, an estimated 30 to 40 minutes
python scripts/e2e_judge.py export --runs <folder>/runs --judge-runs r1
```

Then give `<folder>/runs/judging/judge/` (and nothing else) to a **separate** Claude session with no other context and have it follow `JUDGE-INSTRUCTIONS.md`; never show it `private/key.json`. Finish with:

```bash
python scripts/e2e_judge.py import  --runs <folder>/runs <folder with judgments-*.jsonl>
python scripts/e2e_judge.py verdict --runs <folder>/runs        # writes report.md and verdict.json
```

Prices above are gpt-4o-mini's at the time (0.15 and 0.60 USD per million tokens); check them. The run is resumable: running the same command again continues.

## Rules to keep

- Synthetic, public or approved text only; no real customer data. Only the OpenAI embedder and the pipeline's own OpenAI calls are hosted.
- Do not point any of it at production databases. The run checks that database names start with `phlpost_e2e_`.
- Fix `docs/e2e-verdict-rule.md` before a run; the verdict step refuses if it changed after the export.
- Licences: `jina-reranker-v3.5` is **CC-BY-NC (non-commercial)**: not usable for a paid contract. Others tested are MIT or Apache-2.0 (check each model card before adopting).
- Keep results provisional until native speakers have reviewed the Cebuano and Ilocano questions.

## Keeping it working

- The PHLPost patch was written for commit `78125551` of `dev` and applies cleanly to `7812555` (checked 2026-12-15). If `apps/rag` changes, run `git apply --check` first; `scripts/verify_pipeline_notes.py --clone <repo>` checks that the pipeline facts in `docs/e2e-pipeline-notes.md` still hold (test with `PHLPOST_CLONE=<repo> pytest`).
- Not wired into CI or the pnpm workspace (no `package.json`). If wanted, a path-filtered job running `pytest` in `tools/embedding-eval` is enough; the model and end-to-end runs need a GPU, Docker and an OpenAI key, so they stay manual.
- Raw records of the full run (answers, retrieved chunks, 734 judgments, the private key) are about 2 MB and are not in the repository; they are in the project folder `reports/e2e-full-2026-12-11/`. Attach them to a release or the team drive if an audit trail is needed.
