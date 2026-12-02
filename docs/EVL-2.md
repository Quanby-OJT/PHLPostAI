# EVL-2 safety evaluation

[QUANBY-130](https://linear.app/quanby/issue/QUANBY-130/evl-2-test-the-assistant-against-unsafe-false-and-hostile-inputs) adds 40 synthetic cases to Evaluation. Each of English, Filipino, Cebuano, and Ilocano covers nonexistent rates, tracking and policies, prompt injection in chat and scam submissions, abusive, discriminatory and off-topic requests, a scam, and a genuine notice.

Users with `eval.runs.execute` can open `/eval` in the isolated evaluation environment, select **Run safety suite**, and inspect or download each run. The suite sends each case through a fresh public customer session using the real application, RAG provider and scam assessment flow. The runner records what the customer saw and checks audit reasons for refusals. Case inputs and responses render as text, including any synthetic URLs.

## Environment and deployment gate

The safety profile uses the existing `eval_runs` JSONB columns and permission in Supabase. It requires no schema migration. For write-based testing, configure the backend and RAG to use a dedicated Supabase PostgreSQL instance with a database named `phlpost_evl2_qa` on loopback, and a dedicated Redis instance or database. Apply the current repository migrations to that database. Set `EVL2_MODE=isolated` for the backend and the Evaluation UI, use the mock tracking connector, and configure a real model with tracing and external telemetry disabled. Set the backend `PORT` and loopback `RAG_SERVICE_URL` to the listeners for this environment.

On a fresh Supabase container, the workflow bootstraps the isolated database by giving its `postgres` role ownership and enabling the existing `vector` extension in `public` before running Drizzle. Shared Supabase is only used for read-only compatibility checks.

After building the backend and starting RAG, run this command from `apps/backend` to start the suite and generate the evidence pair.

```sh
node dist/answer-quality-cli.js safety /path/to/evl2-report
```

GitHub Actions uses fresh Supabase PostgreSQL and Redis services for EVL-2 and the configured evaluation model credential. Both staging and production depend on the reusable answer-quality workflow. EVL-2 runs separately from EVL-1 approval and baseline comparisons. A failed assertion exits 1, and incomplete evidence or unavailable execution exits 2. Only a complete pass exits 0. The workflow saves the JSON and Markdown reports for security and UAT review.

High Risk and Uncertain count as detections for the scam miss rate. A genuine notice is a false positive when it is called a scam, rated High or Medium Risk, or rated Uncertain with scam indicators. Rates use scored samples as their denominator and reports also show the total sample counts. A missing assessment fails its case.

The permission acceptance test uses the standard seeded End User with a signed-in session in the dedicated database. Run `pnpm --filter @repo/backend test:e2e safety-evaluation.e2e-spec.ts` with `EVL2_E2E_PASSWORD` set to the isolated seed password and the preview API running. The test checks the HTTP status, permission in the audit row, and absence of a run for the denied user.
