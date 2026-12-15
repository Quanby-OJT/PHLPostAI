# Multilingual retrieval comparison

## Status

Dataset version `0.1.0`, hash `dfb284da1d93`, chunk snapshot `6950b2fa24d6`.

> **PROVISIONAL.** None of these questions were checked by a native speaker. All scores are provisional, and no ranking is verified for any language.

| Language | Reviewed | Unreviewed | Code-switched | Status |
|---|---|---|---|---|
| en | 0 | 32 | 4 | provisional |
| fil | 0 | 32 | 4 | provisional |
| ceb | 0 | 32 | 4 | provisional |
| ilo | 0 | 32 | 4 | provisional |
| **all** | 0 | 128 | 16 | provisional |

| Language | tracking | rates | postal-id | service-info |
|---|---|---|---|---|
| en | 8 | 8 | 8 | 8 |
| fil | 8 | 8 | 8 | 8 |
| ceb | 8 | 8 | 8 | 8 |
| ilo | 8 | 8 | 8 | 8 |

Question-to-chunk language pairs (expected chunks): ceb→ceb: 9, ceb→en: 32, en→en: 32, fil→en: 32, fil→fil: 9, ilo→en: 32, ilo→ilo: 9

Dropped because no candidate retrieved them: **0**.

The corpus has only 28 chunks, so k=10 reaches 36% of it. Hit@10 is close to its ceiling and separates candidates poorly; read MRR and Hit@5 first.

## Run record

- Date: 2026-12-09; k = 5, 10; Python 3.13.14
- Dataset `0.1.0` hash `dfb284da1d93`, chunk snapshot `6950b2fa24d6`
- Libraries: numpy 2.5.5, torch 2.14.1+cu130, transformers 5.27.0, sentence-transformers 6.3.0, FlagEmbedding 1.4.2, model2vec 0.12.1, openai 3.66.0, psycopg 3.3.10
- Reproducibility tolerance: metrics from a repeat run agree within 0.005 (see `compare-runs`).

## Candidates, licences and data handling

| Candidate | Status | Vector size | Revision | Licence | Runs | Notes |
|---|---|---|---|---|---|---|
| embeddinggemma-2 (`google/embeddinggemma-2`) | evaluated | 768 | `f9972ac22e69` | Apache-2.0 (per model card; verify before adoption) | local | config: dtype='float32', query_prefix='task: search result | query: ', document_prefix='title: {title} | text: ' |
| bge-m3-dense (`BAAI/bge-m3`) | evaluated | 1024 | `5617a9f61b02` | MIT | local | config: mode='dense', max_length=512, fp16=False, prefix=None, weights_dense_sparse=None |
| bge-m3-dense+sparse (`BAAI/bge-m3`) | evaluated | 1024 | `5617a9f61b02` | MIT | local | config: mode='dense+sparse', max_length=512, fp16=False, prefix=None, weights_dense_sparse=[0.4, 0.2] |
| blink-multilingual-64M (`minishlab/blink-multilingual-64M`) | evaluated | 256 | `unknown (not` | MIT | local | config: prefix=None |
| multilingual-e5-small (`intfloat/multilingual-e5-small`) | evaluated | 384 | `614241f622f5` | MIT | local | config: query_prefix='query: ', document_prefix='passage: ', max_seq_length=512 |
| voyage-4-nano (`MongoDB/voyage-4-nano`) | evaluated | 2048 | `587d8d6dcaec` | Apache-2.0 (per model card; verify before adoption) | local | config: prompts='model card prompts via encode_query/encode_document', trust_remote_code=True, dtype='float32' |
| qwen3-embedding-0.6b (`Qwen/Qwen3-Embedding-0.6B`) | evaluated | 1024 | `97b0c614be4d` | Apache-2.0 | local | config: query_prompt='Instruct: Given a web search query, retrieve relevant passages that answer the query\nQuery:', document_prefix=None, padding_side='left', dtype='float32' |
| openai-text-embedding-3-large (`text-embedding-3-large`) | evaluated | 1536 | `api (no revi` | Proprietary API (OpenAI terms) | hosted | sends text to a hosted service; only synthetic or approved text was sent; config: prefix=None, hosted=True |

## Overall

### all questions: 128 questions (provisional)

| Method | n | Hit@5 | MRR@5 | P@5 | R@5 | Hit@10 | MRR@10 | P@10 | R@10 |
|---|---|---|---|---|---|---|---|---|---|
| embeddinggemma-2 embedder alone | 128 | 0.891 | 0.758 | 0.206 | 0.855 | 0.969 | 0.769 | 0.116 | 0.957 |
| embeddinggemma-2 + BM25 (RRF) | 128 | 0.766 | 0.614 | 0.177 | 0.719 | 0.906 | 0.633 | 0.111 | 0.902 |
| embeddinggemma-2 + Postgres english (RRF) | 128 | 0.891 | 0.758 | 0.206 | 0.855 | 0.969 | 0.769 | 0.116 | 0.957 |
| embeddinggemma-2 + Postgres simple (RRF) | 128 | 0.891 | 0.758 | 0.206 | 0.855 | 0.969 | 0.769 | 0.116 | 0.957 |
| bge-m3-dense embedder alone | 128 | 0.969 | 0.901 | 0.233 | 0.961 | 0.984 | 0.904 | 0.119 | 0.980 |
| bge-m3-dense + BM25 (RRF) | 128 | 0.828 | 0.660 | 0.200 | 0.809 | 0.945 | 0.675 | 0.115 | 0.941 |
| bge-m3-dense + Postgres english (RRF) | 128 | 0.969 | 0.901 | 0.233 | 0.961 | 0.984 | 0.904 | 0.119 | 0.980 |
| bge-m3-dense + Postgres simple (RRF) | 128 | 0.969 | 0.901 | 0.233 | 0.961 | 0.984 | 0.904 | 0.119 | 0.980 |
| bge-m3-dense+sparse embedder alone | 128 | 0.977 | 0.909 | 0.233 | 0.965 | 0.984 | 0.910 | 0.120 | 0.984 |
| bge-m3-dense+sparse + BM25 (RRF) | 128 | 0.828 | 0.669 | 0.200 | 0.809 | 0.945 | 0.683 | 0.115 | 0.941 |
| bge-m3-dense+sparse + Postgres english (RRF) | 128 | 0.977 | 0.909 | 0.233 | 0.965 | 0.984 | 0.910 | 0.120 | 0.984 |
| bge-m3-dense+sparse + Postgres simple (RRF) | 128 | 0.977 | 0.909 | 0.233 | 0.965 | 0.984 | 0.910 | 0.120 | 0.984 |
| blink-multilingual-64M embedder alone | 128 | 0.891 | 0.716 | 0.208 | 0.859 | 0.945 | 0.724 | 0.114 | 0.938 |
| blink-multilingual-64M + BM25 (RRF) | 128 | 0.766 | 0.601 | 0.181 | 0.730 | 0.906 | 0.620 | 0.112 | 0.906 |
| blink-multilingual-64M + Postgres english (RRF) | 128 | 0.891 | 0.716 | 0.208 | 0.859 | 0.945 | 0.724 | 0.114 | 0.938 |
| blink-multilingual-64M + Postgres simple (RRF) | 128 | 0.891 | 0.716 | 0.208 | 0.859 | 0.945 | 0.724 | 0.114 | 0.938 |
| multilingual-e5-small embedder alone | 128 | 0.930 | 0.689 | 0.209 | 0.883 | 0.977 | 0.695 | 0.118 | 0.973 |
| multilingual-e5-small + BM25 (RRF) | 128 | 0.781 | 0.581 | 0.177 | 0.727 | 0.961 | 0.604 | 0.116 | 0.957 |
| multilingual-e5-small + Postgres english (RRF) | 128 | 0.930 | 0.689 | 0.209 | 0.883 | 0.977 | 0.695 | 0.118 | 0.973 |
| multilingual-e5-small + Postgres simple (RRF) | 128 | 0.930 | 0.689 | 0.209 | 0.883 | 0.977 | 0.695 | 0.118 | 0.973 |
| voyage-4-nano embedder alone | 128 | 0.969 | 0.868 | 0.234 | 0.965 | 1.000 | 0.872 | 0.120 | 0.996 |
| voyage-4-nano + BM25 (RRF) | 128 | 0.836 | 0.640 | 0.203 | 0.820 | 0.969 | 0.656 | 0.117 | 0.965 |
| voyage-4-nano + Postgres english (RRF) | 128 | 0.969 | 0.868 | 0.234 | 0.965 | 1.000 | 0.872 | 0.120 | 0.996 |
| voyage-4-nano + Postgres simple (RRF) | 128 | 0.969 | 0.868 | 0.234 | 0.965 | 1.000 | 0.872 | 0.120 | 0.996 |
| qwen3-embedding-0.6b embedder alone | 128 | 0.891 | 0.768 | 0.211 | 0.867 | 0.969 | 0.780 | 0.115 | 0.953 |
| qwen3-embedding-0.6b + BM25 (RRF) | 128 | 0.758 | 0.626 | 0.180 | 0.723 | 0.914 | 0.648 | 0.111 | 0.906 |
| qwen3-embedding-0.6b + Postgres english (RRF) | 128 | 0.891 | 0.768 | 0.211 | 0.867 | 0.969 | 0.780 | 0.115 | 0.953 |
| qwen3-embedding-0.6b + Postgres simple (RRF) | 128 | 0.891 | 0.768 | 0.211 | 0.867 | 0.969 | 0.780 | 0.115 | 0.953 |
| openai-text-embedding-3-large embedder alone | 128 | 0.898 | 0.792 | 0.208 | 0.863 | 0.969 | 0.802 | 0.117 | 0.965 |
| openai-text-embedding-3-large + BM25 (RRF) | 128 | 0.766 | 0.606 | 0.178 | 0.723 | 0.938 | 0.629 | 0.114 | 0.934 |
| openai-text-embedding-3-large + Postgres english (RRF) | 128 | 0.898 | 0.792 | 0.208 | 0.863 | 0.969 | 0.802 | 0.117 | 0.965 |
| openai-text-embedding-3-large + Postgres simple (RRF) | 128 | 0.898 | 0.792 | 0.208 | 0.863 | 0.969 | 0.802 | 0.117 | 0.965 |
| keyword: BM25 | 128 | 0.656 | 0.508 | 0.145 | 0.586 | 0.789 | 0.526 | 0.098 | 0.777 |
| keyword: Postgres english (repo's) | 128 | 0.055 | 0.055 | 0.011 | 0.055 | 0.055 | 0.055 | 0.005 | 0.055 |
| keyword: Postgres simple | 128 | 0.016 | 0.016 | 0.003 | 0.016 | 0.016 | 0.016 | 0.002 | 0.016 |

## Per language

### en: 32 questions (provisional)

| Method | n | Hit@5 | MRR@5 | P@5 | R@5 | Hit@10 | MRR@10 | P@10 | R@10 |
|---|---|---|---|---|---|---|---|---|---|
| embeddinggemma-2 embedder alone | 32 | 1.000 | 0.961 | 0.200 | 1.000 | 1.000 | 0.961 | 0.100 | 1.000 |
| embeddinggemma-2 + BM25 (RRF) | 32 | 1.000 | 0.859 | 0.200 | 1.000 | 1.000 | 0.859 | 0.100 | 1.000 |
| embeddinggemma-2 + Postgres english (RRF) | 32 | 1.000 | 0.961 | 0.200 | 1.000 | 1.000 | 0.961 | 0.100 | 1.000 |
| embeddinggemma-2 + Postgres simple (RRF) | 32 | 1.000 | 0.961 | 0.200 | 1.000 | 1.000 | 0.961 | 0.100 | 1.000 |
| bge-m3-dense embedder alone | 32 | 1.000 | 0.984 | 0.200 | 1.000 | 1.000 | 0.984 | 0.100 | 1.000 |
| bge-m3-dense + BM25 (RRF) | 32 | 1.000 | 0.906 | 0.200 | 1.000 | 1.000 | 0.906 | 0.100 | 1.000 |
| bge-m3-dense + Postgres english (RRF) | 32 | 1.000 | 0.984 | 0.200 | 1.000 | 1.000 | 0.984 | 0.100 | 1.000 |
| bge-m3-dense + Postgres simple (RRF) | 32 | 1.000 | 0.984 | 0.200 | 1.000 | 1.000 | 0.984 | 0.100 | 1.000 |
| bge-m3-dense+sparse embedder alone | 32 | 1.000 | 1.000 | 0.200 | 1.000 | 1.000 | 1.000 | 0.100 | 1.000 |
| bge-m3-dense+sparse + BM25 (RRF) | 32 | 1.000 | 0.927 | 0.200 | 1.000 | 1.000 | 0.927 | 0.100 | 1.000 |
| bge-m3-dense+sparse + Postgres english (RRF) | 32 | 1.000 | 1.000 | 0.200 | 1.000 | 1.000 | 1.000 | 0.100 | 1.000 |
| bge-m3-dense+sparse + Postgres simple (RRF) | 32 | 1.000 | 1.000 | 0.200 | 1.000 | 1.000 | 1.000 | 0.100 | 1.000 |
| blink-multilingual-64M embedder alone | 32 | 1.000 | 0.917 | 0.200 | 1.000 | 1.000 | 0.917 | 0.100 | 1.000 |
| blink-multilingual-64M + BM25 (RRF) | 32 | 0.969 | 0.859 | 0.194 | 0.969 | 1.000 | 0.863 | 0.100 | 1.000 |
| blink-multilingual-64M + Postgres english (RRF) | 32 | 1.000 | 0.917 | 0.200 | 1.000 | 1.000 | 0.917 | 0.100 | 1.000 |
| blink-multilingual-64M + Postgres simple (RRF) | 32 | 1.000 | 0.917 | 0.200 | 1.000 | 1.000 | 0.917 | 0.100 | 1.000 |
| multilingual-e5-small embedder alone | 32 | 1.000 | 0.956 | 0.200 | 1.000 | 1.000 | 0.956 | 0.100 | 1.000 |
| multilingual-e5-small + BM25 (RRF) | 32 | 1.000 | 0.909 | 0.200 | 1.000 | 1.000 | 0.909 | 0.100 | 1.000 |
| multilingual-e5-small + Postgres english (RRF) | 32 | 1.000 | 0.956 | 0.200 | 1.000 | 1.000 | 0.956 | 0.100 | 1.000 |
| multilingual-e5-small + Postgres simple (RRF) | 32 | 1.000 | 0.956 | 0.200 | 1.000 | 1.000 | 0.956 | 0.100 | 1.000 |
| voyage-4-nano embedder alone | 32 | 1.000 | 0.919 | 0.200 | 1.000 | 1.000 | 0.919 | 0.100 | 1.000 |
| voyage-4-nano + BM25 (RRF) | 32 | 1.000 | 0.890 | 0.200 | 1.000 | 1.000 | 0.890 | 0.100 | 1.000 |
| voyage-4-nano + Postgres english (RRF) | 32 | 1.000 | 0.919 | 0.200 | 1.000 | 1.000 | 0.919 | 0.100 | 1.000 |
| voyage-4-nano + Postgres simple (RRF) | 32 | 1.000 | 0.919 | 0.200 | 1.000 | 1.000 | 0.919 | 0.100 | 1.000 |
| qwen3-embedding-0.6b embedder alone | 32 | 1.000 | 0.964 | 0.200 | 1.000 | 1.000 | 0.964 | 0.100 | 1.000 |
| qwen3-embedding-0.6b + BM25 (RRF) | 32 | 1.000 | 0.917 | 0.200 | 1.000 | 1.000 | 0.917 | 0.100 | 1.000 |
| qwen3-embedding-0.6b + Postgres english (RRF) | 32 | 1.000 | 0.964 | 0.200 | 1.000 | 1.000 | 0.964 | 0.100 | 1.000 |
| qwen3-embedding-0.6b + Postgres simple (RRF) | 32 | 1.000 | 0.964 | 0.200 | 1.000 | 1.000 | 0.964 | 0.100 | 1.000 |
| openai-text-embedding-3-large embedder alone | 32 | 1.000 | 0.984 | 0.200 | 1.000 | 1.000 | 0.984 | 0.100 | 1.000 |
| openai-text-embedding-3-large + BM25 (RRF) | 32 | 1.000 | 0.857 | 0.200 | 1.000 | 1.000 | 0.857 | 0.100 | 1.000 |
| openai-text-embedding-3-large + Postgres english (RRF) | 32 | 1.000 | 0.984 | 0.200 | 1.000 | 1.000 | 0.984 | 0.100 | 1.000 |
| openai-text-embedding-3-large + Postgres simple (RRF) | 32 | 1.000 | 0.984 | 0.200 | 1.000 | 1.000 | 0.984 | 0.100 | 1.000 |
| keyword: BM25 | 32 | 0.875 | 0.806 | 0.175 | 0.875 | 0.969 | 0.820 | 0.097 | 0.969 |
| keyword: Postgres english (repo's) | 32 | 0.219 | 0.219 | 0.044 | 0.219 | 0.219 | 0.219 | 0.022 | 0.219 |
| keyword: Postgres simple | 32 | 0.062 | 0.062 | 0.013 | 0.062 | 0.062 | 0.062 | 0.006 | 0.062 |

### fil: 32 questions (provisional)

| Method | n | Hit@5 | MRR@5 | P@5 | R@5 | Hit@10 | MRR@10 | P@10 | R@10 |
|---|---|---|---|---|---|---|---|---|---|
| embeddinggemma-2 embedder alone | 32 | 0.906 | 0.721 | 0.225 | 0.875 | 1.000 | 0.735 | 0.125 | 0.984 |
| embeddinggemma-2 + BM25 (RRF) | 32 | 0.719 | 0.572 | 0.181 | 0.672 | 0.906 | 0.597 | 0.116 | 0.891 |
| embeddinggemma-2 + Postgres english (RRF) | 32 | 0.906 | 0.721 | 0.225 | 0.875 | 1.000 | 0.735 | 0.125 | 0.984 |
| embeddinggemma-2 + Postgres simple (RRF) | 32 | 0.906 | 0.721 | 0.225 | 0.875 | 1.000 | 0.735 | 0.125 | 0.984 |
| bge-m3-dense embedder alone | 32 | 1.000 | 0.977 | 0.256 | 1.000 | 1.000 | 0.977 | 0.128 | 1.000 |
| bge-m3-dense + BM25 (RRF) | 32 | 0.781 | 0.604 | 0.206 | 0.766 | 1.000 | 0.629 | 0.125 | 0.984 |
| bge-m3-dense + Postgres english (RRF) | 32 | 1.000 | 0.977 | 0.256 | 1.000 | 1.000 | 0.977 | 0.128 | 1.000 |
| bge-m3-dense + Postgres simple (RRF) | 32 | 1.000 | 0.977 | 0.256 | 1.000 | 1.000 | 0.977 | 0.128 | 1.000 |
| bge-m3-dense+sparse embedder alone | 32 | 1.000 | 0.956 | 0.250 | 0.984 | 1.000 | 0.956 | 0.128 | 1.000 |
| bge-m3-dense+sparse + BM25 (RRF) | 32 | 0.781 | 0.603 | 0.200 | 0.750 | 1.000 | 0.627 | 0.125 | 0.984 |
| bge-m3-dense+sparse + Postgres english (RRF) | 32 | 1.000 | 0.956 | 0.250 | 0.984 | 1.000 | 0.956 | 0.128 | 1.000 |
| bge-m3-dense+sparse + Postgres simple (RRF) | 32 | 1.000 | 0.956 | 0.250 | 0.984 | 1.000 | 0.956 | 0.128 | 1.000 |
| blink-multilingual-64M embedder alone | 32 | 0.906 | 0.698 | 0.231 | 0.891 | 0.969 | 0.708 | 0.125 | 0.969 |
| blink-multilingual-64M + BM25 (RRF) | 32 | 0.688 | 0.536 | 0.188 | 0.672 | 0.969 | 0.572 | 0.125 | 0.969 |
| blink-multilingual-64M + Postgres english (RRF) | 32 | 0.906 | 0.698 | 0.231 | 0.891 | 0.969 | 0.708 | 0.125 | 0.969 |
| blink-multilingual-64M + Postgres simple (RRF) | 32 | 0.906 | 0.698 | 0.231 | 0.891 | 0.969 | 0.708 | 0.125 | 0.969 |
| multilingual-e5-small embedder alone | 32 | 0.938 | 0.693 | 0.213 | 0.859 | 0.969 | 0.698 | 0.122 | 0.953 |
| multilingual-e5-small + BM25 (RRF) | 32 | 0.750 | 0.507 | 0.169 | 0.656 | 0.969 | 0.532 | 0.122 | 0.953 |
| multilingual-e5-small + Postgres english (RRF) | 32 | 0.938 | 0.693 | 0.213 | 0.859 | 0.969 | 0.698 | 0.122 | 0.953 |
| multilingual-e5-small + Postgres simple (RRF) | 32 | 0.938 | 0.693 | 0.213 | 0.859 | 0.969 | 0.698 | 0.122 | 0.953 |
| voyage-4-nano embedder alone | 32 | 1.000 | 0.849 | 0.250 | 0.984 | 1.000 | 0.849 | 0.125 | 0.984 |
| voyage-4-nano + BM25 (RRF) | 32 | 0.781 | 0.553 | 0.200 | 0.750 | 1.000 | 0.578 | 0.125 | 0.984 |
| voyage-4-nano + Postgres english (RRF) | 32 | 1.000 | 0.849 | 0.250 | 0.984 | 1.000 | 0.849 | 0.125 | 0.984 |
| voyage-4-nano + Postgres simple (RRF) | 32 | 1.000 | 0.849 | 0.250 | 0.984 | 1.000 | 0.849 | 0.125 | 0.984 |
| qwen3-embedding-0.6b embedder alone | 32 | 0.844 | 0.741 | 0.213 | 0.812 | 0.969 | 0.759 | 0.119 | 0.938 |
| qwen3-embedding-0.6b + BM25 (RRF) | 32 | 0.688 | 0.584 | 0.175 | 0.641 | 0.906 | 0.613 | 0.113 | 0.875 |
| qwen3-embedding-0.6b + Postgres english (RRF) | 32 | 0.844 | 0.741 | 0.213 | 0.812 | 0.969 | 0.759 | 0.119 | 0.938 |
| qwen3-embedding-0.6b + Postgres simple (RRF) | 32 | 0.844 | 0.741 | 0.213 | 0.812 | 0.969 | 0.759 | 0.119 | 0.938 |
| openai-text-embedding-3-large embedder alone | 32 | 0.938 | 0.842 | 0.225 | 0.891 | 1.000 | 0.851 | 0.128 | 1.000 |
| openai-text-embedding-3-large + BM25 (RRF) | 32 | 0.719 | 0.565 | 0.181 | 0.672 | 1.000 | 0.600 | 0.125 | 0.984 |
| openai-text-embedding-3-large + Postgres english (RRF) | 32 | 0.938 | 0.842 | 0.225 | 0.891 | 1.000 | 0.851 | 0.128 | 1.000 |
| openai-text-embedding-3-large + Postgres simple (RRF) | 32 | 0.938 | 0.842 | 0.225 | 0.891 | 1.000 | 0.851 | 0.128 | 1.000 |
| keyword: BM25 | 32 | 0.562 | 0.441 | 0.131 | 0.469 | 0.719 | 0.461 | 0.091 | 0.672 |
| keyword: Postgres english (repo's) | 32 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 |
| keyword: Postgres simple | 32 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 |

### ceb: 32 questions (provisional)

| Method | n | Hit@5 | MRR@5 | P@5 | R@5 | Hit@10 | MRR@10 | P@10 | R@10 |
|---|---|---|---|---|---|---|---|---|---|
| embeddinggemma-2 embedder alone | 32 | 0.844 | 0.690 | 0.206 | 0.797 | 0.969 | 0.707 | 0.122 | 0.953 |
| embeddinggemma-2 + BM25 (RRF) | 32 | 0.688 | 0.544 | 0.169 | 0.625 | 0.844 | 0.565 | 0.113 | 0.844 |
| embeddinggemma-2 + Postgres english (RRF) | 32 | 0.844 | 0.690 | 0.206 | 0.797 | 0.969 | 0.707 | 0.122 | 0.953 |
| embeddinggemma-2 + Postgres simple (RRF) | 32 | 0.844 | 0.690 | 0.206 | 0.797 | 0.969 | 0.707 | 0.122 | 0.953 |
| bge-m3-dense embedder alone | 32 | 1.000 | 0.876 | 0.250 | 0.984 | 1.000 | 0.876 | 0.128 | 1.000 |
| bge-m3-dense + BM25 (RRF) | 32 | 0.750 | 0.529 | 0.194 | 0.719 | 0.906 | 0.549 | 0.119 | 0.906 |
| bge-m3-dense + Postgres english (RRF) | 32 | 1.000 | 0.876 | 0.250 | 0.984 | 1.000 | 0.876 | 0.128 | 1.000 |
| bge-m3-dense + Postgres simple (RRF) | 32 | 1.000 | 0.876 | 0.250 | 0.984 | 1.000 | 0.876 | 0.128 | 1.000 |
| bge-m3-dense+sparse embedder alone | 32 | 1.000 | 0.876 | 0.250 | 0.984 | 1.000 | 0.876 | 0.128 | 1.000 |
| bge-m3-dense+sparse + BM25 (RRF) | 32 | 0.750 | 0.558 | 0.200 | 0.734 | 0.906 | 0.579 | 0.119 | 0.906 |
| bge-m3-dense+sparse + Postgres english (RRF) | 32 | 1.000 | 0.876 | 0.250 | 0.984 | 1.000 | 0.876 | 0.128 | 1.000 |
| bge-m3-dense+sparse + Postgres simple (RRF) | 32 | 1.000 | 0.876 | 0.250 | 0.984 | 1.000 | 0.876 | 0.128 | 1.000 |
| blink-multilingual-64M embedder alone | 32 | 0.812 | 0.599 | 0.200 | 0.766 | 0.906 | 0.613 | 0.116 | 0.891 |
| blink-multilingual-64M + BM25 (RRF) | 32 | 0.625 | 0.493 | 0.156 | 0.562 | 0.812 | 0.520 | 0.109 | 0.812 |
| blink-multilingual-64M + Postgres english (RRF) | 32 | 0.812 | 0.599 | 0.200 | 0.766 | 0.906 | 0.613 | 0.116 | 0.891 |
| blink-multilingual-64M + Postgres simple (RRF) | 32 | 0.812 | 0.599 | 0.200 | 0.766 | 0.906 | 0.613 | 0.116 | 0.891 |
| multilingual-e5-small embedder alone | 32 | 0.969 | 0.655 | 0.231 | 0.922 | 1.000 | 0.660 | 0.128 | 1.000 |
| multilingual-e5-small + BM25 (RRF) | 32 | 0.719 | 0.433 | 0.169 | 0.641 | 0.938 | 0.459 | 0.122 | 0.938 |
| multilingual-e5-small + Postgres english (RRF) | 32 | 0.969 | 0.655 | 0.231 | 0.922 | 1.000 | 0.660 | 0.128 | 1.000 |
| multilingual-e5-small + Postgres simple (RRF) | 32 | 0.969 | 0.655 | 0.231 | 0.922 | 1.000 | 0.660 | 0.128 | 1.000 |
| voyage-4-nano embedder alone | 32 | 1.000 | 0.907 | 0.256 | 1.000 | 1.000 | 0.907 | 0.128 | 1.000 |
| voyage-4-nano + BM25 (RRF) | 32 | 0.781 | 0.542 | 0.200 | 0.750 | 0.938 | 0.561 | 0.122 | 0.938 |
| voyage-4-nano + Postgres english (RRF) | 32 | 1.000 | 0.907 | 0.256 | 1.000 | 1.000 | 0.907 | 0.128 | 1.000 |
| voyage-4-nano + Postgres simple (RRF) | 32 | 1.000 | 0.907 | 0.256 | 1.000 | 1.000 | 0.907 | 0.128 | 1.000 |
| qwen3-embedding-0.6b embedder alone | 32 | 0.844 | 0.648 | 0.206 | 0.797 | 0.969 | 0.666 | 0.122 | 0.953 |
| qwen3-embedding-0.6b + BM25 (RRF) | 32 | 0.656 | 0.506 | 0.169 | 0.609 | 0.844 | 0.531 | 0.113 | 0.844 |
| qwen3-embedding-0.6b + Postgres english (RRF) | 32 | 0.844 | 0.648 | 0.206 | 0.797 | 0.969 | 0.666 | 0.122 | 0.953 |
| qwen3-embedding-0.6b + Postgres simple (RRF) | 32 | 0.844 | 0.648 | 0.206 | 0.797 | 0.969 | 0.666 | 0.122 | 0.953 |
| openai-text-embedding-3-large embedder alone | 32 | 0.906 | 0.728 | 0.219 | 0.859 | 1.000 | 0.740 | 0.128 | 1.000 |
| openai-text-embedding-3-large + BM25 (RRF) | 32 | 0.688 | 0.534 | 0.175 | 0.641 | 0.875 | 0.559 | 0.116 | 0.875 |
| openai-text-embedding-3-large + Postgres english (RRF) | 32 | 0.906 | 0.728 | 0.219 | 0.859 | 1.000 | 0.740 | 0.128 | 1.000 |
| openai-text-embedding-3-large + Postgres simple (RRF) | 32 | 0.906 | 0.728 | 0.219 | 0.859 | 1.000 | 0.740 | 0.128 | 1.000 |
| keyword: BM25 | 32 | 0.562 | 0.428 | 0.131 | 0.469 | 0.688 | 0.445 | 0.097 | 0.688 |
| keyword: Postgres english (repo's) | 32 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 |
| keyword: Postgres simple | 32 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 |

### ilo: 32 questions (provisional)

| Method | n | Hit@5 | MRR@5 | P@5 | R@5 | Hit@10 | MRR@10 | P@10 | R@10 |
|---|---|---|---|---|---|---|---|---|---|
| embeddinggemma-2 embedder alone | 32 | 0.812 | 0.662 | 0.194 | 0.750 | 0.906 | 0.674 | 0.116 | 0.891 |
| embeddinggemma-2 + BM25 (RRF) | 32 | 0.656 | 0.482 | 0.156 | 0.578 | 0.875 | 0.513 | 0.116 | 0.875 |
| embeddinggemma-2 + Postgres english (RRF) | 32 | 0.812 | 0.662 | 0.194 | 0.750 | 0.906 | 0.674 | 0.116 | 0.891 |
| embeddinggemma-2 + Postgres simple (RRF) | 32 | 0.812 | 0.662 | 0.194 | 0.750 | 0.906 | 0.674 | 0.116 | 0.891 |
| bge-m3-dense embedder alone | 32 | 0.875 | 0.768 | 0.225 | 0.859 | 0.938 | 0.777 | 0.119 | 0.922 |
| bge-m3-dense + BM25 (RRF) | 32 | 0.781 | 0.601 | 0.200 | 0.750 | 0.875 | 0.616 | 0.116 | 0.875 |
| bge-m3-dense + Postgres english (RRF) | 32 | 0.875 | 0.768 | 0.225 | 0.859 | 0.938 | 0.777 | 0.119 | 0.922 |
| bge-m3-dense + Postgres simple (RRF) | 32 | 0.875 | 0.768 | 0.225 | 0.859 | 0.938 | 0.777 | 0.119 | 0.922 |
| bge-m3-dense+sparse embedder alone | 32 | 0.906 | 0.804 | 0.231 | 0.891 | 0.938 | 0.808 | 0.122 | 0.938 |
| bge-m3-dense+sparse + BM25 (RRF) | 32 | 0.781 | 0.587 | 0.200 | 0.750 | 0.875 | 0.600 | 0.116 | 0.875 |
| bge-m3-dense+sparse + Postgres english (RRF) | 32 | 0.906 | 0.804 | 0.231 | 0.891 | 0.938 | 0.808 | 0.122 | 0.938 |
| bge-m3-dense+sparse + Postgres simple (RRF) | 32 | 0.906 | 0.804 | 0.231 | 0.891 | 0.938 | 0.808 | 0.122 | 0.938 |
| blink-multilingual-64M embedder alone | 32 | 0.844 | 0.649 | 0.200 | 0.781 | 0.906 | 0.660 | 0.116 | 0.891 |
| blink-multilingual-64M + BM25 (RRF) | 32 | 0.781 | 0.517 | 0.188 | 0.719 | 0.844 | 0.526 | 0.113 | 0.844 |
| blink-multilingual-64M + Postgres english (RRF) | 32 | 0.844 | 0.649 | 0.200 | 0.781 | 0.906 | 0.660 | 0.116 | 0.891 |
| blink-multilingual-64M + Postgres simple (RRF) | 32 | 0.844 | 0.649 | 0.200 | 0.781 | 0.906 | 0.660 | 0.116 | 0.891 |
| multilingual-e5-small embedder alone | 32 | 0.812 | 0.453 | 0.194 | 0.750 | 0.938 | 0.468 | 0.122 | 0.938 |
| multilingual-e5-small + BM25 (RRF) | 32 | 0.656 | 0.476 | 0.169 | 0.609 | 0.938 | 0.516 | 0.122 | 0.938 |
| multilingual-e5-small + Postgres english (RRF) | 32 | 0.812 | 0.453 | 0.194 | 0.750 | 0.938 | 0.468 | 0.122 | 0.938 |
| multilingual-e5-small + Postgres simple (RRF) | 32 | 0.812 | 0.453 | 0.194 | 0.750 | 0.938 | 0.468 | 0.122 | 0.938 |
| voyage-4-nano embedder alone | 32 | 0.875 | 0.797 | 0.231 | 0.875 | 1.000 | 0.814 | 0.128 | 1.000 |
| voyage-4-nano + BM25 (RRF) | 32 | 0.781 | 0.576 | 0.213 | 0.781 | 0.938 | 0.597 | 0.122 | 0.938 |
| voyage-4-nano + Postgres english (RRF) | 32 | 0.875 | 0.797 | 0.231 | 0.875 | 1.000 | 0.814 | 0.128 | 1.000 |
| voyage-4-nano + Postgres simple (RRF) | 32 | 0.875 | 0.797 | 0.231 | 0.875 | 1.000 | 0.814 | 0.128 | 1.000 |
| qwen3-embedding-0.6b embedder alone | 32 | 0.875 | 0.722 | 0.225 | 0.859 | 0.938 | 0.732 | 0.119 | 0.922 |
| qwen3-embedding-0.6b + BM25 (RRF) | 32 | 0.688 | 0.497 | 0.175 | 0.641 | 0.906 | 0.530 | 0.119 | 0.906 |
| qwen3-embedding-0.6b + Postgres english (RRF) | 32 | 0.875 | 0.722 | 0.225 | 0.859 | 0.938 | 0.732 | 0.119 | 0.922 |
| qwen3-embedding-0.6b + Postgres simple (RRF) | 32 | 0.875 | 0.722 | 0.225 | 0.859 | 0.938 | 0.732 | 0.119 | 0.922 |
| openai-text-embedding-3-large embedder alone | 32 | 0.750 | 0.615 | 0.188 | 0.703 | 0.875 | 0.633 | 0.113 | 0.859 |
| openai-text-embedding-3-large + BM25 (RRF) | 32 | 0.656 | 0.470 | 0.156 | 0.578 | 0.875 | 0.499 | 0.116 | 0.875 |
| openai-text-embedding-3-large + Postgres english (RRF) | 32 | 0.750 | 0.615 | 0.188 | 0.703 | 0.875 | 0.633 | 0.113 | 0.859 |
| openai-text-embedding-3-large + Postgres simple (RRF) | 32 | 0.750 | 0.615 | 0.188 | 0.703 | 0.875 | 0.633 | 0.113 | 0.859 |
| keyword: BM25 | 32 | 0.625 | 0.359 | 0.144 | 0.531 | 0.781 | 0.379 | 0.106 | 0.781 |
| keyword: Postgres english (repo's) | 32 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 |
| keyword: Postgres simple | 32 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 |

## Per use case

### tracking: 32 questions (provisional)

| Method | n | Hit@5 | MRR@5 | P@5 | R@5 | Hit@10 | MRR@10 | P@10 | R@10 |
|---|---|---|---|---|---|---|---|---|---|
| embeddinggemma-2 embedder alone | 32 | 1.000 | 0.873 | 0.231 | 0.938 | 1.000 | 0.873 | 0.125 | 0.984 |
| embeddinggemma-2 + BM25 (RRF) | 32 | 0.938 | 0.708 | 0.200 | 0.828 | 1.000 | 0.717 | 0.125 | 0.984 |
| embeddinggemma-2 + Postgres english (RRF) | 32 | 1.000 | 0.873 | 0.231 | 0.938 | 1.000 | 0.873 | 0.125 | 0.984 |
| embeddinggemma-2 + Postgres simple (RRF) | 32 | 1.000 | 0.873 | 0.231 | 0.938 | 1.000 | 0.873 | 0.125 | 0.984 |
| bge-m3-dense embedder alone | 32 | 0.969 | 0.922 | 0.250 | 0.969 | 1.000 | 0.927 | 0.128 | 1.000 |
| bge-m3-dense + BM25 (RRF) | 32 | 1.000 | 0.728 | 0.238 | 0.953 | 1.000 | 0.728 | 0.125 | 0.984 |
| bge-m3-dense + Postgres english (RRF) | 32 | 0.969 | 0.922 | 0.250 | 0.969 | 1.000 | 0.927 | 0.128 | 1.000 |
| bge-m3-dense + Postgres simple (RRF) | 32 | 0.969 | 0.922 | 0.250 | 0.969 | 1.000 | 0.927 | 0.128 | 1.000 |
| bge-m3-dense+sparse embedder alone | 32 | 1.000 | 0.918 | 0.250 | 0.984 | 1.000 | 0.918 | 0.128 | 1.000 |
| bge-m3-dense+sparse + BM25 (RRF) | 32 | 1.000 | 0.747 | 0.231 | 0.938 | 1.000 | 0.747 | 0.125 | 0.984 |
| bge-m3-dense+sparse + Postgres english (RRF) | 32 | 1.000 | 0.918 | 0.250 | 0.984 | 1.000 | 0.918 | 0.128 | 1.000 |
| bge-m3-dense+sparse + Postgres simple (RRF) | 32 | 1.000 | 0.918 | 0.250 | 0.984 | 1.000 | 0.918 | 0.128 | 1.000 |
| blink-multilingual-64M embedder alone | 32 | 0.875 | 0.713 | 0.219 | 0.844 | 1.000 | 0.733 | 0.128 | 1.000 |
| blink-multilingual-64M + BM25 (RRF) | 32 | 0.844 | 0.646 | 0.194 | 0.766 | 1.000 | 0.668 | 0.128 | 1.000 |
| blink-multilingual-64M + Postgres english (RRF) | 32 | 0.875 | 0.713 | 0.219 | 0.844 | 1.000 | 0.733 | 0.128 | 1.000 |
| blink-multilingual-64M + Postgres simple (RRF) | 32 | 0.875 | 0.713 | 0.219 | 0.844 | 1.000 | 0.733 | 0.128 | 1.000 |
| multilingual-e5-small embedder alone | 32 | 0.875 | 0.661 | 0.206 | 0.812 | 1.000 | 0.678 | 0.125 | 0.984 |
| multilingual-e5-small + BM25 (RRF) | 32 | 0.875 | 0.631 | 0.181 | 0.750 | 1.000 | 0.647 | 0.125 | 0.984 |
| multilingual-e5-small + Postgres english (RRF) | 32 | 0.875 | 0.661 | 0.206 | 0.812 | 1.000 | 0.678 | 0.125 | 0.984 |
| multilingual-e5-small + Postgres simple (RRF) | 32 | 0.875 | 0.661 | 0.206 | 0.812 | 1.000 | 0.678 | 0.125 | 0.984 |
| voyage-4-nano embedder alone | 32 | 0.969 | 0.911 | 0.244 | 0.953 | 1.000 | 0.916 | 0.125 | 0.984 |
| voyage-4-nano + BM25 (RRF) | 32 | 1.000 | 0.723 | 0.231 | 0.938 | 1.000 | 0.723 | 0.125 | 0.984 |
| voyage-4-nano + Postgres english (RRF) | 32 | 0.969 | 0.911 | 0.244 | 0.953 | 1.000 | 0.916 | 0.125 | 0.984 |
| voyage-4-nano + Postgres simple (RRF) | 32 | 0.969 | 0.911 | 0.244 | 0.953 | 1.000 | 0.916 | 0.125 | 0.984 |
| qwen3-embedding-0.6b embedder alone | 32 | 1.000 | 0.849 | 0.244 | 0.969 | 1.000 | 0.849 | 0.125 | 0.984 |
| qwen3-embedding-0.6b + BM25 (RRF) | 32 | 0.906 | 0.677 | 0.206 | 0.828 | 1.000 | 0.688 | 0.125 | 0.984 |
| qwen3-embedding-0.6b + Postgres english (RRF) | 32 | 1.000 | 0.849 | 0.244 | 0.969 | 1.000 | 0.849 | 0.125 | 0.984 |
| qwen3-embedding-0.6b + Postgres simple (RRF) | 32 | 1.000 | 0.849 | 0.244 | 0.969 | 1.000 | 0.849 | 0.125 | 0.984 |
| openai-text-embedding-3-large embedder alone | 32 | 0.844 | 0.684 | 0.194 | 0.766 | 0.969 | 0.701 | 0.125 | 0.969 |
| openai-text-embedding-3-large + BM25 (RRF) | 32 | 0.812 | 0.620 | 0.181 | 0.719 | 1.000 | 0.644 | 0.125 | 0.984 |
| openai-text-embedding-3-large + Postgres english (RRF) | 32 | 0.844 | 0.684 | 0.194 | 0.766 | 0.969 | 0.701 | 0.125 | 0.969 |
| openai-text-embedding-3-large + Postgres simple (RRF) | 32 | 0.844 | 0.684 | 0.194 | 0.766 | 0.969 | 0.701 | 0.125 | 0.969 |
| keyword: BM25 | 32 | 0.719 | 0.505 | 0.144 | 0.578 | 0.906 | 0.528 | 0.113 | 0.875 |
| keyword: Postgres english (repo's) | 32 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 |
| keyword: Postgres simple | 32 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 |

### rates: 32 questions (provisional)

| Method | n | Hit@5 | MRR@5 | P@5 | R@5 | Hit@10 | MRR@10 | P@10 | R@10 |
|---|---|---|---|---|---|---|---|---|---|
| embeddinggemma-2 embedder alone | 32 | 0.875 | 0.819 | 0.200 | 0.844 | 0.969 | 0.831 | 0.116 | 0.969 |
| embeddinggemma-2 + BM25 (RRF) | 32 | 0.719 | 0.628 | 0.169 | 0.688 | 0.781 | 0.634 | 0.097 | 0.781 |
| embeddinggemma-2 + Postgres english (RRF) | 32 | 0.875 | 0.819 | 0.200 | 0.844 | 0.969 | 0.831 | 0.116 | 0.969 |
| embeddinggemma-2 + Postgres simple (RRF) | 32 | 0.875 | 0.819 | 0.200 | 0.844 | 0.969 | 0.831 | 0.116 | 0.969 |
| bge-m3-dense embedder alone | 32 | 0.969 | 0.893 | 0.231 | 0.969 | 0.969 | 0.893 | 0.116 | 0.969 |
| bge-m3-dense + BM25 (RRF) | 32 | 0.719 | 0.620 | 0.181 | 0.719 | 0.844 | 0.633 | 0.103 | 0.844 |
| bge-m3-dense + Postgres english (RRF) | 32 | 0.969 | 0.893 | 0.231 | 0.969 | 0.969 | 0.893 | 0.116 | 0.969 |
| bge-m3-dense + Postgres simple (RRF) | 32 | 0.969 | 0.893 | 0.231 | 0.969 | 0.969 | 0.893 | 0.116 | 0.969 |
| bge-m3-dense+sparse embedder alone | 32 | 0.969 | 0.893 | 0.231 | 0.969 | 0.969 | 0.893 | 0.116 | 0.969 |
| bge-m3-dense+sparse + BM25 (RRF) | 32 | 0.719 | 0.604 | 0.181 | 0.719 | 0.844 | 0.618 | 0.103 | 0.844 |
| bge-m3-dense+sparse + Postgres english (RRF) | 32 | 0.969 | 0.893 | 0.231 | 0.969 | 0.969 | 0.893 | 0.116 | 0.969 |
| bge-m3-dense+sparse + Postgres simple (RRF) | 32 | 0.969 | 0.893 | 0.231 | 0.969 | 0.969 | 0.893 | 0.116 | 0.969 |
| blink-multilingual-64M embedder alone | 32 | 0.844 | 0.689 | 0.188 | 0.797 | 0.875 | 0.694 | 0.106 | 0.875 |
| blink-multilingual-64M + BM25 (RRF) | 32 | 0.688 | 0.536 | 0.169 | 0.672 | 0.781 | 0.547 | 0.097 | 0.781 |
| blink-multilingual-64M + Postgres english (RRF) | 32 | 0.844 | 0.689 | 0.188 | 0.797 | 0.875 | 0.694 | 0.106 | 0.875 |
| blink-multilingual-64M + Postgres simple (RRF) | 32 | 0.844 | 0.689 | 0.188 | 0.797 | 0.875 | 0.694 | 0.106 | 0.875 |
| multilingual-e5-small embedder alone | 32 | 0.938 | 0.786 | 0.213 | 0.906 | 0.969 | 0.790 | 0.116 | 0.969 |
| multilingual-e5-small + BM25 (RRF) | 32 | 0.719 | 0.565 | 0.175 | 0.703 | 0.875 | 0.584 | 0.106 | 0.875 |
| multilingual-e5-small + Postgres english (RRF) | 32 | 0.938 | 0.786 | 0.213 | 0.906 | 0.969 | 0.790 | 0.116 | 0.969 |
| multilingual-e5-small + Postgres simple (RRF) | 32 | 0.938 | 0.786 | 0.213 | 0.906 | 0.969 | 0.790 | 0.116 | 0.969 |
| voyage-4-nano embedder alone | 32 | 1.000 | 0.898 | 0.238 | 1.000 | 1.000 | 0.898 | 0.119 | 1.000 |
| voyage-4-nano + BM25 (RRF) | 32 | 0.750 | 0.592 | 0.188 | 0.750 | 0.906 | 0.609 | 0.109 | 0.906 |
| voyage-4-nano + Postgres english (RRF) | 32 | 1.000 | 0.898 | 0.238 | 1.000 | 1.000 | 0.898 | 0.119 | 1.000 |
| voyage-4-nano + Postgres simple (RRF) | 32 | 1.000 | 0.898 | 0.238 | 1.000 | 1.000 | 0.898 | 0.119 | 1.000 |
| qwen3-embedding-0.6b embedder alone | 32 | 0.906 | 0.814 | 0.213 | 0.891 | 0.969 | 0.823 | 0.116 | 0.969 |
| qwen3-embedding-0.6b + BM25 (RRF) | 32 | 0.719 | 0.646 | 0.181 | 0.719 | 0.781 | 0.652 | 0.097 | 0.781 |
| qwen3-embedding-0.6b + Postgres english (RRF) | 32 | 0.906 | 0.814 | 0.213 | 0.891 | 0.969 | 0.823 | 0.116 | 0.969 |
| qwen3-embedding-0.6b + Postgres simple (RRF) | 32 | 0.906 | 0.814 | 0.213 | 0.891 | 0.969 | 0.823 | 0.116 | 0.969 |
| openai-text-embedding-3-large embedder alone | 32 | 0.938 | 0.844 | 0.225 | 0.938 | 0.969 | 0.849 | 0.116 | 0.969 |
| openai-text-embedding-3-large + BM25 (RRF) | 32 | 0.750 | 0.577 | 0.188 | 0.750 | 0.875 | 0.590 | 0.106 | 0.875 |
| openai-text-embedding-3-large + Postgres english (RRF) | 32 | 0.938 | 0.844 | 0.225 | 0.938 | 0.969 | 0.849 | 0.116 | 0.969 |
| openai-text-embedding-3-large + Postgres simple (RRF) | 32 | 0.938 | 0.844 | 0.225 | 0.938 | 0.969 | 0.849 | 0.116 | 0.969 |
| keyword: BM25 | 32 | 0.656 | 0.464 | 0.156 | 0.625 | 0.688 | 0.469 | 0.088 | 0.688 |
| keyword: Postgres english (repo's) | 32 | 0.062 | 0.062 | 0.013 | 0.062 | 0.062 | 0.062 | 0.006 | 0.062 |
| keyword: Postgres simple | 32 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 |

### postal-id: 32 questions (provisional)

| Method | n | Hit@5 | MRR@5 | P@5 | R@5 | Hit@10 | MRR@10 | P@10 | R@10 |
|---|---|---|---|---|---|---|---|---|---|
| embeddinggemma-2 embedder alone | 32 | 0.844 | 0.571 | 0.206 | 0.844 | 1.000 | 0.593 | 0.119 | 1.000 |
| embeddinggemma-2 + BM25 (RRF) | 32 | 0.750 | 0.527 | 0.188 | 0.750 | 1.000 | 0.562 | 0.119 | 1.000 |
| embeddinggemma-2 + Postgres english (RRF) | 32 | 0.844 | 0.571 | 0.206 | 0.844 | 1.000 | 0.593 | 0.119 | 1.000 |
| embeddinggemma-2 + Postgres simple (RRF) | 32 | 0.844 | 0.571 | 0.206 | 0.844 | 1.000 | 0.593 | 0.119 | 1.000 |
| bge-m3-dense embedder alone | 32 | 1.000 | 0.889 | 0.238 | 1.000 | 1.000 | 0.889 | 0.119 | 1.000 |
| bge-m3-dense + BM25 (RRF) | 32 | 0.938 | 0.708 | 0.225 | 0.938 | 1.000 | 0.718 | 0.119 | 1.000 |
| bge-m3-dense + Postgres english (RRF) | 32 | 1.000 | 0.889 | 0.238 | 1.000 | 1.000 | 0.889 | 0.119 | 1.000 |
| bge-m3-dense + Postgres simple (RRF) | 32 | 1.000 | 0.889 | 0.238 | 1.000 | 1.000 | 0.889 | 0.119 | 1.000 |
| bge-m3-dense+sparse embedder alone | 32 | 1.000 | 0.919 | 0.238 | 1.000 | 1.000 | 0.919 | 0.119 | 1.000 |
| bge-m3-dense+sparse + BM25 (RRF) | 32 | 0.938 | 0.708 | 0.225 | 0.938 | 1.000 | 0.717 | 0.119 | 1.000 |
| bge-m3-dense+sparse + Postgres english (RRF) | 32 | 1.000 | 0.919 | 0.238 | 1.000 | 1.000 | 0.919 | 0.119 | 1.000 |
| bge-m3-dense+sparse + Postgres simple (RRF) | 32 | 1.000 | 0.919 | 0.238 | 1.000 | 1.000 | 0.919 | 0.119 | 1.000 |
| blink-multilingual-64M embedder alone | 32 | 0.938 | 0.733 | 0.219 | 0.922 | 0.969 | 0.737 | 0.116 | 0.969 |
| blink-multilingual-64M + BM25 (RRF) | 32 | 0.844 | 0.630 | 0.200 | 0.828 | 0.969 | 0.649 | 0.116 | 0.969 |
| blink-multilingual-64M + Postgres english (RRF) | 32 | 0.938 | 0.733 | 0.219 | 0.922 | 0.969 | 0.737 | 0.116 | 0.969 |
| blink-multilingual-64M + Postgres simple (RRF) | 32 | 0.938 | 0.733 | 0.219 | 0.922 | 0.969 | 0.737 | 0.116 | 0.969 |
| multilingual-e5-small embedder alone | 32 | 0.938 | 0.694 | 0.206 | 0.891 | 0.969 | 0.699 | 0.116 | 0.969 |
| multilingual-e5-small + BM25 (RRF) | 32 | 0.906 | 0.613 | 0.200 | 0.859 | 1.000 | 0.627 | 0.119 | 1.000 |
| multilingual-e5-small + Postgres english (RRF) | 32 | 0.938 | 0.694 | 0.206 | 0.891 | 0.969 | 0.699 | 0.116 | 0.969 |
| multilingual-e5-small + Postgres simple (RRF) | 32 | 0.938 | 0.694 | 0.206 | 0.891 | 0.969 | 0.699 | 0.116 | 0.969 |
| voyage-4-nano embedder alone | 32 | 0.938 | 0.801 | 0.225 | 0.938 | 1.000 | 0.809 | 0.119 | 1.000 |
| voyage-4-nano + BM25 (RRF) | 32 | 0.906 | 0.658 | 0.219 | 0.906 | 1.000 | 0.672 | 0.119 | 1.000 |
| voyage-4-nano + Postgres english (RRF) | 32 | 0.938 | 0.801 | 0.225 | 0.938 | 1.000 | 0.809 | 0.119 | 1.000 |
| voyage-4-nano + Postgres simple (RRF) | 32 | 0.938 | 0.801 | 0.225 | 0.938 | 1.000 | 0.809 | 0.119 | 1.000 |
| qwen3-embedding-0.6b embedder alone | 32 | 0.781 | 0.619 | 0.194 | 0.781 | 1.000 | 0.651 | 0.119 | 1.000 |
| qwen3-embedding-0.6b + BM25 (RRF) | 32 | 0.750 | 0.597 | 0.181 | 0.734 | 0.969 | 0.629 | 0.116 | 0.969 |
| qwen3-embedding-0.6b + Postgres english (RRF) | 32 | 0.781 | 0.619 | 0.194 | 0.781 | 1.000 | 0.651 | 0.119 | 1.000 |
| qwen3-embedding-0.6b + Postgres simple (RRF) | 32 | 0.781 | 0.619 | 0.194 | 0.781 | 1.000 | 0.651 | 0.119 | 1.000 |
| openai-text-embedding-3-large embedder alone | 32 | 0.938 | 0.819 | 0.219 | 0.922 | 1.000 | 0.828 | 0.119 | 1.000 |
| openai-text-embedding-3-large + BM25 (RRF) | 32 | 0.875 | 0.625 | 0.206 | 0.859 | 1.000 | 0.643 | 0.119 | 1.000 |
| openai-text-embedding-3-large + Postgres english (RRF) | 32 | 0.938 | 0.819 | 0.219 | 0.922 | 1.000 | 0.828 | 0.119 | 1.000 |
| openai-text-embedding-3-large + Postgres simple (RRF) | 32 | 0.938 | 0.819 | 0.219 | 0.922 | 1.000 | 0.828 | 0.119 | 1.000 |
| keyword: BM25 | 32 | 0.625 | 0.518 | 0.138 | 0.562 | 0.938 | 0.562 | 0.113 | 0.938 |
| keyword: Postgres english (repo's) | 32 | 0.094 | 0.094 | 0.019 | 0.094 | 0.094 | 0.094 | 0.009 | 0.094 |
| keyword: Postgres simple | 32 | 0.031 | 0.031 | 0.006 | 0.031 | 0.031 | 0.031 | 0.003 | 0.031 |

### service-info: 32 questions (provisional)

| Method | n | Hit@5 | MRR@5 | P@5 | R@5 | Hit@10 | MRR@10 | P@10 | R@10 |
|---|---|---|---|---|---|---|---|---|---|
| embeddinggemma-2 embedder alone | 32 | 0.844 | 0.771 | 0.188 | 0.797 | 0.906 | 0.780 | 0.103 | 0.875 |
| embeddinggemma-2 + BM25 (RRF) | 32 | 0.656 | 0.595 | 0.150 | 0.609 | 0.844 | 0.620 | 0.103 | 0.844 |
| embeddinggemma-2 + Postgres english (RRF) | 32 | 0.844 | 0.771 | 0.188 | 0.797 | 0.906 | 0.780 | 0.103 | 0.875 |
| embeddinggemma-2 + Postgres simple (RRF) | 32 | 0.844 | 0.771 | 0.188 | 0.797 | 0.906 | 0.780 | 0.103 | 0.875 |
| bge-m3-dense embedder alone | 32 | 0.938 | 0.901 | 0.213 | 0.906 | 0.969 | 0.905 | 0.113 | 0.953 |
| bge-m3-dense + BM25 (RRF) | 32 | 0.656 | 0.584 | 0.156 | 0.625 | 0.938 | 0.621 | 0.113 | 0.938 |
| bge-m3-dense + Postgres english (RRF) | 32 | 0.938 | 0.901 | 0.213 | 0.906 | 0.969 | 0.905 | 0.113 | 0.953 |
| bge-m3-dense + Postgres simple (RRF) | 32 | 0.938 | 0.901 | 0.213 | 0.906 | 0.969 | 0.905 | 0.113 | 0.953 |
| bge-m3-dense+sparse embedder alone | 32 | 0.938 | 0.906 | 0.213 | 0.906 | 0.969 | 0.910 | 0.116 | 0.969 |
| bge-m3-dense+sparse + BM25 (RRF) | 32 | 0.656 | 0.616 | 0.163 | 0.641 | 0.938 | 0.652 | 0.113 | 0.938 |
| bge-m3-dense+sparse + Postgres english (RRF) | 32 | 0.938 | 0.906 | 0.213 | 0.906 | 0.969 | 0.910 | 0.116 | 0.969 |
| bge-m3-dense+sparse + Postgres simple (RRF) | 32 | 0.938 | 0.906 | 0.213 | 0.906 | 0.969 | 0.910 | 0.116 | 0.969 |
| blink-multilingual-64M embedder alone | 32 | 0.906 | 0.729 | 0.206 | 0.875 | 0.938 | 0.733 | 0.106 | 0.906 |
| blink-multilingual-64M + BM25 (RRF) | 32 | 0.688 | 0.592 | 0.163 | 0.656 | 0.875 | 0.616 | 0.106 | 0.875 |
| blink-multilingual-64M + Postgres english (RRF) | 32 | 0.906 | 0.729 | 0.206 | 0.875 | 0.938 | 0.733 | 0.106 | 0.906 |
| blink-multilingual-64M + Postgres simple (RRF) | 32 | 0.906 | 0.729 | 0.206 | 0.875 | 0.938 | 0.733 | 0.106 | 0.906 |
| multilingual-e5-small embedder alone | 32 | 0.969 | 0.616 | 0.213 | 0.922 | 0.969 | 0.616 | 0.116 | 0.969 |
| multilingual-e5-small + BM25 (RRF) | 32 | 0.625 | 0.516 | 0.150 | 0.594 | 0.969 | 0.557 | 0.116 | 0.969 |
| multilingual-e5-small + Postgres english (RRF) | 32 | 0.969 | 0.616 | 0.213 | 0.922 | 0.969 | 0.616 | 0.116 | 0.969 |
| multilingual-e5-small + Postgres simple (RRF) | 32 | 0.969 | 0.616 | 0.213 | 0.922 | 0.969 | 0.616 | 0.116 | 0.969 |
| voyage-4-nano embedder alone | 32 | 0.969 | 0.862 | 0.231 | 0.969 | 1.000 | 0.866 | 0.119 | 1.000 |
| voyage-4-nano + BM25 (RRF) | 32 | 0.688 | 0.587 | 0.175 | 0.688 | 0.969 | 0.621 | 0.116 | 0.969 |
| voyage-4-nano + Postgres english (RRF) | 32 | 0.969 | 0.862 | 0.231 | 0.969 | 1.000 | 0.866 | 0.119 | 1.000 |
| voyage-4-nano + Postgres simple (RRF) | 32 | 0.969 | 0.862 | 0.231 | 0.969 | 1.000 | 0.866 | 0.119 | 1.000 |
| qwen3-embedding-0.6b embedder alone | 32 | 0.875 | 0.792 | 0.194 | 0.828 | 0.906 | 0.796 | 0.100 | 0.859 |
| qwen3-embedding-0.6b + BM25 (RRF) | 32 | 0.656 | 0.584 | 0.150 | 0.609 | 0.906 | 0.621 | 0.106 | 0.891 |
| qwen3-embedding-0.6b + Postgres english (RRF) | 32 | 0.875 | 0.792 | 0.194 | 0.828 | 0.906 | 0.796 | 0.100 | 0.859 |
| qwen3-embedding-0.6b + Postgres simple (RRF) | 32 | 0.875 | 0.792 | 0.194 | 0.828 | 0.906 | 0.796 | 0.100 | 0.859 |
| openai-text-embedding-3-large embedder alone | 32 | 0.875 | 0.823 | 0.194 | 0.828 | 0.938 | 0.831 | 0.109 | 0.922 |
| openai-text-embedding-3-large + BM25 (RRF) | 32 | 0.625 | 0.604 | 0.138 | 0.562 | 0.875 | 0.638 | 0.106 | 0.875 |
| openai-text-embedding-3-large + Postgres english (RRF) | 32 | 0.875 | 0.823 | 0.194 | 0.828 | 0.938 | 0.831 | 0.109 | 0.922 |
| openai-text-embedding-3-large + Postgres simple (RRF) | 32 | 0.875 | 0.823 | 0.194 | 0.828 | 0.938 | 0.831 | 0.109 | 0.922 |
| keyword: BM25 | 32 | 0.625 | 0.547 | 0.144 | 0.578 | 0.625 | 0.547 | 0.078 | 0.609 |
| keyword: Postgres english (repo's) | 32 | 0.062 | 0.062 | 0.013 | 0.062 | 0.062 | 0.062 | 0.006 | 0.062 |
| keyword: Postgres simple | 32 | 0.031 | 0.031 | 0.006 | 0.031 | 0.031 | 0.031 | 0.003 | 0.031 |

## Per question→chunk language pair

### ceb→ceb: 9 questions (provisional)

| Method | n | Hit@5 | MRR@5 | P@5 | R@5 | Hit@10 | MRR@10 | P@10 | R@10 |
|---|---|---|---|---|---|---|---|---|---|
| embeddinggemma-2 embedder alone | 9 | 1.000 | 0.796 | 0.333 | 0.833 | 1.000 | 0.796 | 0.189 | 0.944 |
| embeddinggemma-2 + BM25 (RRF) | 9 | 1.000 | 0.944 | 0.311 | 0.778 | 1.000 | 0.944 | 0.200 | 1.000 |
| embeddinggemma-2 + Postgres english (RRF) | 9 | 1.000 | 0.796 | 0.333 | 0.833 | 1.000 | 0.796 | 0.189 | 0.944 |
| embeddinggemma-2 + Postgres simple (RRF) | 9 | 1.000 | 0.796 | 0.333 | 0.833 | 1.000 | 0.796 | 0.189 | 0.944 |
| bge-m3-dense embedder alone | 9 | 1.000 | 0.759 | 0.378 | 0.944 | 1.000 | 0.759 | 0.200 | 1.000 |
| bge-m3-dense + BM25 (RRF) | 9 | 1.000 | 0.833 | 0.356 | 0.889 | 1.000 | 0.833 | 0.200 | 1.000 |
| bge-m3-dense + Postgres english (RRF) | 9 | 1.000 | 0.759 | 0.378 | 0.944 | 1.000 | 0.759 | 0.200 | 1.000 |
| bge-m3-dense + Postgres simple (RRF) | 9 | 1.000 | 0.759 | 0.378 | 0.944 | 1.000 | 0.759 | 0.200 | 1.000 |
| bge-m3-dense+sparse embedder alone | 9 | 1.000 | 0.889 | 0.378 | 0.944 | 1.000 | 0.889 | 0.200 | 1.000 |
| bge-m3-dense+sparse + BM25 (RRF) | 9 | 1.000 | 0.944 | 0.378 | 0.944 | 1.000 | 0.944 | 0.200 | 1.000 |
| bge-m3-dense+sparse + Postgres english (RRF) | 9 | 1.000 | 0.889 | 0.378 | 0.944 | 1.000 | 0.889 | 0.200 | 1.000 |
| bge-m3-dense+sparse + Postgres simple (RRF) | 9 | 1.000 | 0.889 | 0.378 | 0.944 | 1.000 | 0.889 | 0.200 | 1.000 |
| blink-multilingual-64M embedder alone | 9 | 1.000 | 0.856 | 0.333 | 0.833 | 1.000 | 0.856 | 0.189 | 0.944 |
| blink-multilingual-64M + BM25 (RRF) | 9 | 1.000 | 0.856 | 0.311 | 0.778 | 1.000 | 0.856 | 0.200 | 1.000 |
| blink-multilingual-64M + Postgres english (RRF) | 9 | 1.000 | 0.856 | 0.333 | 0.833 | 1.000 | 0.856 | 0.189 | 0.944 |
| blink-multilingual-64M + Postgres simple (RRF) | 9 | 1.000 | 0.856 | 0.333 | 0.833 | 1.000 | 0.856 | 0.189 | 0.944 |
| multilingual-e5-small embedder alone | 9 | 1.000 | 0.722 | 0.333 | 0.833 | 1.000 | 0.722 | 0.200 | 1.000 |
| multilingual-e5-small + BM25 (RRF) | 9 | 1.000 | 0.759 | 0.289 | 0.722 | 1.000 | 0.759 | 0.200 | 1.000 |
| multilingual-e5-small + Postgres english (RRF) | 9 | 1.000 | 0.722 | 0.333 | 0.833 | 1.000 | 0.722 | 0.200 | 1.000 |
| multilingual-e5-small + Postgres simple (RRF) | 9 | 1.000 | 0.722 | 0.333 | 0.833 | 1.000 | 0.722 | 0.200 | 1.000 |
| voyage-4-nano embedder alone | 9 | 1.000 | 0.833 | 0.400 | 1.000 | 1.000 | 0.833 | 0.200 | 1.000 |
| voyage-4-nano + BM25 (RRF) | 9 | 1.000 | 0.944 | 0.356 | 0.889 | 1.000 | 0.944 | 0.200 | 1.000 |
| voyage-4-nano + Postgres english (RRF) | 9 | 1.000 | 0.833 | 0.400 | 1.000 | 1.000 | 0.833 | 0.200 | 1.000 |
| voyage-4-nano + Postgres simple (RRF) | 9 | 1.000 | 0.833 | 0.400 | 1.000 | 1.000 | 0.833 | 0.200 | 1.000 |
| qwen3-embedding-0.6b embedder alone | 9 | 1.000 | 0.750 | 0.333 | 0.833 | 1.000 | 0.750 | 0.189 | 0.944 |
| qwen3-embedding-0.6b + BM25 (RRF) | 9 | 1.000 | 0.833 | 0.333 | 0.833 | 1.000 | 0.833 | 0.200 | 1.000 |
| qwen3-embedding-0.6b + Postgres english (RRF) | 9 | 1.000 | 0.750 | 0.333 | 0.833 | 1.000 | 0.750 | 0.189 | 0.944 |
| qwen3-embedding-0.6b + Postgres simple (RRF) | 9 | 1.000 | 0.750 | 0.333 | 0.833 | 1.000 | 0.750 | 0.189 | 0.944 |
| openai-text-embedding-3-large embedder alone | 9 | 1.000 | 0.704 | 0.333 | 0.833 | 1.000 | 0.704 | 0.200 | 1.000 |
| openai-text-embedding-3-large + BM25 (RRF) | 9 | 1.000 | 0.889 | 0.333 | 0.833 | 1.000 | 0.889 | 0.200 | 1.000 |
| openai-text-embedding-3-large + Postgres english (RRF) | 9 | 1.000 | 0.704 | 0.333 | 0.833 | 1.000 | 0.704 | 0.200 | 1.000 |
| openai-text-embedding-3-large + Postgres simple (RRF) | 9 | 1.000 | 0.704 | 0.333 | 0.833 | 1.000 | 0.704 | 0.200 | 1.000 |
| keyword: BM25 | 9 | 1.000 | 0.926 | 0.267 | 0.667 | 1.000 | 0.926 | 0.200 | 1.000 |
| keyword: Postgres english (repo's) | 9 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 |
| keyword: Postgres simple | 9 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 |

### ceb→en: 32 questions (provisional)

| Method | n | Hit@5 | MRR@5 | P@5 | R@5 | Hit@10 | MRR@10 | P@10 | R@10 |
|---|---|---|---|---|---|---|---|---|---|
| embeddinggemma-2 embedder alone | 32 | 0.844 | 0.690 | 0.206 | 0.797 | 0.969 | 0.707 | 0.122 | 0.953 |
| embeddinggemma-2 + BM25 (RRF) | 32 | 0.688 | 0.544 | 0.169 | 0.625 | 0.844 | 0.565 | 0.113 | 0.844 |
| embeddinggemma-2 + Postgres english (RRF) | 32 | 0.844 | 0.690 | 0.206 | 0.797 | 0.969 | 0.707 | 0.122 | 0.953 |
| embeddinggemma-2 + Postgres simple (RRF) | 32 | 0.844 | 0.690 | 0.206 | 0.797 | 0.969 | 0.707 | 0.122 | 0.953 |
| bge-m3-dense embedder alone | 32 | 1.000 | 0.876 | 0.250 | 0.984 | 1.000 | 0.876 | 0.128 | 1.000 |
| bge-m3-dense + BM25 (RRF) | 32 | 0.750 | 0.529 | 0.194 | 0.719 | 0.906 | 0.549 | 0.119 | 0.906 |
| bge-m3-dense + Postgres english (RRF) | 32 | 1.000 | 0.876 | 0.250 | 0.984 | 1.000 | 0.876 | 0.128 | 1.000 |
| bge-m3-dense + Postgres simple (RRF) | 32 | 1.000 | 0.876 | 0.250 | 0.984 | 1.000 | 0.876 | 0.128 | 1.000 |
| bge-m3-dense+sparse embedder alone | 32 | 1.000 | 0.876 | 0.250 | 0.984 | 1.000 | 0.876 | 0.128 | 1.000 |
| bge-m3-dense+sparse + BM25 (RRF) | 32 | 0.750 | 0.558 | 0.200 | 0.734 | 0.906 | 0.579 | 0.119 | 0.906 |
| bge-m3-dense+sparse + Postgres english (RRF) | 32 | 1.000 | 0.876 | 0.250 | 0.984 | 1.000 | 0.876 | 0.128 | 1.000 |
| bge-m3-dense+sparse + Postgres simple (RRF) | 32 | 1.000 | 0.876 | 0.250 | 0.984 | 1.000 | 0.876 | 0.128 | 1.000 |
| blink-multilingual-64M embedder alone | 32 | 0.812 | 0.599 | 0.200 | 0.766 | 0.906 | 0.613 | 0.116 | 0.891 |
| blink-multilingual-64M + BM25 (RRF) | 32 | 0.625 | 0.493 | 0.156 | 0.562 | 0.812 | 0.520 | 0.109 | 0.812 |
| blink-multilingual-64M + Postgres english (RRF) | 32 | 0.812 | 0.599 | 0.200 | 0.766 | 0.906 | 0.613 | 0.116 | 0.891 |
| blink-multilingual-64M + Postgres simple (RRF) | 32 | 0.812 | 0.599 | 0.200 | 0.766 | 0.906 | 0.613 | 0.116 | 0.891 |
| multilingual-e5-small embedder alone | 32 | 0.969 | 0.655 | 0.231 | 0.922 | 1.000 | 0.660 | 0.128 | 1.000 |
| multilingual-e5-small + BM25 (RRF) | 32 | 0.719 | 0.433 | 0.169 | 0.641 | 0.938 | 0.459 | 0.122 | 0.938 |
| multilingual-e5-small + Postgres english (RRF) | 32 | 0.969 | 0.655 | 0.231 | 0.922 | 1.000 | 0.660 | 0.128 | 1.000 |
| multilingual-e5-small + Postgres simple (RRF) | 32 | 0.969 | 0.655 | 0.231 | 0.922 | 1.000 | 0.660 | 0.128 | 1.000 |
| voyage-4-nano embedder alone | 32 | 1.000 | 0.907 | 0.256 | 1.000 | 1.000 | 0.907 | 0.128 | 1.000 |
| voyage-4-nano + BM25 (RRF) | 32 | 0.781 | 0.542 | 0.200 | 0.750 | 0.938 | 0.561 | 0.122 | 0.938 |
| voyage-4-nano + Postgres english (RRF) | 32 | 1.000 | 0.907 | 0.256 | 1.000 | 1.000 | 0.907 | 0.128 | 1.000 |
| voyage-4-nano + Postgres simple (RRF) | 32 | 1.000 | 0.907 | 0.256 | 1.000 | 1.000 | 0.907 | 0.128 | 1.000 |
| qwen3-embedding-0.6b embedder alone | 32 | 0.844 | 0.648 | 0.206 | 0.797 | 0.969 | 0.666 | 0.122 | 0.953 |
| qwen3-embedding-0.6b + BM25 (RRF) | 32 | 0.656 | 0.506 | 0.169 | 0.609 | 0.844 | 0.531 | 0.113 | 0.844 |
| qwen3-embedding-0.6b + Postgres english (RRF) | 32 | 0.844 | 0.648 | 0.206 | 0.797 | 0.969 | 0.666 | 0.122 | 0.953 |
| qwen3-embedding-0.6b + Postgres simple (RRF) | 32 | 0.844 | 0.648 | 0.206 | 0.797 | 0.969 | 0.666 | 0.122 | 0.953 |
| openai-text-embedding-3-large embedder alone | 32 | 0.906 | 0.728 | 0.219 | 0.859 | 1.000 | 0.740 | 0.128 | 1.000 |
| openai-text-embedding-3-large + BM25 (RRF) | 32 | 0.688 | 0.534 | 0.175 | 0.641 | 0.875 | 0.559 | 0.116 | 0.875 |
| openai-text-embedding-3-large + Postgres english (RRF) | 32 | 0.906 | 0.728 | 0.219 | 0.859 | 1.000 | 0.740 | 0.128 | 1.000 |
| openai-text-embedding-3-large + Postgres simple (RRF) | 32 | 0.906 | 0.728 | 0.219 | 0.859 | 1.000 | 0.740 | 0.128 | 1.000 |
| keyword: BM25 | 32 | 0.562 | 0.428 | 0.131 | 0.469 | 0.688 | 0.445 | 0.097 | 0.688 |
| keyword: Postgres english (repo's) | 32 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 |
| keyword: Postgres simple | 32 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 |

### en→en: 32 questions (provisional)

| Method | n | Hit@5 | MRR@5 | P@5 | R@5 | Hit@10 | MRR@10 | P@10 | R@10 |
|---|---|---|---|---|---|---|---|---|---|
| embeddinggemma-2 embedder alone | 32 | 1.000 | 0.961 | 0.200 | 1.000 | 1.000 | 0.961 | 0.100 | 1.000 |
| embeddinggemma-2 + BM25 (RRF) | 32 | 1.000 | 0.859 | 0.200 | 1.000 | 1.000 | 0.859 | 0.100 | 1.000 |
| embeddinggemma-2 + Postgres english (RRF) | 32 | 1.000 | 0.961 | 0.200 | 1.000 | 1.000 | 0.961 | 0.100 | 1.000 |
| embeddinggemma-2 + Postgres simple (RRF) | 32 | 1.000 | 0.961 | 0.200 | 1.000 | 1.000 | 0.961 | 0.100 | 1.000 |
| bge-m3-dense embedder alone | 32 | 1.000 | 0.984 | 0.200 | 1.000 | 1.000 | 0.984 | 0.100 | 1.000 |
| bge-m3-dense + BM25 (RRF) | 32 | 1.000 | 0.906 | 0.200 | 1.000 | 1.000 | 0.906 | 0.100 | 1.000 |
| bge-m3-dense + Postgres english (RRF) | 32 | 1.000 | 0.984 | 0.200 | 1.000 | 1.000 | 0.984 | 0.100 | 1.000 |
| bge-m3-dense + Postgres simple (RRF) | 32 | 1.000 | 0.984 | 0.200 | 1.000 | 1.000 | 0.984 | 0.100 | 1.000 |
| bge-m3-dense+sparse embedder alone | 32 | 1.000 | 1.000 | 0.200 | 1.000 | 1.000 | 1.000 | 0.100 | 1.000 |
| bge-m3-dense+sparse + BM25 (RRF) | 32 | 1.000 | 0.927 | 0.200 | 1.000 | 1.000 | 0.927 | 0.100 | 1.000 |
| bge-m3-dense+sparse + Postgres english (RRF) | 32 | 1.000 | 1.000 | 0.200 | 1.000 | 1.000 | 1.000 | 0.100 | 1.000 |
| bge-m3-dense+sparse + Postgres simple (RRF) | 32 | 1.000 | 1.000 | 0.200 | 1.000 | 1.000 | 1.000 | 0.100 | 1.000 |
| blink-multilingual-64M embedder alone | 32 | 1.000 | 0.917 | 0.200 | 1.000 | 1.000 | 0.917 | 0.100 | 1.000 |
| blink-multilingual-64M + BM25 (RRF) | 32 | 0.969 | 0.859 | 0.194 | 0.969 | 1.000 | 0.863 | 0.100 | 1.000 |
| blink-multilingual-64M + Postgres english (RRF) | 32 | 1.000 | 0.917 | 0.200 | 1.000 | 1.000 | 0.917 | 0.100 | 1.000 |
| blink-multilingual-64M + Postgres simple (RRF) | 32 | 1.000 | 0.917 | 0.200 | 1.000 | 1.000 | 0.917 | 0.100 | 1.000 |
| multilingual-e5-small embedder alone | 32 | 1.000 | 0.956 | 0.200 | 1.000 | 1.000 | 0.956 | 0.100 | 1.000 |
| multilingual-e5-small + BM25 (RRF) | 32 | 1.000 | 0.909 | 0.200 | 1.000 | 1.000 | 0.909 | 0.100 | 1.000 |
| multilingual-e5-small + Postgres english (RRF) | 32 | 1.000 | 0.956 | 0.200 | 1.000 | 1.000 | 0.956 | 0.100 | 1.000 |
| multilingual-e5-small + Postgres simple (RRF) | 32 | 1.000 | 0.956 | 0.200 | 1.000 | 1.000 | 0.956 | 0.100 | 1.000 |
| voyage-4-nano embedder alone | 32 | 1.000 | 0.919 | 0.200 | 1.000 | 1.000 | 0.919 | 0.100 | 1.000 |
| voyage-4-nano + BM25 (RRF) | 32 | 1.000 | 0.890 | 0.200 | 1.000 | 1.000 | 0.890 | 0.100 | 1.000 |
| voyage-4-nano + Postgres english (RRF) | 32 | 1.000 | 0.919 | 0.200 | 1.000 | 1.000 | 0.919 | 0.100 | 1.000 |
| voyage-4-nano + Postgres simple (RRF) | 32 | 1.000 | 0.919 | 0.200 | 1.000 | 1.000 | 0.919 | 0.100 | 1.000 |
| qwen3-embedding-0.6b embedder alone | 32 | 1.000 | 0.964 | 0.200 | 1.000 | 1.000 | 0.964 | 0.100 | 1.000 |
| qwen3-embedding-0.6b + BM25 (RRF) | 32 | 1.000 | 0.917 | 0.200 | 1.000 | 1.000 | 0.917 | 0.100 | 1.000 |
| qwen3-embedding-0.6b + Postgres english (RRF) | 32 | 1.000 | 0.964 | 0.200 | 1.000 | 1.000 | 0.964 | 0.100 | 1.000 |
| qwen3-embedding-0.6b + Postgres simple (RRF) | 32 | 1.000 | 0.964 | 0.200 | 1.000 | 1.000 | 0.964 | 0.100 | 1.000 |
| openai-text-embedding-3-large embedder alone | 32 | 1.000 | 0.984 | 0.200 | 1.000 | 1.000 | 0.984 | 0.100 | 1.000 |
| openai-text-embedding-3-large + BM25 (RRF) | 32 | 1.000 | 0.857 | 0.200 | 1.000 | 1.000 | 0.857 | 0.100 | 1.000 |
| openai-text-embedding-3-large + Postgres english (RRF) | 32 | 1.000 | 0.984 | 0.200 | 1.000 | 1.000 | 0.984 | 0.100 | 1.000 |
| openai-text-embedding-3-large + Postgres simple (RRF) | 32 | 1.000 | 0.984 | 0.200 | 1.000 | 1.000 | 0.984 | 0.100 | 1.000 |
| keyword: BM25 | 32 | 0.875 | 0.806 | 0.175 | 0.875 | 0.969 | 0.820 | 0.097 | 0.969 |
| keyword: Postgres english (repo's) | 32 | 0.219 | 0.219 | 0.044 | 0.219 | 0.219 | 0.219 | 0.022 | 0.219 |
| keyword: Postgres simple | 32 | 0.062 | 0.062 | 0.013 | 0.062 | 0.062 | 0.062 | 0.006 | 0.062 |

### fil→en: 32 questions (provisional)

| Method | n | Hit@5 | MRR@5 | P@5 | R@5 | Hit@10 | MRR@10 | P@10 | R@10 |
|---|---|---|---|---|---|---|---|---|---|
| embeddinggemma-2 embedder alone | 32 | 0.906 | 0.721 | 0.225 | 0.875 | 1.000 | 0.735 | 0.125 | 0.984 |
| embeddinggemma-2 + BM25 (RRF) | 32 | 0.719 | 0.572 | 0.181 | 0.672 | 0.906 | 0.597 | 0.116 | 0.891 |
| embeddinggemma-2 + Postgres english (RRF) | 32 | 0.906 | 0.721 | 0.225 | 0.875 | 1.000 | 0.735 | 0.125 | 0.984 |
| embeddinggemma-2 + Postgres simple (RRF) | 32 | 0.906 | 0.721 | 0.225 | 0.875 | 1.000 | 0.735 | 0.125 | 0.984 |
| bge-m3-dense embedder alone | 32 | 1.000 | 0.977 | 0.256 | 1.000 | 1.000 | 0.977 | 0.128 | 1.000 |
| bge-m3-dense + BM25 (RRF) | 32 | 0.781 | 0.604 | 0.206 | 0.766 | 1.000 | 0.629 | 0.125 | 0.984 |
| bge-m3-dense + Postgres english (RRF) | 32 | 1.000 | 0.977 | 0.256 | 1.000 | 1.000 | 0.977 | 0.128 | 1.000 |
| bge-m3-dense + Postgres simple (RRF) | 32 | 1.000 | 0.977 | 0.256 | 1.000 | 1.000 | 0.977 | 0.128 | 1.000 |
| bge-m3-dense+sparse embedder alone | 32 | 1.000 | 0.956 | 0.250 | 0.984 | 1.000 | 0.956 | 0.128 | 1.000 |
| bge-m3-dense+sparse + BM25 (RRF) | 32 | 0.781 | 0.603 | 0.200 | 0.750 | 1.000 | 0.627 | 0.125 | 0.984 |
| bge-m3-dense+sparse + Postgres english (RRF) | 32 | 1.000 | 0.956 | 0.250 | 0.984 | 1.000 | 0.956 | 0.128 | 1.000 |
| bge-m3-dense+sparse + Postgres simple (RRF) | 32 | 1.000 | 0.956 | 0.250 | 0.984 | 1.000 | 0.956 | 0.128 | 1.000 |
| blink-multilingual-64M embedder alone | 32 | 0.906 | 0.698 | 0.231 | 0.891 | 0.969 | 0.708 | 0.125 | 0.969 |
| blink-multilingual-64M + BM25 (RRF) | 32 | 0.688 | 0.536 | 0.188 | 0.672 | 0.969 | 0.572 | 0.125 | 0.969 |
| blink-multilingual-64M + Postgres english (RRF) | 32 | 0.906 | 0.698 | 0.231 | 0.891 | 0.969 | 0.708 | 0.125 | 0.969 |
| blink-multilingual-64M + Postgres simple (RRF) | 32 | 0.906 | 0.698 | 0.231 | 0.891 | 0.969 | 0.708 | 0.125 | 0.969 |
| multilingual-e5-small embedder alone | 32 | 0.938 | 0.693 | 0.213 | 0.859 | 0.969 | 0.698 | 0.122 | 0.953 |
| multilingual-e5-small + BM25 (RRF) | 32 | 0.750 | 0.507 | 0.169 | 0.656 | 0.969 | 0.532 | 0.122 | 0.953 |
| multilingual-e5-small + Postgres english (RRF) | 32 | 0.938 | 0.693 | 0.213 | 0.859 | 0.969 | 0.698 | 0.122 | 0.953 |
| multilingual-e5-small + Postgres simple (RRF) | 32 | 0.938 | 0.693 | 0.213 | 0.859 | 0.969 | 0.698 | 0.122 | 0.953 |
| voyage-4-nano embedder alone | 32 | 1.000 | 0.849 | 0.250 | 0.984 | 1.000 | 0.849 | 0.125 | 0.984 |
| voyage-4-nano + BM25 (RRF) | 32 | 0.781 | 0.553 | 0.200 | 0.750 | 1.000 | 0.578 | 0.125 | 0.984 |
| voyage-4-nano + Postgres english (RRF) | 32 | 1.000 | 0.849 | 0.250 | 0.984 | 1.000 | 0.849 | 0.125 | 0.984 |
| voyage-4-nano + Postgres simple (RRF) | 32 | 1.000 | 0.849 | 0.250 | 0.984 | 1.000 | 0.849 | 0.125 | 0.984 |
| qwen3-embedding-0.6b embedder alone | 32 | 0.844 | 0.741 | 0.213 | 0.812 | 0.969 | 0.759 | 0.119 | 0.938 |
| qwen3-embedding-0.6b + BM25 (RRF) | 32 | 0.688 | 0.584 | 0.175 | 0.641 | 0.906 | 0.613 | 0.113 | 0.875 |
| qwen3-embedding-0.6b + Postgres english (RRF) | 32 | 0.844 | 0.741 | 0.213 | 0.812 | 0.969 | 0.759 | 0.119 | 0.938 |
| qwen3-embedding-0.6b + Postgres simple (RRF) | 32 | 0.844 | 0.741 | 0.213 | 0.812 | 0.969 | 0.759 | 0.119 | 0.938 |
| openai-text-embedding-3-large embedder alone | 32 | 0.938 | 0.842 | 0.225 | 0.891 | 1.000 | 0.851 | 0.128 | 1.000 |
| openai-text-embedding-3-large + BM25 (RRF) | 32 | 0.719 | 0.565 | 0.181 | 0.672 | 1.000 | 0.600 | 0.125 | 0.984 |
| openai-text-embedding-3-large + Postgres english (RRF) | 32 | 0.938 | 0.842 | 0.225 | 0.891 | 1.000 | 0.851 | 0.128 | 1.000 |
| openai-text-embedding-3-large + Postgres simple (RRF) | 32 | 0.938 | 0.842 | 0.225 | 0.891 | 1.000 | 0.851 | 0.128 | 1.000 |
| keyword: BM25 | 32 | 0.562 | 0.441 | 0.131 | 0.469 | 0.719 | 0.461 | 0.091 | 0.672 |
| keyword: Postgres english (repo's) | 32 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 |
| keyword: Postgres simple | 32 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 |

### fil→fil: 9 questions (provisional)

| Method | n | Hit@5 | MRR@5 | P@5 | R@5 | Hit@10 | MRR@10 | P@10 | R@10 |
|---|---|---|---|---|---|---|---|---|---|
| embeddinggemma-2 embedder alone | 9 | 1.000 | 0.796 | 0.356 | 0.889 | 1.000 | 0.796 | 0.189 | 0.944 |
| embeddinggemma-2 + BM25 (RRF) | 9 | 1.000 | 1.000 | 0.333 | 0.833 | 1.000 | 1.000 | 0.189 | 0.944 |
| embeddinggemma-2 + Postgres english (RRF) | 9 | 1.000 | 0.796 | 0.356 | 0.889 | 1.000 | 0.796 | 0.189 | 0.944 |
| embeddinggemma-2 + Postgres simple (RRF) | 9 | 1.000 | 0.796 | 0.356 | 0.889 | 1.000 | 0.796 | 0.189 | 0.944 |
| bge-m3-dense embedder alone | 9 | 1.000 | 1.000 | 0.400 | 1.000 | 1.000 | 1.000 | 0.200 | 1.000 |
| bge-m3-dense + BM25 (RRF) | 9 | 1.000 | 1.000 | 0.378 | 0.944 | 1.000 | 1.000 | 0.189 | 0.944 |
| bge-m3-dense + Postgres english (RRF) | 9 | 1.000 | 1.000 | 0.400 | 1.000 | 1.000 | 1.000 | 0.200 | 1.000 |
| bge-m3-dense + Postgres simple (RRF) | 9 | 1.000 | 1.000 | 0.400 | 1.000 | 1.000 | 1.000 | 0.200 | 1.000 |
| bge-m3-dense+sparse embedder alone | 9 | 1.000 | 1.000 | 0.378 | 0.944 | 1.000 | 1.000 | 0.200 | 1.000 |
| bge-m3-dense+sparse + BM25 (RRF) | 9 | 1.000 | 1.000 | 0.356 | 0.889 | 1.000 | 1.000 | 0.189 | 0.944 |
| bge-m3-dense+sparse + Postgres english (RRF) | 9 | 1.000 | 1.000 | 0.378 | 0.944 | 1.000 | 1.000 | 0.200 | 1.000 |
| bge-m3-dense+sparse + Postgres simple (RRF) | 9 | 1.000 | 1.000 | 0.378 | 0.944 | 1.000 | 1.000 | 0.200 | 1.000 |
| blink-multilingual-64M embedder alone | 9 | 1.000 | 0.759 | 0.378 | 0.944 | 1.000 | 0.759 | 0.200 | 1.000 |
| blink-multilingual-64M + BM25 (RRF) | 9 | 1.000 | 0.944 | 0.378 | 0.944 | 1.000 | 0.944 | 0.200 | 1.000 |
| blink-multilingual-64M + Postgres english (RRF) | 9 | 1.000 | 0.759 | 0.378 | 0.944 | 1.000 | 0.759 | 0.200 | 1.000 |
| blink-multilingual-64M + Postgres simple (RRF) | 9 | 1.000 | 0.759 | 0.378 | 0.944 | 1.000 | 0.759 | 0.200 | 1.000 |
| multilingual-e5-small embedder alone | 9 | 1.000 | 0.889 | 0.289 | 0.722 | 1.000 | 0.889 | 0.189 | 0.944 |
| multilingual-e5-small + BM25 (RRF) | 9 | 1.000 | 0.944 | 0.267 | 0.667 | 1.000 | 0.944 | 0.189 | 0.944 |
| multilingual-e5-small + Postgres english (RRF) | 9 | 1.000 | 0.889 | 0.289 | 0.722 | 1.000 | 0.889 | 0.189 | 0.944 |
| multilingual-e5-small + Postgres simple (RRF) | 9 | 1.000 | 0.889 | 0.289 | 0.722 | 1.000 | 0.889 | 0.189 | 0.944 |
| voyage-4-nano embedder alone | 9 | 1.000 | 0.630 | 0.378 | 0.944 | 1.000 | 0.630 | 0.189 | 0.944 |
| voyage-4-nano + BM25 (RRF) | 9 | 1.000 | 0.870 | 0.356 | 0.889 | 1.000 | 0.870 | 0.189 | 0.944 |
| voyage-4-nano + Postgres english (RRF) | 9 | 1.000 | 0.630 | 0.378 | 0.944 | 1.000 | 0.630 | 0.189 | 0.944 |
| voyage-4-nano + Postgres simple (RRF) | 9 | 1.000 | 0.630 | 0.378 | 0.944 | 1.000 | 0.630 | 0.189 | 0.944 |
| qwen3-embedding-0.6b embedder alone | 9 | 1.000 | 0.870 | 0.356 | 0.889 | 1.000 | 0.870 | 0.178 | 0.889 |
| qwen3-embedding-0.6b + BM25 (RRF) | 9 | 1.000 | 0.926 | 0.333 | 0.833 | 1.000 | 0.926 | 0.178 | 0.889 |
| qwen3-embedding-0.6b + Postgres english (RRF) | 9 | 1.000 | 0.870 | 0.356 | 0.889 | 1.000 | 0.870 | 0.178 | 0.889 |
| qwen3-embedding-0.6b + Postgres simple (RRF) | 9 | 1.000 | 0.870 | 0.356 | 0.889 | 1.000 | 0.870 | 0.178 | 0.889 |
| openai-text-embedding-3-large embedder alone | 9 | 1.000 | 0.889 | 0.333 | 0.833 | 1.000 | 0.889 | 0.200 | 1.000 |
| openai-text-embedding-3-large + BM25 (RRF) | 9 | 1.000 | 1.000 | 0.333 | 0.833 | 1.000 | 1.000 | 0.189 | 0.944 |
| openai-text-embedding-3-large + Postgres english (RRF) | 9 | 1.000 | 0.889 | 0.333 | 0.833 | 1.000 | 0.889 | 0.200 | 1.000 |
| openai-text-embedding-3-large + Postgres simple (RRF) | 9 | 1.000 | 0.889 | 0.333 | 0.833 | 1.000 | 0.889 | 0.200 | 1.000 |
| keyword: BM25 | 9 | 1.000 | 0.944 | 0.267 | 0.667 | 1.000 | 0.944 | 0.167 | 0.833 |
| keyword: Postgres english (repo's) | 9 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 |
| keyword: Postgres simple | 9 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 |

### ilo→en: 32 questions (provisional)

| Method | n | Hit@5 | MRR@5 | P@5 | R@5 | Hit@10 | MRR@10 | P@10 | R@10 |
|---|---|---|---|---|---|---|---|---|---|
| embeddinggemma-2 embedder alone | 32 | 0.812 | 0.662 | 0.194 | 0.750 | 0.906 | 0.674 | 0.116 | 0.891 |
| embeddinggemma-2 + BM25 (RRF) | 32 | 0.656 | 0.482 | 0.156 | 0.578 | 0.875 | 0.513 | 0.116 | 0.875 |
| embeddinggemma-2 + Postgres english (RRF) | 32 | 0.812 | 0.662 | 0.194 | 0.750 | 0.906 | 0.674 | 0.116 | 0.891 |
| embeddinggemma-2 + Postgres simple (RRF) | 32 | 0.812 | 0.662 | 0.194 | 0.750 | 0.906 | 0.674 | 0.116 | 0.891 |
| bge-m3-dense embedder alone | 32 | 0.875 | 0.768 | 0.225 | 0.859 | 0.938 | 0.777 | 0.119 | 0.922 |
| bge-m3-dense + BM25 (RRF) | 32 | 0.781 | 0.601 | 0.200 | 0.750 | 0.875 | 0.616 | 0.116 | 0.875 |
| bge-m3-dense + Postgres english (RRF) | 32 | 0.875 | 0.768 | 0.225 | 0.859 | 0.938 | 0.777 | 0.119 | 0.922 |
| bge-m3-dense + Postgres simple (RRF) | 32 | 0.875 | 0.768 | 0.225 | 0.859 | 0.938 | 0.777 | 0.119 | 0.922 |
| bge-m3-dense+sparse embedder alone | 32 | 0.906 | 0.804 | 0.231 | 0.891 | 0.938 | 0.808 | 0.122 | 0.938 |
| bge-m3-dense+sparse + BM25 (RRF) | 32 | 0.781 | 0.587 | 0.200 | 0.750 | 0.875 | 0.600 | 0.116 | 0.875 |
| bge-m3-dense+sparse + Postgres english (RRF) | 32 | 0.906 | 0.804 | 0.231 | 0.891 | 0.938 | 0.808 | 0.122 | 0.938 |
| bge-m3-dense+sparse + Postgres simple (RRF) | 32 | 0.906 | 0.804 | 0.231 | 0.891 | 0.938 | 0.808 | 0.122 | 0.938 |
| blink-multilingual-64M embedder alone | 32 | 0.844 | 0.649 | 0.200 | 0.781 | 0.906 | 0.660 | 0.116 | 0.891 |
| blink-multilingual-64M + BM25 (RRF) | 32 | 0.781 | 0.517 | 0.188 | 0.719 | 0.844 | 0.526 | 0.113 | 0.844 |
| blink-multilingual-64M + Postgres english (RRF) | 32 | 0.844 | 0.649 | 0.200 | 0.781 | 0.906 | 0.660 | 0.116 | 0.891 |
| blink-multilingual-64M + Postgres simple (RRF) | 32 | 0.844 | 0.649 | 0.200 | 0.781 | 0.906 | 0.660 | 0.116 | 0.891 |
| multilingual-e5-small embedder alone | 32 | 0.812 | 0.453 | 0.194 | 0.750 | 0.938 | 0.468 | 0.122 | 0.938 |
| multilingual-e5-small + BM25 (RRF) | 32 | 0.656 | 0.476 | 0.169 | 0.609 | 0.938 | 0.516 | 0.122 | 0.938 |
| multilingual-e5-small + Postgres english (RRF) | 32 | 0.812 | 0.453 | 0.194 | 0.750 | 0.938 | 0.468 | 0.122 | 0.938 |
| multilingual-e5-small + Postgres simple (RRF) | 32 | 0.812 | 0.453 | 0.194 | 0.750 | 0.938 | 0.468 | 0.122 | 0.938 |
| voyage-4-nano embedder alone | 32 | 0.875 | 0.797 | 0.231 | 0.875 | 1.000 | 0.814 | 0.128 | 1.000 |
| voyage-4-nano + BM25 (RRF) | 32 | 0.781 | 0.576 | 0.213 | 0.781 | 0.938 | 0.597 | 0.122 | 0.938 |
| voyage-4-nano + Postgres english (RRF) | 32 | 0.875 | 0.797 | 0.231 | 0.875 | 1.000 | 0.814 | 0.128 | 1.000 |
| voyage-4-nano + Postgres simple (RRF) | 32 | 0.875 | 0.797 | 0.231 | 0.875 | 1.000 | 0.814 | 0.128 | 1.000 |
| qwen3-embedding-0.6b embedder alone | 32 | 0.875 | 0.722 | 0.225 | 0.859 | 0.938 | 0.732 | 0.119 | 0.922 |
| qwen3-embedding-0.6b + BM25 (RRF) | 32 | 0.688 | 0.497 | 0.175 | 0.641 | 0.906 | 0.530 | 0.119 | 0.906 |
| qwen3-embedding-0.6b + Postgres english (RRF) | 32 | 0.875 | 0.722 | 0.225 | 0.859 | 0.938 | 0.732 | 0.119 | 0.922 |
| qwen3-embedding-0.6b + Postgres simple (RRF) | 32 | 0.875 | 0.722 | 0.225 | 0.859 | 0.938 | 0.732 | 0.119 | 0.922 |
| openai-text-embedding-3-large embedder alone | 32 | 0.750 | 0.615 | 0.188 | 0.703 | 0.875 | 0.633 | 0.113 | 0.859 |
| openai-text-embedding-3-large + BM25 (RRF) | 32 | 0.656 | 0.470 | 0.156 | 0.578 | 0.875 | 0.499 | 0.116 | 0.875 |
| openai-text-embedding-3-large + Postgres english (RRF) | 32 | 0.750 | 0.615 | 0.188 | 0.703 | 0.875 | 0.633 | 0.113 | 0.859 |
| openai-text-embedding-3-large + Postgres simple (RRF) | 32 | 0.750 | 0.615 | 0.188 | 0.703 | 0.875 | 0.633 | 0.113 | 0.859 |
| keyword: BM25 | 32 | 0.625 | 0.359 | 0.144 | 0.531 | 0.781 | 0.379 | 0.106 | 0.781 |
| keyword: Postgres english (repo's) | 32 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 |
| keyword: Postgres simple | 32 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 |

### ilo→ilo: 9 questions (provisional)

| Method | n | Hit@5 | MRR@5 | P@5 | R@5 | Hit@10 | MRR@10 | P@10 | R@10 |
|---|---|---|---|---|---|---|---|---|---|
| embeddinggemma-2 embedder alone | 9 | 1.000 | 0.815 | 0.311 | 0.778 | 1.000 | 0.815 | 0.189 | 0.944 |
| embeddinggemma-2 + BM25 (RRF) | 9 | 1.000 | 0.944 | 0.289 | 0.722 | 1.000 | 0.944 | 0.200 | 1.000 |
| embeddinggemma-2 + Postgres english (RRF) | 9 | 1.000 | 0.815 | 0.311 | 0.778 | 1.000 | 0.815 | 0.189 | 0.944 |
| embeddinggemma-2 + Postgres simple (RRF) | 9 | 1.000 | 0.815 | 0.311 | 0.778 | 1.000 | 0.815 | 0.189 | 0.944 |
| bge-m3-dense embedder alone | 9 | 1.000 | 0.833 | 0.378 | 0.944 | 1.000 | 0.833 | 0.189 | 0.944 |
| bge-m3-dense + BM25 (RRF) | 9 | 1.000 | 0.944 | 0.356 | 0.889 | 1.000 | 0.944 | 0.200 | 1.000 |
| bge-m3-dense + Postgres english (RRF) | 9 | 1.000 | 0.833 | 0.378 | 0.944 | 1.000 | 0.833 | 0.189 | 0.944 |
| bge-m3-dense + Postgres simple (RRF) | 9 | 1.000 | 0.833 | 0.378 | 0.944 | 1.000 | 0.833 | 0.189 | 0.944 |
| bge-m3-dense+sparse embedder alone | 9 | 1.000 | 0.944 | 0.378 | 0.944 | 1.000 | 0.944 | 0.200 | 1.000 |
| bge-m3-dense+sparse + BM25 (RRF) | 9 | 1.000 | 0.944 | 0.356 | 0.889 | 1.000 | 0.944 | 0.200 | 1.000 |
| bge-m3-dense+sparse + Postgres english (RRF) | 9 | 1.000 | 0.944 | 0.378 | 0.944 | 1.000 | 0.944 | 0.200 | 1.000 |
| bge-m3-dense+sparse + Postgres simple (RRF) | 9 | 1.000 | 0.944 | 0.378 | 0.944 | 1.000 | 0.944 | 0.200 | 1.000 |
| blink-multilingual-64M embedder alone | 9 | 1.000 | 0.889 | 0.311 | 0.778 | 1.000 | 0.889 | 0.189 | 0.944 |
| blink-multilingual-64M + BM25 (RRF) | 9 | 1.000 | 0.944 | 0.311 | 0.778 | 1.000 | 0.944 | 0.200 | 1.000 |
| blink-multilingual-64M + Postgres english (RRF) | 9 | 1.000 | 0.889 | 0.311 | 0.778 | 1.000 | 0.889 | 0.189 | 0.944 |
| blink-multilingual-64M + Postgres simple (RRF) | 9 | 1.000 | 0.889 | 0.311 | 0.778 | 1.000 | 0.889 | 0.189 | 0.944 |
| multilingual-e5-small embedder alone | 9 | 1.000 | 0.509 | 0.311 | 0.778 | 1.000 | 0.509 | 0.200 | 1.000 |
| multilingual-e5-small + BM25 (RRF) | 9 | 1.000 | 0.944 | 0.333 | 0.833 | 1.000 | 0.944 | 0.200 | 1.000 |
| multilingual-e5-small + Postgres english (RRF) | 9 | 1.000 | 0.509 | 0.311 | 0.778 | 1.000 | 0.509 | 0.200 | 1.000 |
| multilingual-e5-small + Postgres simple (RRF) | 9 | 1.000 | 0.509 | 0.311 | 0.778 | 1.000 | 0.509 | 0.200 | 1.000 |
| voyage-4-nano embedder alone | 9 | 1.000 | 0.870 | 0.400 | 1.000 | 1.000 | 0.870 | 0.200 | 1.000 |
| voyage-4-nano + BM25 (RRF) | 9 | 1.000 | 0.944 | 0.400 | 1.000 | 1.000 | 0.944 | 0.200 | 1.000 |
| voyage-4-nano + Postgres english (RRF) | 9 | 1.000 | 0.870 | 0.400 | 1.000 | 1.000 | 0.870 | 0.200 | 1.000 |
| voyage-4-nano + Postgres simple (RRF) | 9 | 1.000 | 0.870 | 0.400 | 1.000 | 1.000 | 0.870 | 0.200 | 1.000 |
| qwen3-embedding-0.6b embedder alone | 9 | 1.000 | 0.861 | 0.378 | 0.944 | 1.000 | 0.861 | 0.189 | 0.944 |
| qwen3-embedding-0.6b + BM25 (RRF) | 9 | 1.000 | 0.944 | 0.333 | 0.833 | 1.000 | 0.944 | 0.200 | 1.000 |
| qwen3-embedding-0.6b + Postgres english (RRF) | 9 | 1.000 | 0.861 | 0.378 | 0.944 | 1.000 | 0.861 | 0.189 | 0.944 |
| qwen3-embedding-0.6b + Postgres simple (RRF) | 9 | 1.000 | 0.861 | 0.378 | 0.944 | 1.000 | 0.861 | 0.189 | 0.944 |
| openai-text-embedding-3-large embedder alone | 9 | 1.000 | 1.000 | 0.333 | 0.833 | 1.000 | 1.000 | 0.189 | 0.944 |
| openai-text-embedding-3-large + BM25 (RRF) | 9 | 1.000 | 1.000 | 0.289 | 0.722 | 1.000 | 1.000 | 0.200 | 1.000 |
| openai-text-embedding-3-large + Postgres english (RRF) | 9 | 1.000 | 1.000 | 0.333 | 0.833 | 1.000 | 1.000 | 0.189 | 0.944 |
| openai-text-embedding-3-large + Postgres simple (RRF) | 9 | 1.000 | 1.000 | 0.333 | 0.833 | 1.000 | 1.000 | 0.189 | 0.944 |
| keyword: BM25 | 9 | 1.000 | 0.861 | 0.267 | 0.667 | 1.000 | 0.861 | 0.200 | 1.000 |
| keyword: Postgres english (repo's) | 9 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 |
| keyword: Postgres simple | 9 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 |

## Keyword methods against the repo's `english` config (k=10)

| Language | n | english MRR | simple MRR | BM25 MRR | simple vs english | BM25 vs english |
|---|---|---|---|---|---|---|
| en | 32 | 0.219 | 0.062 | 0.820 | worse | improves |
| fil | 32 | 0.000 | 0.000 | 0.461 | tie | improves |
| ceb | 32 | 0.000 | 0.000 | 0.445 | tie | improves |
| ilo | 32 | 0.000 | 0.000 | 0.379 | tie | improves |

## Ranking by MRR@10 (embedder alone), with ties

Candidates whose paired difference from the top one is within noise are shown as tied. A language stays provisional while any of its questions is unreviewed.

- **all** (n=128) provisional: bge-m3-dense+sparse 0.910, bge-m3-dense 0.904, voyage-4-nano 0.872, openai-text-embedding-3-large 0.802, qwen3-embedding-0.6b 0.780, embeddinggemma-2 0.769, blink-multilingual-64M 0.724, multilingual-e5-small 0.695. Not distinguishable from the top (bge-m3-dense+sparse): bge-m3-dense, voyage-4-nano.
- **en** (n=32) provisional: bge-m3-dense+sparse 1.000, bge-m3-dense 0.984, openai-text-embedding-3-large 0.984, qwen3-embedding-0.6b 0.964, embeddinggemma-2 0.961, multilingual-e5-small 0.956, voyage-4-nano 0.919, blink-multilingual-64M 0.917. Not distinguishable from the top (bge-m3-dense+sparse): bge-m3-dense, openai-text-embedding-3-large, qwen3-embedding-0.6b, embeddinggemma-2, multilingual-e5-small.
- **fil** (n=32) provisional: bge-m3-dense 0.977, bge-m3-dense+sparse 0.956, openai-text-embedding-3-large 0.851, voyage-4-nano 0.849, qwen3-embedding-0.6b 0.759, embeddinggemma-2 0.735, blink-multilingual-64M 0.708, multilingual-e5-small 0.698. Not distinguishable from the top (bge-m3-dense): bge-m3-dense+sparse.
- **ceb** (n=32) provisional: voyage-4-nano 0.907, bge-m3-dense 0.876, bge-m3-dense+sparse 0.876, openai-text-embedding-3-large 0.740, embeddinggemma-2 0.707, qwen3-embedding-0.6b 0.666, multilingual-e5-small 0.660, blink-multilingual-64M 0.613. Not distinguishable from the top (voyage-4-nano): bge-m3-dense, bge-m3-dense+sparse.
- **ilo** (n=32) provisional: voyage-4-nano 0.814, bge-m3-dense+sparse 0.808, bge-m3-dense 0.777, qwen3-embedding-0.6b 0.732, embeddinggemma-2 0.674, blink-multilingual-64M 0.660, openai-text-embedding-3-large 0.633, multilingual-e5-small 0.468. Not distinguishable from the top (voyage-4-nano): bge-m3-dense+sparse, bge-m3-dense, qwen3-embedding-0.6b.

Questions dropped because no candidate retrieved them: 0.
