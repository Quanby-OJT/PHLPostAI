# PHLPost Export Bundle format

Version 1 · ADM-6 · TS §3.4 Data Portability, §4.20 · PRD "Portability"

An Export Bundle is PHLPost's data and configuration packed in documented,
machine-readable formats, so PHLPost can move to another provider without
PHLPost's help. This document is the format specification delivered with the
export feature. Table, column, setting-key, and event-kind names are the
DOMAIN-MODEL.md names.

## 1. Requesting and downloading

A user with `privacy.exports.create` selects one or more data sets on the
**Data exports** screen (`/exports`) or calls `POST /v1/privacy/exports` with
`{"datasets": [...]}`. The request is queued and audited with its scope
(`privacy.export.requested`). A background job builds the bundle, then it is
available for download with a SHA-256 checksum.

Download: `GET /v1/privacy/exports/{id}/download` (binary, `application/gzip`).
The response carries `x-content-sha256`, which is the same value as the
bundle's `checksum`.

| Response | Meaning                                                                                         |
| -------- | ----------------------------------------------------------------------------------------------- |
| 200      | Archive follows. The download is audited (`privacy.export.downloaded`) before any byte is sent. |
| 404      | No such bundle.                                                                                 |
| 409      | The bundle is not ready yet (`queued`, `building`, or `failed`).                                |
| 410      | The bundle has expired. Its file has been removed; the request record and checksum remain.      |
| 403      | The caller lacks `privacy.exports.create`. The denial is audited (`rbac.denied`).               |

If the database role cannot read a table a data set needs (for example, row-level security filters every row for a role that does not own the table), the export never produces a partial bundle. The request is refused before anything is queued, with an error that names the table and no row is written. A bundle that hits the same block during its build is marked `failed` with the code `TABLE_NOT_READABLE`, and that failure is audited (`privacy.export.failed`).

Data sets: `knowledge`, `rates`, `settings`, `conversations`, `events`,
`scam`, `audit`. Each may be selected once.

## 2. Archive

- File name: `phlpost-export-<bundle id>.tar.gz`.
- A gzip-compressed POSIX ustar archive. Unpack with `tar -xzf` on Linux and
  macOS, or any archiver that reads `.tar.gz` (7-Zip, WinRAR).
- Every entry sits under one folder, `phlpost-export/`.
- Entries are regular files only. Files are UTF-8.

### Verifying a bundle

1. Compare the archive's SHA-256 with the bundle `checksum`:
   `sha256sum phlpost-export-<id>.tar.gz`.
2. Open `phlpost-export/manifest.json`. Its `files` array lists every file
   except itself, with `bytes` and `sha256`. Each listed file can be checked
   the same way.
3. `manifest.json` gives `rowCounts`, one entry per table written. Each count
   matches the number of lines in the matching JSON Lines file.

## 3. Layout

| Path                                       | Content                                                                         | Data set      |
| ------------------------------------------ | ------------------------------------------------------------------------------- | ------------- |
| `manifest.json`                            | Format version, bundle id, scope, row counts, file hashes                       | always        |
| `README.md`                                | Short orientation                                                               | always        |
| `knowledge/articles.jsonl`                 | `knowledge_articles`                                                            | knowledge     |
| `knowledge/article-versions.jsonl`         | `knowledge_article_versions`, with `body_file` pointing at its Markdown file    | knowledge     |
| `knowledge/versions/<article_id>/v<n>.md`  | Body of each version, with front matter                                         | knowledge     |
| `knowledge/knowledge-gaps.jsonl`           | `knowledge_gaps`                                                                | knowledge     |
| `rates/rate-batches.jsonl`                 | `rate_batches`                                                                  | rates         |
| `rates/rate-entries.jsonl`                 | `rate_entries`                                                                  | rates         |
| `settings/assistant-settings.json`         | `assistant_settings` (every key, including escalation and retention settings)   | settings      |
| `settings/prompts.json`                    | The RAG prompt catalog (section 6)                                              | settings      |
| `settings/status-explanations.jsonl`       | `status_explanations`                                                           | settings      |
| `settings/inquiry-categories.jsonl`        | `inquiry_categories`                                                            | settings      |
| `settings/kpi-definitions.jsonl`           | `kpi_definitions`                                                               | settings      |
| `conversations/conversations.jsonl`        | `conversations`                                                                 | conversations |
| `conversations/messages.jsonl`             | `messages` (stored masked content)                                              | conversations |
| `conversations/escalations.jsonl`          | `escalations`, without `contact`                                                | conversations |
| `conversations/escalation-transfers.jsonl` | `escalation_transfers`                                                          | conversations |
| `conversations/tracking-lookups.jsonl`     | `tracking_lookups`                                                              | conversations |
| `conversations/feedback.jsonl`             | `feedback`: one customer rating per conversation, with its masked comment       | conversations |
| `events/interaction-events.jsonl`          | `interaction_events`                                                            | events        |
| `scam/scam-submissions.jsonl`              | `scam_submissions`                                                              | scam          |
| `scam/scam-assessments.jsonl`              | `scam_assessments`                                                              | scam          |
| `scam/scam-reports.jsonl`                  | `scam_reports`                                                                  | scam          |
| `scam/risk-indicators.jsonl`               | `risk_indicators`                                                               | scam          |
| `scam/scam-patterns.jsonl`                 | `scam_patterns`: known scam patterns and their signatures                       | scam          |
| `scam/official-contacts.jsonl`             | `official_contacts`                                                             | scam          |
| `audit/audit-log.jsonl`                    | `audit_log`                                                                     | audit         |
| `schema/<table>.schema.json`               | JSON Schema for each table (one per JSON Lines file, plus settings and prompts) | with its data |

Only the files for selected data sets are present.

## 4. Formats

**JSON Lines** (`.jsonl`): one JSON object per line, UTF-8, `\n` line endings.
Keys are the column names of the table, in snake_case, exactly as the
DOMAIN-MODEL.md lists them. Every row of a file validates against its schema
file. Rows are in primary-key order.

**Schema files** (`schema/<table>.schema.json`): JSON Schema draft 2020-12. The
schema is generated from the live database columns at export time, so it always
describes the bundle it sits in. Its `x-file` property names the data file it
describes. `additionalProperties` is `false`: no undocumented keys appear.

**JSON** (`.json`): `settings/assistant-settings.json` is an array of rows.
`settings/prompts.json` is an array of prompt entries. Both are UTF-8 and
pretty-printed.

**Markdown** (`.md`): one file per knowledge article version. The front matter
is YAML with JSON-quoted values: `title`, `article_id`, `version`, `language`,
`status`, `approved_at`. The body after the closing `---` is the version text
exactly as stored.

### Value conventions

| PostgreSQL type                       | JSON form                                                                            |
| ------------------------------------- | ------------------------------------------------------------------------------------ |
| `uuid`, `text`, `varchar`             | string                                                                               |
| `integer`, `bigint`, `smallint`       | number (an integer; a value beyond the JavaScript safe range is written as a string) |
| `real`, `double precision`, `numeric` | number                                                                               |
| `boolean`                             | `true` / `false`                                                                     |
| `timestamp with time zone`            | ISO 8601 in UTC, millisecond precision, e.g. `2026-12-02T06:54:59.332Z`              |
| `date`                                | `YYYY-MM-DD`                                                                         |
| `jsonb` / `json`                      | the stored JSON value                                                                |
| SQL `NULL`                            | `null` (the schema allows it only for nullable columns)                              |

Timestamps are stored in UTC. Reports use Asia/Manila; the bundle does not
re-zone them.

## 5. Privacy and content rules

- **Conversations are exported in the stored form.** Personal data is masked
  before it is stored, so the bundle contains the masked text and not the
  original. `manifest.json` says so: `"conversationContent": "stored-masked"`.
- **Audit entries** are exported as stored, including `before` and `after`
  values.
- **Escalation contact details are not exported.** `escalations.contact` is
  encrypted with a key that is not part of the bundle, so the column is omitted.
- **Scam pattern signatures** are exported as stored. They include an embedding vector, which is tied to the model named in `signature.embeddingModel`, so it is only meaningful with that model.
- **Credentials and sessions are never exported**: users, accounts, sessions,
  verifications, two-factor secrets, API keys, customer session tokens.

## 6. Prompts

The RAG service's prompts are code in `apps/rag/app/`, not database rows.
`settings/prompts.json` is generated from that source by
`apps/rag/scripts/export_prompt_catalog.py`, committed to the backend as a
generated module, and read by the export.

The catalog holds every system prompt the service sends to a model. Each one is
found by scanning the source for system messages (a dict with `"role": "system"`,
or a `("system", ...)` template tuple), not by name, so a prompt added under any
name is included. Constants, inline strings, concatenation, f-strings, and
builder functions are all followed to their text. Parts that depend on runtime
data stay in the text as `{placeholders}`, and the entry is marked `dynamic`.
Named prompt constants and prompt versions that are not sent directly are
included too.

Each entry records the module, the constant or function name, its
`kind` (`system_prompt`, `prompt`, or `version`), the text, and `dynamic`. A test
in `apps/rag/tests` fails if the committed module is out of date, or if a system
message in the source is not in the catalog.

Prompt text is also part of the source code, so it reaches PHLPost with the
source turnover (PRD §3.5, §6.9).

## 7. Expiry

Each built bundle is available for `EXPORT_RETENTION_DAYS` days (default 7) after
it completes. After that, the file is removed and the bundle's status becomes
`expired`. A download attempt after expiry returns 410 and also removes the file
if it is still present. The `export_bundles` row, its scope, checksum, and
history stay, so the request remains in the record. An hourly job expires the
bundles that are due.

## 8. Storage

Where an archive is kept depends on `EXPORT_STORAGE_DRIVER`:

- `local` (default, development): written to `EXPORT_STORAGE_DIR` (default `./var/exports`). The file is written to a `.partial` name and renamed on success.
- `s3`: written to the S3 bucket `EXPORT_S3_BUCKET`, as the object `<EXPORT_S3_PREFIX><bundle id>.tar.gz` (prefix default `exports/`). The upload is a multipart upload, and the object appears only when the upload completes, so a half-written archive is never visible. An aborted upload leaves no object.

S3 settings: `EXPORT_S3_REGION` (default `us-east-1`), `EXPORT_S3_ENDPOINT` (unset for AWS S3; set it for an S3-compatible server such as MinIO), `EXPORT_S3_FORCE_PATH_STYLE` (set `true` for MinIO and most self-hosted servers). Credentials come from the standard AWS variables (`AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`) or the instance role. They are never stored in configuration files. The app fails at startup if the S3 driver is selected without a bucket.

Memory: uploads send 8 MiB parts, with at most two in flight, so the upload path holds about 16 MiB whatever the bundle size. Reads stream the object to the client.

Operations: enable default encryption on the bucket, restrict access to the export role, and block public access. Expired bundles are deleted by the expiry job (section 7), not by a bucket lifecycle rule, so the database and the bucket stay consistent. An upload that a crash leaves incomplete is aborted by the hourly job once it is older than the stale-build window (6 hours); S3 would otherwise keep and bill its parts. The export role needs `s3:ListBucketMultipartUploads` on the bucket and `s3:AbortMultipartUpload` on the export prefix, in addition to the object permissions above.

## 9. Not in version 1

Every table in the schema is in one of three groups.

**Excluded on purpose.** Credentials and sessions are never exported: `users`, `accounts`, `sessions`, `verifications`, `two_factor`, `api_keys`, `idempotency_keys`, and `customer_sessions` (which holds token hashes). Derived caches are rebuilt from source data: `embedding_cache`, `context_cache`, `graph_extraction_cache`, `caption_cache`. `reembed_migrations` is operational state. `export_bundles` holds the export records themselves.

**Open decisions.** Each needs a decision before it can be exported:

- Configuration: `channels`; `roles`, `permissions`, `user_roles`, `role_permissions`.
- Corpus content: `documents`, `chunks`, `ingestion_jobs`, `job_documents`, `page_images`. These are the uploaded source files and their derived chunks. Embeddings are tied to one model.
- Scam evidence: `scam_submission_images`, the uploaded screenshots as binary data. Its table uses row-level security, so the export would refuse it at request time.
- Reports: `report_schedules`, `report_files`, and management summaries.
- Evaluation: `golden_items`, `eval_runs`, `eval_baselines`.
- Logs: `integration_log`. The PRD names logs as portable, so this needs a decision on content and retention.
- Per-user and live state: `dashboard_layouts`, `agent_presence`.

Importing a bundle into another system is out of scope (ticket ADM-6).
