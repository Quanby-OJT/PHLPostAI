# End-to-end embedder eval: run guide for Windows

> PROVISIONAL: questions and reference answers are model-drafted and not reviewed by native speakers; ceb and ilo results are provisional.

## Quick start: one command

Needs git, uv, Docker with your PostgreSQL container (`philpost_ai-postgres`) running, and your local Redis (the one `evl1-local.ps1` uses, port 6380). Your OpenAI key is read from `OPENAI_API_KEY` or from `apps/rag/.env` of your PHLPost repo.

```powershell
python scripts/run_e2e_pilot.py --phlpost-repo C:\path\to\PHLPost --work C:\work\e2e --price-in <USD per 1M input tokens> --price-out <USD per 1M output tokens>
```

Add `--check-only` first if you want it to check your machine and stop. The script makes the throwaway copy and applies the patch, builds the environment (bge-m3 needs a few GB of downloads), creates two throwaway databases, loads the corpus for each embedder, starts and stops the service for each of the four arms, runs the 10 pilot questions and writes the report. If anything stops it, it says what to do; running the same command again continues where it stopped. At the end it prints the path of `pilot-results.zip`: send me that file. Your PHLPost repo is only read.

### Full run (after you have said go)

Same command and the same `--work` folder, with `--full` added. It keeps the pilot's records as run 1 for those questions and asks only for what is missing: all 192 questions three times per translated arm, the retrieval-only pass for the untranslated arms, and untranslated answers (three runs) only for the non-English questions whose retrieved context changed. It stops with a list if anything failed or is missing, and running it again continues. At the end it prints `full-results.zip`: send me that file.

```powershell
python scripts/run_e2e_pilot.py --full --phlpost-repo C:\path\to\PHLPost --work C:\work\e2e --price-in 0.15 --price-out 0.60
```

Everything below is what the script does, for reference when something stops and you want to see why. You do not need to follow it by hand.

---

You run the PHLPost answer pipeline once per arm, on a **throwaway copy** of the repo and **throwaway databases**. Your real repo, schema and database are not touched. The PowerShell snippets set plain environment variables; the same steps were run end to end on Linux against a stand-in provider (bash equivalent), but the PowerShell text itself has not been run by me, so tell me if a line fails.

An **arm** is an embedder (`openai` or `bge-m3-padded`) with the query translation on or off:

| Arm | Service switch | Database |
|---|---|---|
| openai, translated | `EVAL_TRANSLATE_QUERY=true` | `phlpost_e2e_openai` |
| openai, untranslated | `EVAL_TRANSLATE_QUERY=false` | `phlpost_e2e_openai` |
| bge-m3-padded, translated | `EVAL_TRANSLATE_QUERY=true` | `phlpost_e2e_bge` |
| bge-m3-padded, untranslated | `EVAL_TRANSLATE_QUERY=false` | `phlpost_e2e_bge` |

The run script refuses to record anything when the service reports a different embedder, translate switch, profile, cache, rerank or model than the arm you named.

## 1. Throwaway copy of the PHLPost repo

```powershell
git clone --branch dev <path or url of your PHLPost repo> C:\work\phlpost-e2e
cd C:\work\phlpost-e2e
git apply --ignore-whitespace <path>\dist\e2e-phlpost-copy.patch
git status --short   # expect 4 modified files in apps/rag/app, plus apps/rag/eval_e2e and one new test
cd apps\rag
uv sync
uv run pytest tests/test_e2e_embedder.py   # 6 passed
```

The patch changes only `apps/rag`: it allows the model name `BAAI/bge-m3+pad1536` (vectors zero-padded from 1024 to 1536, evaluation only), adds the switch `EVAL_TRANSLATE_QUERY`, adds an `evalTrace` block to `/chat` and `/retrieve` answers, and adds `eval_e2e/load_corpus.py`.

## 2. bge-m3 locally (only for the bge arms)

Fetch the model on your machine (this sandbox cannot reach huggingface.co):

```powershell
uv pip install FlagEmbedding==1.4.2 torch==2.15.0 transformers==5.27.0
uv run python -c "from FlagEmbedding import BGEM3FlagModel; BGEM3FlagModel('BAAI/bge-m3', use_fp16=False)"
```

The corpus loader writes the hub commit it used into `corpus-bge.json`. Keep the same cache for both bge arms. Set `EVAL_BGE_REVISION` to the full commit hash if you want it pinned.

## 3. Two throwaway databases

Use your local Docker PostgreSQL (the one `evl1-local.ps1` uses, port 5433). The names must contain `e2e`; the loader refuses any other.

```powershell
$pw = docker exec philpost_ai-postgres printenv POSTGRES_PASSWORD
$pwe = [uri]::EscapeDataString($pw)
foreach ($db in 'phlpost_e2e_openai','phlpost_e2e_bge') {
  docker exec philpost_ai-postgres psql -U postgres -c "CREATE DATABASE $db"
  $env:DATABASE_URL = "postgresql://postgres:$pwe@127.0.0.1:5433/$db"
  pnpm.cmd --filter @repo/db exec drizzle-kit migrate
}
```

## 4. Environment for one arm

Dot-source or paste this in the PowerShell window that will run the service. Change the three marked values per arm.

```powershell
$env:DATABASE_URL = "postgresql://postgres:$pwe@127.0.0.1:5433/phlpost_e2e_openai"   # arm database
$env:EMBEDDING_MODEL = 'text-embedding-3-large'                                       # or 'BAAI/bge-m3+pad1536'
$env:EVAL_TRANSLATE_QUERY = 'true'                                                    # or 'false'
$env:REDIS_URL = 'redis://127.0.0.1:6380/11'
$env:RAG_SERVICE_TOKEN_SECRET = 'e2e-local-secret-e2e-local-secret'
$env:OPENAI_API_KEY = ((Get-Content -LiteralPath .env | Where-Object { $_ -match '^OPENAI_API_KEY\s*=' } | Select-Object -First 1) -split '=',2)[1].Trim().Trim('"').Trim("'")
$env:TRACING_PROVIDER = 'langsmith'; $env:LANGSMITH_API_KEY = 'e2e-placeholder'; $env:LANGSMITH_TRACING = 'false'
$env:RAG_PROFILE = 'baseline'              # decided: no groundedness gate, as shipped
$env:CACHE_ENABLED = 'false'               # the response cache has a semantic layer; it must be off
$env:GENERATION_MODEL = 'gpt-4o-mini'
$env:ANTHROPIC_API_KEY = ''                # no strong model
$env:ROUTING_MIN_TOP_SIMILARITY = '0'      # never route to the strong tier because of a low similarity
$env:ROUTING_QUERY_LENGTH_THRESHOLD = '100000'
$env:PROVIDER_BUCKET_ENABLED = 'false'; $env:PROVIDER_PROBE_ENABLED = 'false'
$env:RATE_LIMIT_CHAT = '1000/minute'; $env:RATE_LIMIT_DEFAULT = '1000/minute'
```

Run these from `apps\rag` (the `.env` read above is that folder's file).

## 5. Load the corpus (once per embedder)

```powershell
uv run python -m eval_e2e.load_corpus --chunks <retrieval-eval>\data\v2\chunks.json --stamp <runs>\corpus-openai.json
```

Use `--reset` to empty and reload. For the bge database use the bge environment and `--stamp <runs>\corpus-bge.json`. This embeds the 128 chunks of snapshot 2 (28 knowledge chunks and 100 distractors) and attaches each to an approved Knowledge Article, because the repo's retrieval only returns approved content.

## 6. Start the service and run an arm

```powershell
# window 1, apps\rag, arm environment set
.\.venv\Scripts\python.exe -m uvicorn --factory app.main:create_app --host 127.0.0.1 --port 18030
```

```powershell
# window 2, in the retrieval-eval folder
$env:RAG_SERVICE_TOKEN_SECRET = 'e2e-local-secret-e2e-local-secret'
python scripts/run_e2e_arm.py --arm openai --translate on --run-id r1 --out runs/e2e --corpus-stamp runs/corpus-openai.json --pilot
```

Flags: `--arm openai|bge-m3-padded`, `--translate on|off` (must match the service), `--mode chat|retrieve`, `--run-id`, `--out`, `--corpus-stamp`, `--pilot` (the 10 pilot questions), `--ids <file>` (a JSON list of question ids), `--url`, `--model` (default `gpt-4o-mini`), `--profile` (default `baseline`). Re-running the same command continues where it stopped and asks again only for questions that failed.

## 7. The pilot (task 3.4)

For each embedder, with its corpus loaded:

1. Service with `EVAL_TRANSLATE_QUERY=true`: `--translate on --run-id r1 --pilot` (chat).
2. Stop the service, set `EVAL_TRANSLATE_QUERY=false`, start it again, then run `--translate off --mode retrieve --run-id r1 --pilot` and `--translate off --run-id r1 --pilot` (chat).

Then write the report and send me `runs\e2e` (the whole folder) or just the report:

```powershell
python scripts/e2e_pilot_report.py --out runs/e2e --report runs/e2e/pilot-report.md --price-in <USD per 1M input tokens> --price-out <USD per 1M output tokens>
```

Give the real prices from your provider page. Without them the report uses assumed gpt-4o-mini prices and says so. The full run does not start until you have read the projected cost and said go.

## What can go wrong

- `STOPPED: translate switch is ...`: the service was started with the other setting. Restart it with the right `EVAL_TRANSLATE_QUERY`.
- `STOPPED: answered by ...`: a different model answered. Check the three routing variables in section 4.
- `chunks: []` or every answer is "I don't know": the corpus was not attached to approved articles (reload with the patched loader) or the database in `DATABASE_URL` is not the arm's database.
- The service refuses to start with a dimension error: the database was not migrated, or `EMBEDDING_DIMENSIONS` was changed. It stays 1536 for both embedders.
