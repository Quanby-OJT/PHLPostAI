# PHLPost answer pipeline: notes for the end-to-end embedder eval

Read-only read of the PHLPost clone, branch `dev`, commit `78125551d943371f90fb125b6b8c13a8ea313603`
(2026-12-09, from the user's git bundle). Nothing in the repo was changed. Every reference
below is checked by `scripts/verify_pipeline_notes.py --clone <path>` (and by a test when
`PHLPOST_CLONE` is set): it opens the file, goes to the line and requires the quoted text on it.

Reference format: ``path:line`` | text that must appear on that line | what it means for the eval.

## 1. Routing (which questions reach the LLM)

| Reference | On that line | Meaning |
|---|---|---|
| `apps/backend/src/modules/v1/customer/inquiry-routing.ts:11` | `const TOOL_ROUTES` | tracking, rates and scam go to tools; every other category, postal-id (except a status question) and service-info included, goes to retrieval. |
| `apps/backend/src/modules/v1/customer/inquiry-routing.ts:17` | `export function routeForCategory` | A postal-id question about application status gets the fixed `postal-id-status` reply, not retrieval (line 18). Eval questions must not be status questions. |
| `apps/backend/src/modules/v1/customer/customer-chat.service.ts:221` | `const category = result.fallbackUsed` | The category comes from the classifier model (`classifyInquiry`); only if it fails does the keyword fallback run. |
| `apps/backend/src/modules/v1/customer/customer-chat.service.ts:390` | `private fallbackCategory` | Keyword fallback: tracking check first, then `classifyInquiryCategory`. |
| `apps/backend/src/modules/v1/customer/customer-chat.service.ts:50` | `export function classifyInquiryCategory` | Regex fallback, English only. Order matters: complaint, scam, postal-id, rates, tracking, service-info, other. A service question using "send", "post" or "delivery" is service-info. Words such as "rate", "price", "cost", "package" divert to tools. Question routing checks (task 2.3) must use both the classifier path and this fallback. |
| `apps/backend/src/modules/v1/customer/postal-id-guidance.ts:9` | `const STATUS_WORDS =` | Status words (next line), own-application words (line 11) and eligibility (line 13). Ported to `src/retrieval_eval/e2e_routing.py`; a test compares the patterns with the clone. |
| `apps/backend/src/config/env.config.ts:168` | `.default("track,tracking,trace,where is my,nasaan ang,nasaan na,nasan na,asan na")` | Default tracking keywords that the fallback checks before the regex categories. |
| `apps/rag/app/classification.py:45` | `"scam": "a suspicious message, call, link, or seller` | Classifier rule: scam wins over tracking and postal-id. Questions on the scam article are therefore left out of the LLM set. |
| `apps/rag/app/generation.py:1928` | `def get_classifier_client` | The classifier call is a model call in the RAG service (`classify_inquiry`, line 1996). Routing of a new question can only be fully confirmed with the live model; the keyword fallback can be confirmed offline. |

## 2. Retrieval

| Reference | On that line | Meaning |
|---|---|---|
| `apps/rag/app/generation.py:540` | `async def _translate_for_retrieval` | **Important.** When the reply or query language is not English (`needs_translation`, `reply_language.py:77`), the question is translated to English by the chat model before retrieval. So the embedder sees an English search query, not the original ceb/ilo/fil question. This weakens the retrieval gap we measured on native-language questions. The retrieval-only eval and this run are therefore not measuring the same thing for non-English questions. |
| `apps/rag/app/generation.py:581` | `retrieval_query = language.with_retrieval_hint(` | The translated query (plus an optional hint) goes to retrieval. The raw question is still what the generation prompt sees (lines 665-666, `question=query`). |
| `apps/rag/app/retrieval.py:42` | `def reciprocal_rank_fusion` | Score is the sum of weight / (rrf_k + rank). |
| `apps/rag/app/retrieval.py:135` | `pool = max(top_k, self._settings.retrieval_candidate_pool)` | Candidate pool per arm. |
| `apps/rag/app/config.py:247` | `retrieval_top_k: int = Field(alias="RETRIEVAL_TOP_K", default=5` | Top 5 chunks go into the answer path by default. |
| `apps/rag/app/config.py:254` | `retrieval_vector_weight` | 0.5 / 0.5 weights (lines 254-255), pool 20 (line 256), `rrf_k` 60 (line 258). |
| `apps/rag/app/chunks.py:79` | `APPROVED_KNOWLEDGE_PREDICATE = """EXISTS (` | **Both retrieval arms only return chunks whose document is an approved version of an active Knowledge Article.** A plain documents-and-chunks load returns nothing. The corpus loader must create one article with one approved version per chunk (found when the first offline service run retrieved zero chunks). |
| `apps/backend/src/modules/v1/customer/customer-language.ts:66` | `{ replyRules: "postal-id" as const }` | The customer path sends `replyRules: "postal-id"` for every question the classifier files under postal-id. |
| `apps/rag/app/reply_language.py:49` | `RETRIEVAL_HINTS = {"postal-id": "Postal ID application requirements"}` | **Every postal-id retrieval query gets " (Postal ID application requirements)" appended** (`with_retrieval_hint`, line 83), in English, for all languages. That pulls fee, renewal and validity questions toward the application article for both embedders and narrows the gap between them on postal-id. The run keeps the hint because it is the shipped behaviour, and the report says so. |
| `apps/rag/app/chunks.py:104` | `1 - (chunks.{column} <=> $1::vector) AS similarity` | Vector arm: cosine similarity from pgvector. Padding bge-m3 does not change it. |
| `apps/rag/app/chunks.py:124` | `WHERE chunks.tsv @@ websearch_to_tsquery('english', $1)` | Keyword arm ANDs terms (known: nearly inert for full questions). Same for both arms. |
| `apps/rag/app/config.py:265` | `rerank_enabled: bool = Field(alias="RERANK_ENABLED", default=False)` | Reranking is off by default; keep it off. |
| `apps/rag/app/embeddings.py:24` | `class EmbeddingsClient` | OpenAI-only client with the pinned model and `dimensions` argument. The embedder swap must replace this class's behaviour for both chunks and queries. |
| `apps/rag/app/config.py:16` | `PINNED_EMBEDDING_MODEL = "text-embedding-3-large"` | Pinned model; `embedding_model` is a `Literal` (line 86), so a settings change alone cannot select bge-m3: the patch must change that field or the client. |
| `apps/rag/app/config.py:400` | `def _require_pinned_embedding_dimensions` | Rejects any dimension other than 1536. This is why bge-m3 is padded. |
| `apps/rag/app/embeddings.py:72` | `async def assert_embedding_dimensions` | Boot guard: column dimension must equal the setting. Padded bge-m3 passes it. |
| `packages/db/src/schema.ts:23` | `dataType: () => "vector(1536)"` | The column type. Unchanged by the eval. |

## 3. Prompt, generation and model choice

| Reference | On that line | Meaning |
|---|---|---|
| `apps/rag/app/generation.py:112` | `_SYSTEM_PROMPT = (` | Grounded prompt: use only the numbered context blocks, cite as [n], otherwise reply exactly "I don't know." |
| `apps/rag/app/generation.py:226` | `def _format_context` | Chunks are numbered [1..n]. |
| `apps/rag/app/reply_language.py:87` | `def instruction(self)` | For non-English replies the prompt adds "Write the answer in <language>, even though the context blocks are in English", plus a glossary of terms kept untranslated. The context may in fact be a ceb/ilo chunk in our v2 corpus; this sentence is then wrong for those chunks. Same for both arms, but the report should mention it. |
| `apps/rag/app/config.py:95` | `generation_model: str = Field(alias="GENERATION_MODEL", default="gpt-4o-mini"` | Default generation model. |
| `apps/rag/app/providers.py:257` | `def route(` | **Confound.** The router sends a request to the strong model (default `claude-opus-4-8`, `config.py:104`) when the query is long (`ROUTING_QUERY_LENGTH_THRESHOLD`, line 130, default 240 chars) or when the top similarity is below `ROUTING_MIN_TOP_SIMILARITY` (line 134, default 0.2, applied at `providers.py:266`). Similarity scales differ between embedders, so the two arms could be routed to different generation models. The run must pin one model (set the strong-model key empty so every request routes cheap, or set the threshold to 0) and record the model per record. |
| `apps/rag/app/generation.py:461` | `async def _route(` | The same router also serves the translation call (line 545 inside `_translate_for_retrieval`). |
| `apps/rag/app/generation.py:1604` | `class ChatRequest(BaseModel):` | Request shape: `query`, `k`, `persist` (use `false`), `language`, `queryLanguage`, `glossary`, `replyRules` (`postal-id`). The eval should send `language` and `queryLanguage` as the app does. |

## 4. "I don't know" paths and the groundedness gate

| Reference | On that line | Meaning |
|---|---|---|
| `apps/rag/app/generation.py:78` | `I_DONT_KNOW_ANSWER = "I don't know."` | Fixed refusal string (English only, even for ceb/ilo/fil replies). |
| `apps/rag/app/generation.py:234` | `def _is_i_dont_know` | Detection: exact match of a few strings, including "hindi ko alam", "wala ko kahibalo", "diak ammo". A refusal phrased any other way is not counted by the repo. The judge's behaviour flag should be used, not only this field. |
| `apps/rag/app/generation.py:884` | `if not used_chunks:` | No usable chunk: refusal without calling the model. Under a different embedder this can only happen on an empty result, so it should be rare. |
| `apps/rag/app/generation.py:975` | `self._agentic is not None` | **The groundedness gate runs only in agentic mode.** The default profile is `baseline` (`config.py:306`, `PROFILE_EXPANSION` at line 25 sets `rag_mode: "linear"`), so with defaults there is no gate, no grade/rewrite loop, and groundedness is just "has citations" (line 1003-1004). The run guide must say which profile is used. Proposal and design assume a gate, so this needs a decision before task 3.1: run the default `baseline` (cheaper, what ships by default) or `agentic` (adds grader, rewriter and verifier calls, more cost and more variance). |
| `apps/rag/app/generation.py:684` | `async def _grounding_gate` | Gate: verdict, one strict regeneration, re-verdict, otherwise refusal. Checker failure ships the draft. |
| `apps/rag/app/agentic.py:306` | `async def groundedness_verdict` | The verifier is an LLM call over the answer and the used chunks. |
| `apps/rag/app/generation.py:144` | `def calculate_answer_confidence` | Confidence = top retrieval similarity x grounded (0 or 1). |
| `apps/backend/src/modules/v1/customer/customer-chat.service.ts:632` | `const threshold = input.confidenceThreshold ?? 0.7` | **Second refusal path, outside the RAG service.** On the customer path, any answer with confidence below 0.7 is turned into a low-confidence reply. Confidence uses raw similarity, whose scale differs by embedder. If the eval calls the RAG `/chat` endpoint directly (planned), this rule is not applied; the records must keep `confidence` and `retrievalScore` so the report can show how many answers per arm the 0.7 rule would have turned into refusals. |

## 5. Caching and persistence

| Reference | On that line | Meaning |
|---|---|---|
| `apps/rag/app/config.py:175` | `cache_enabled: bool = Field(alias="CACHE_ENABLED", default=True)` | Response cache is on by default and has a semantic layer that embeds queries (`response_cache.py:12`, threshold `config.py:178`). Run with `CACHE_ENABLED=false`, and `freshEvaluation` (`generation.py:1616`) true, or arms and repeated runs will leak into each other. |
| `apps/rag/app/generation.py:1615` | `persist: bool = Field(default=True)` | Use `persist: false` to avoid conversation rows. |
| `apps/rag/app/generation.py:1616` | `fresh_evaluation: bool = Field(default=False, alias="freshEvaluation")` | Per-request flag; set true so the response cache is bypassed. |
| `apps/rag/app/generation.py:666` | `context=_format_context(used_chunks), question=query` | The generation prompt gets the original (untranslated) question. |
| `apps/rag/app/generation.py:1003` | `groundedness_result = grounding or {` | Without the gate, groundedness is just "has citations, not degraded, not I don't know". |

## 6. Consequences for the plan

1. **Query translation (section 2)** means non-English questions are searched in English. The e2e result answers "does the final answer change", and the gap may be smaller than the retrieval-only gap. Report it; do not hide it.
2. **Profile (section 4)**: default `baseline` has no groundedness gate. Decided 2026-12-11: run `baseline` (what ships by default, cheaper, less variance); the gate is not part of the comparison. An `agentic` run can follow later.
3. **Model pinning (section 3)**: the router can send arms to different models. Pin it.
4. **Cache off (section 5).**
5. **Corpus loading (section 2)**: chunks must be attached to approved Knowledge Articles or retrieval is empty. `eval_e2e/load_corpus.py` does this.
6. **Postal ID hint (section 2)**: postal-id questions are searched with an English hint appended. Same for both arms; mention it when reading postal-id results.
7. **Customer 0.7 confidence rule (section 4)** is outside the RAG service; keep `confidence` in the records.
