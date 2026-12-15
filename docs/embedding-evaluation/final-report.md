# Final report: embedder, reranker and end-to-end answer evaluations for PHLPost

*Date: 2026-12-11. Covers three evaluations run in this project: (1) multilingual retrieval of embedding models, (2) rerankers, (3) end-to-end answers of the PHLPost pipeline with OpenAI against bge-m3.*

> **PROVISIONAL.** The knowledge base is synthetic and the questions and reference answers were drafted by a model. No native speaker has reviewed any question, so every result, above all for Cebuano (ceb) and Ilocano (ilo), is provisional. The PHLPost repository, schema and database were never changed.

## Summary

1. **Retrieval alone favours bge-m3.** On 128 questions over a 128-chunk knowledge base, bge-m3 (dense) reaches MRR@10 0.860 against 0.726 for OpenAI `text-embedding-3-large`. The gap is in questions written in Filipino, Cebuano or Ilocano whose answer chunk is in English.
2. **That advantage does not reach the final answers.** The PHLPost pipeline translates non-English questions to English before retrieval. Behind that step, 192 judged questions gave a pass rate of 90.6% for bge-m3 against 94.8% for OpenAI (gain -0.042, 95% interval [-0.083, +0.000]). By the pre-registered rule, **a difference is not shown**; nominally bge-m3 is slightly worse. There is no answer-quality case for switching on this data.
3. **No reranker should be added.** Four rerankers lowered MRR@10 when they replaced the order of bge-m3 results (0.860 down to 0.777 to 0.822). Blending reranker and first-stage ranks at best matched or slightly exceeded the baseline, within noise.
4. **Keep the translate-to-English step.** Without it, answers get much worse for both embedders (about 94% against 75% on non-English questions for the current pipeline against bge-m3 without translation).
5. **Remaining reasons to consider bge-m3 are outside answer quality:** self-hosting (data location, cost). Those are not measured here, and moving only the embedder would not stop customer text going to OpenAI, because the pipeline's translation and answer generation also use OpenAI.

## 1. Embedding retrieval

Setup: synthetic knowledge base (28 real chunks, plus 100 invented distractor chunks in en, fil, ceb, ilo in the larger test), 128 model-drafted questions (32 per language), scores are MRR@10 of the embedder alone (higher is better). Reports: `embeddings-v1-2026-12-09/` (28 chunks), `embeddings-v2-2026-12-10/` (128 chunks).

| Embedder | v1, 28 chunks | v2, 128 chunks |
|---|---|---|
| bge-m3 dense+sparse | 0.910 | 0.855 |
| bge-m3 dense | 0.904 | **0.860** |
| voyage-4-nano | 0.872 | 0.750 |
| OpenAI text-embedding-3-large | 0.802 | 0.726 |
| qwen3-embedding-0.6b | 0.780 | not re-run |
| embeddinggemma-2 | 0.769 | 0.652 |
| blink-multilingual-64M | 0.724 | 0.617 |
| multilingual-e5-small | 0.695 | not re-run |

(Candidates dropped earlier for weakness: paraphrase-multilingual-MiniLM-L12-v2 and Mistral multimodal embed.) bge-m3 dense and dense+sparse are statistically tied.

By question language, v2, bge-m3 dense against OpenAI: en 0.964 against 0.969 (tie), fil 0.945 against 0.770, ceb 0.819 against 0.642, ilo 0.714 against 0.522. Ilocano is the weakest language for every embedder. Same-language pairs (question and chunk in ceb, fil or ilo) have only 9 questions each and give mixed results, so no conclusion is safe there.

Other findings:
- Fusing bge-m3 with voyage-4-nano never beat bge-m3 alone (best blend 0.854, tied).
- The repo's Postgres keyword arm returns almost nothing for full questions (hit@10 0.055 for the `english` configuration), because `websearch_to_tsquery` requires every term. Fusing it equals dense-only. A plain BM25 arm lowered every candidate's score when fused. This is a separate problem from the embedder.
- bge-m3 is MIT-licensed; its 1024-dimension vectors do not fit the repo's `vector(1536)` column, so a real switch needs a schema migration and re-embedding of all chunks.

## 2. Rerankers

Setup: the four rerankers re-ordered the top 20 of bge-m3 dense (baseline MRR@10 0.860). Report: `reranker-2026-12-10/report-combined.md`.

| Reranker | Replace order, MRR@10 | Best blend with first stage | Licence |
|---|---|---|---|
| bge-reranker-v2-m3 | 0.777 | 0.857 (w 0.5) | Apache-2.0 |
| jina-reranker-v3.5 | 0.790 | 0.854 (w 0.75) | **CC-BY-NC-4.0, non-commercial** |
| mxbai-rerank-large-v2 | 0.812 | 0.865 (w 0.75) | Apache-2.0 |
| Tencent Yuanbao reranker v1.5 2B | 0.822 | 0.880 (w 0.75) | Apache-2.0 |

- Replacing the order made every reranker worse than the first stage alone. Only behind the weak blink embedder (0.617) did they help (0.755 to 0.792), and still stayed below bge-m3 alone.
- The only blends above baseline (Tencent, mxbai, +0.005 to +0.019) are within noise.
- Latency on a T4 (float32): mxbai 3.9 s and Tencent 6.8 s median, both slow. bge and jina are fast (0.3 to 0.7 s).
- The repo uses the top rerank score as its Confidence, with handoff below 0.7. Rerank scores are not on a 0 to 1 scale (bge logits straddle it, jina cosine tops out near 0.68, mxbai saturates near 1.0), so enabling any of them would need new thresholds and a new baseline. The report lists suggested ranges as advice only.
- Conclusion: no reranker moves to a proposal.

## 3. End-to-end answers (the PHLPost pipeline with each embedder)

Setup: the repo's own RAG service on a throwaway copy and throwaway databases, v2 corpus, profile `baseline` (no groundedness gate), cache off, no reranker, model pinned to gpt-4o-mini, 192 retrieval-routed questions (48 per language, 13 of the 34 new ones per language aimed at near-duplicate distractors), bge-m3 zero-padded 1024 to 1536. Answers judged blind by Claude in a separate session against a fixed rubric (grounded, behaviour correct, language correct; pass needs all three). Rule fixed before the run in `tools/embedding-eval/docs/e2e-verdict-rule.md`. Detail: `reports/e2e-full-2026-12-11/RESULT.md`.

| Language | OpenAI | bge-m3 (padded) | Gap |
|---|---|---|---|
| en | 95.8% | 95.8% | 0.000 |
| fil | 100.0% | 97.9% | -0.021 |
| ceb | 100.0% | 91.7% | -0.083 |
| ilo | 83.3% | 77.1% | -0.062 |
| **All 192** | **94.8%** | **90.6%** | **-0.042** |

- **Verdict: not shown.** Gain -0.042 against a required +0.10; interval [-0.083, +0.000] does not exclude zero; no language worse than -0.10.
- **Why bge-m3 did not win.** The pipeline's translation step gives OpenAI an English query against English chunks, so the cross-language handicap seen in section 1 disappears (source chunk in the top 5: OpenAI 190 of 192, bge-m3 185 of 192). bge-m3 still ranks the source higher (MRR@5, Ilocano 0.905 against 0.821), but the answer only needs the chunk to be among the five. Its misses were mostly near-duplicate distractor questions, which led to English "I don't know" replies.
- **Translation matters more than the embedder.** Without translation, source retrieval drops for both (OpenAI ceb 100% to 65%, ilo 96% to 52%; bge-m3 ceb 94% to 75%, ilo 96% to 67%) and pass rates fall with it. bge-m3 is better than OpenAI when both skip translation, but both are far below the current pipeline.
- **Ilocano is limited by answer writing.** gpt-4o-mini often writes garbled or contradictory Ilocano in both arms.
- Cost of the run: 0.10 USD (answers and translation). Judging was offline. Judge repeat agreement: 100% on 67 repeated items.
- **Open:** the GlotLID check of reply languages against the judge has not been run (needs `langcheck.json` from the user's machine). The dataset label check with GlotLID v4 found no corpus errors; 2 Cebuano questions were read as Hiligaynon and were left as written.

## 4. What this means

- Retrieval quality and answer quality are different questions. bge-m3 is the better retriever in these tests, and the pipeline's translate-to-English step removes most of what makes that matter.
- On this data the evidence does not support moving to bge-m3 to improve answers. If the move is made, the reasons would be self-hosting (customer text is embedded on PHLPost's own servers, cost) and not accuracy. Both are unmeasured: hosting latency, memory and cost are open, and the translation and generation calls would still go to OpenAI.
- Not supported by any run here: dropping the translation step, adding a reranker, or fusing in a second embedder.
- Not tested: a knowledge base with documents in several languages. Our corpus is almost all English documents with foreign-language questions, so conclusions do not carry over. If PHLPost will hold documents in several languages, that needs its own test; there the translate step helps less and a multilingual embedder may matter more.

## 5. Before any decision

1. Native-speaker review of the Cebuano and Ilocano questions and reference answers (the largest source of doubt).
2. Measure bge-m3 hosting (latency, throughput, memory, cost) if self-hosting is the reason.
3. Decide separately about the `vector(1024)` migration and language identification for PHLPost; neither was changed.
4. Fix the keyword arm (Postgres full-text search with the `english` configuration) separately from the embedder.
5. Look at Ilocano answer quality (a stronger chat model for that language) and at near-duplicate distractor confusion, which cost more answers than the embedder did.

## Where things are

`reports/embeddings-v1-2026-12-09/`, `reports/embeddings-v2-2026-12-10/`, `reports/reranker-2026-12-10/`, `reports/e2e-full-2026-12-11/` (`RESULT.md`, `judging-report.md`), `reports/e2e-pilot-2026-12-11/`, `reports/langid-dataset-2026-12-11/`. Code, data and the PHLPost copy patch: `tools/embedding-eval/`. Raw run records and the judgments are kept outside the repository (see README).
