# Multilingual retrieval comparison

## Status

Dataset version `0.1.0+chunks.2`, hash `dfb284da1d93`, chunk snapshot `0cb8eef92d12`.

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

## Run record

- Date: 2026-12-10; k = 5, 10; Python 3.13.14
- Dataset `0.1.0+chunks.2` hash `dfb284da1d93`, chunk snapshot `0cb8eef92d12`
- Libraries: numpy 2.5.5, torch 2.14.1+cu130, transformers 5.27.0, sentence-transformers 6.3.0, FlagEmbedding 1.4.2, model2vec 0.12.1, openai 3.66.0, psycopg 3.3.10, huggingface_hub 2.6.0, tokenizers 0.23.3
- Reproducibility tolerance: metrics from a repeat run agree within 0.005 (see `compare-runs`).

## Candidates, licences and data handling

| Candidate | Status | Vector size | Revision | Licence | Runs | Notes |
|---|---|---|---|---|---|---|
| embeddinggemma-2 (`google/embeddinggemma-2`) | evaluated | 768 | `f9972ac22e69` | Apache-2.0 (per model card; verify before adoption) | local | config: dtype='float32', query_prefix='task: search result | query: ', document_prefix='title: {title} | text: ' |
| bge-m3-dense (`BAAI/bge-m3`) | evaluated | 1024 | `5617a9f61b02` | MIT | local | config: mode='dense', max_length=512, fp16=False, prefix=None, weights_dense_sparse=None |
| bge-m3-dense+sparse (`BAAI/bge-m3`) | evaluated | 1024 | `5617a9f61b02` | MIT | local | config: mode='dense+sparse', max_length=512, fp16=False, prefix=None, weights_dense_sparse=[0.4, 0.2] |
| blink-multilingual-64M (`minishlab/blink-multilingual-64M`) | evaluated | 256 | `6107aafa513a` | MIT | local | config: prefix=None |
| openai-text-embedding-3-large (`text-embedding-3-large`) | evaluated | 1536 | `api (no revi` | Proprietary API (OpenAI terms) | hosted | sends text to a hosted service; only synthetic or approved text was sent; config: prefix=None, hosted=True |

## Overall

### all questions: 128 questions (provisional)

| Method | n | Hit@5 | MRR@5 | P@5 | R@5 | Hit@10 | MRR@10 | P@10 | R@10 |
|---|---|---|---|---|---|---|---|---|---|
| embeddinggemma-2 embedder alone | 128 | 0.750 | 0.647 | 0.169 | 0.707 | 0.789 | 0.652 | 0.090 | 0.750 |
| embeddinggemma-2 + BM25 (RRF) | 128 | 0.641 | 0.548 | 0.145 | 0.586 | 0.703 | 0.556 | 0.080 | 0.645 |
| bge-m3-dense embedder alone | 128 | 0.922 | 0.858 | 0.220 | 0.914 | 0.938 | 0.860 | 0.113 | 0.930 |
| bge-m3-dense + BM25 (RRF) | 128 | 0.703 | 0.608 | 0.163 | 0.652 | 0.781 | 0.618 | 0.093 | 0.750 |
| bge-m3-dense+sparse embedder alone | 128 | 0.938 | 0.853 | 0.222 | 0.918 | 0.953 | 0.855 | 0.113 | 0.938 |
| bge-m3-dense+sparse + BM25 (RRF) | 128 | 0.680 | 0.611 | 0.155 | 0.621 | 0.797 | 0.626 | 0.095 | 0.770 |
| blink-multilingual-64M embedder alone | 128 | 0.727 | 0.608 | 0.161 | 0.684 | 0.797 | 0.617 | 0.091 | 0.762 |
| blink-multilingual-64M + BM25 (RRF) | 128 | 0.648 | 0.540 | 0.147 | 0.598 | 0.695 | 0.545 | 0.080 | 0.648 |
| openai-text-embedding-3-large embedder alone | 128 | 0.805 | 0.719 | 0.186 | 0.762 | 0.859 | 0.726 | 0.098 | 0.816 |
| openai-text-embedding-3-large + BM25 (RRF) | 128 | 0.656 | 0.589 | 0.147 | 0.590 | 0.734 | 0.598 | 0.084 | 0.684 |
| keyword: BM25 | 128 | 0.609 | 0.473 | 0.134 | 0.539 | 0.633 | 0.476 | 0.072 | 0.570 |

## Per language

### en: 32 questions (provisional)

| Method | n | Hit@5 | MRR@5 | P@5 | R@5 | Hit@10 | MRR@10 | P@10 | R@10 |
|---|---|---|---|---|---|---|---|---|---|
| embeddinggemma-2 embedder alone | 32 | 1.000 | 0.961 | 0.200 | 1.000 | 1.000 | 0.961 | 0.100 | 1.000 |
| embeddinggemma-2 + BM25 (RRF) | 32 | 0.938 | 0.812 | 0.188 | 0.938 | 1.000 | 0.822 | 0.100 | 1.000 |
| bge-m3-dense embedder alone | 32 | 1.000 | 0.964 | 0.200 | 1.000 | 1.000 | 0.964 | 0.100 | 1.000 |
| bge-m3-dense + BM25 (RRF) | 32 | 1.000 | 0.856 | 0.200 | 1.000 | 1.000 | 0.856 | 0.100 | 1.000 |
| bge-m3-dense+sparse embedder alone | 32 | 1.000 | 0.977 | 0.200 | 1.000 | 1.000 | 0.977 | 0.100 | 1.000 |
| bge-m3-dense+sparse + BM25 (RRF) | 32 | 0.969 | 0.847 | 0.194 | 0.969 | 1.000 | 0.852 | 0.100 | 1.000 |
| blink-multilingual-64M embedder alone | 32 | 0.969 | 0.893 | 0.194 | 0.969 | 1.000 | 0.896 | 0.100 | 1.000 |
| blink-multilingual-64M + BM25 (RRF) | 32 | 0.938 | 0.807 | 0.188 | 0.938 | 0.969 | 0.812 | 0.097 | 0.969 |
| openai-text-embedding-3-large embedder alone | 32 | 1.000 | 0.969 | 0.200 | 1.000 | 1.000 | 0.969 | 0.100 | 1.000 |
| openai-text-embedding-3-large + BM25 (RRF) | 32 | 0.969 | 0.859 | 0.194 | 0.969 | 1.000 | 0.864 | 0.100 | 1.000 |
| keyword: BM25 | 32 | 0.844 | 0.695 | 0.169 | 0.844 | 0.875 | 0.699 | 0.088 | 0.875 |

### fil: 32 questions (provisional)

| Method | n | Hit@5 | MRR@5 | P@5 | R@5 | Hit@10 | MRR@10 | P@10 | R@10 |
|---|---|---|---|---|---|---|---|---|---|
| embeddinggemma-2 embedder alone | 32 | 0.719 | 0.657 | 0.175 | 0.688 | 0.750 | 0.660 | 0.091 | 0.703 |
| embeddinggemma-2 + BM25 (RRF) | 32 | 0.562 | 0.483 | 0.138 | 0.484 | 0.594 | 0.487 | 0.072 | 0.516 |
| bge-m3-dense embedder alone | 32 | 0.969 | 0.945 | 0.244 | 0.953 | 0.969 | 0.945 | 0.122 | 0.953 |
| bge-m3-dense + BM25 (RRF) | 32 | 0.562 | 0.531 | 0.138 | 0.484 | 0.719 | 0.551 | 0.091 | 0.672 |
| bge-m3-dense+sparse embedder alone | 32 | 0.938 | 0.901 | 0.238 | 0.922 | 0.969 | 0.906 | 0.122 | 0.953 |
| bge-m3-dense+sparse + BM25 (RRF) | 32 | 0.562 | 0.547 | 0.138 | 0.484 | 0.719 | 0.566 | 0.094 | 0.688 |
| blink-multilingual-64M embedder alone | 32 | 0.719 | 0.603 | 0.163 | 0.656 | 0.844 | 0.621 | 0.103 | 0.797 |
| blink-multilingual-64M + BM25 (RRF) | 32 | 0.594 | 0.462 | 0.144 | 0.516 | 0.594 | 0.462 | 0.078 | 0.547 |
| openai-text-embedding-3-large embedder alone | 32 | 0.875 | 0.766 | 0.213 | 0.828 | 0.906 | 0.770 | 0.109 | 0.859 |
| openai-text-embedding-3-large + BM25 (RRF) | 32 | 0.562 | 0.523 | 0.131 | 0.469 | 0.656 | 0.535 | 0.081 | 0.594 |
| keyword: BM25 | 32 | 0.562 | 0.398 | 0.131 | 0.469 | 0.562 | 0.398 | 0.069 | 0.484 |

### ceb: 32 questions (provisional)

| Method | n | Hit@5 | MRR@5 | P@5 | R@5 | Hit@10 | MRR@10 | P@10 | R@10 |
|---|---|---|---|---|---|---|---|---|---|
| embeddinggemma-2 embedder alone | 32 | 0.625 | 0.518 | 0.150 | 0.562 | 0.719 | 0.531 | 0.084 | 0.656 |
| embeddinggemma-2 + BM25 (RRF) | 32 | 0.531 | 0.484 | 0.131 | 0.469 | 0.625 | 0.497 | 0.075 | 0.547 |
| bge-m3-dense embedder alone | 32 | 0.938 | 0.819 | 0.238 | 0.938 | 0.938 | 0.819 | 0.119 | 0.938 |
| bge-m3-dense + BM25 (RRF) | 32 | 0.625 | 0.523 | 0.163 | 0.578 | 0.719 | 0.534 | 0.094 | 0.688 |
| bge-m3-dense+sparse embedder alone | 32 | 0.969 | 0.815 | 0.238 | 0.938 | 0.969 | 0.815 | 0.122 | 0.953 |
| bge-m3-dense+sparse + BM25 (RRF) | 32 | 0.594 | 0.569 | 0.150 | 0.531 | 0.719 | 0.585 | 0.094 | 0.688 |
| blink-multilingual-64M embedder alone | 32 | 0.625 | 0.484 | 0.144 | 0.562 | 0.688 | 0.490 | 0.084 | 0.656 |
| blink-multilingual-64M + BM25 (RRF) | 32 | 0.531 | 0.461 | 0.131 | 0.484 | 0.562 | 0.465 | 0.069 | 0.500 |
| openai-text-embedding-3-large embedder alone | 32 | 0.750 | 0.630 | 0.188 | 0.703 | 0.844 | 0.642 | 0.103 | 0.797 |
| openai-text-embedding-3-large + BM25 (RRF) | 32 | 0.531 | 0.516 | 0.131 | 0.453 | 0.656 | 0.531 | 0.081 | 0.594 |
| keyword: BM25 | 32 | 0.562 | 0.477 | 0.131 | 0.469 | 0.562 | 0.477 | 0.069 | 0.484 |

### ilo: 32 questions (provisional)

| Method | n | Hit@5 | MRR@5 | P@5 | R@5 | Hit@10 | MRR@10 | P@10 | R@10 |
|---|---|---|---|---|---|---|---|---|---|
| embeddinggemma-2 embedder alone | 32 | 0.656 | 0.454 | 0.150 | 0.578 | 0.688 | 0.457 | 0.084 | 0.641 |
| embeddinggemma-2 + BM25 (RRF) | 32 | 0.531 | 0.411 | 0.125 | 0.453 | 0.594 | 0.418 | 0.072 | 0.516 |
| bge-m3-dense embedder alone | 32 | 0.781 | 0.706 | 0.200 | 0.766 | 0.844 | 0.714 | 0.109 | 0.828 |
| bge-m3-dense + BM25 (RRF) | 32 | 0.625 | 0.522 | 0.150 | 0.547 | 0.688 | 0.531 | 0.088 | 0.641 |
| bge-m3-dense+sparse embedder alone | 32 | 0.844 | 0.720 | 0.213 | 0.812 | 0.875 | 0.723 | 0.109 | 0.844 |
| bge-m3-dense+sparse + BM25 (RRF) | 32 | 0.594 | 0.482 | 0.138 | 0.500 | 0.750 | 0.503 | 0.094 | 0.703 |
| blink-multilingual-64M embedder alone | 32 | 0.594 | 0.454 | 0.144 | 0.547 | 0.656 | 0.462 | 0.078 | 0.594 |
| blink-multilingual-64M + BM25 (RRF) | 32 | 0.531 | 0.428 | 0.125 | 0.453 | 0.656 | 0.442 | 0.078 | 0.578 |
| openai-text-embedding-3-large embedder alone | 32 | 0.594 | 0.510 | 0.144 | 0.516 | 0.688 | 0.522 | 0.081 | 0.609 |
| openai-text-embedding-3-large + BM25 (RRF) | 32 | 0.562 | 0.456 | 0.131 | 0.469 | 0.625 | 0.464 | 0.075 | 0.547 |
| keyword: BM25 | 32 | 0.469 | 0.322 | 0.106 | 0.375 | 0.531 | 0.331 | 0.062 | 0.438 |

## Per use case

### tracking: 32 questions (provisional)

| Method | n | Hit@5 | MRR@5 | P@5 | R@5 | Hit@10 | MRR@10 | P@10 | R@10 |
|---|---|---|---|---|---|---|---|---|---|
| embeddinggemma-2 embedder alone | 32 | 0.875 | 0.763 | 0.188 | 0.781 | 0.938 | 0.770 | 0.103 | 0.844 |
| embeddinggemma-2 + BM25 (RRF) | 32 | 0.719 | 0.620 | 0.156 | 0.609 | 0.844 | 0.634 | 0.091 | 0.734 |
| bge-m3-dense embedder alone | 32 | 0.938 | 0.885 | 0.231 | 0.906 | 0.969 | 0.889 | 0.122 | 0.953 |
| bge-m3-dense + BM25 (RRF) | 32 | 0.781 | 0.622 | 0.175 | 0.688 | 0.875 | 0.633 | 0.103 | 0.812 |
| bge-m3-dense+sparse embedder alone | 32 | 0.969 | 0.883 | 0.231 | 0.922 | 1.000 | 0.886 | 0.122 | 0.969 |
| bge-m3-dense+sparse + BM25 (RRF) | 32 | 0.719 | 0.628 | 0.156 | 0.609 | 0.938 | 0.656 | 0.106 | 0.859 |
| blink-multilingual-64M embedder alone | 32 | 0.719 | 0.642 | 0.163 | 0.641 | 0.781 | 0.648 | 0.091 | 0.719 |
| blink-multilingual-64M + BM25 (RRF) | 32 | 0.688 | 0.568 | 0.150 | 0.594 | 0.719 | 0.571 | 0.081 | 0.641 |
| openai-text-embedding-3-large embedder alone | 32 | 0.656 | 0.625 | 0.144 | 0.547 | 0.719 | 0.633 | 0.078 | 0.609 |
| openai-text-embedding-3-large + BM25 (RRF) | 32 | 0.688 | 0.573 | 0.138 | 0.547 | 0.781 | 0.585 | 0.084 | 0.672 |
| keyword: BM25 | 32 | 0.625 | 0.467 | 0.125 | 0.484 | 0.656 | 0.471 | 0.072 | 0.547 |

### rates: 32 questions (provisional)

| Method | n | Hit@5 | MRR@5 | P@5 | R@5 | Hit@10 | MRR@10 | P@10 | R@10 |
|---|---|---|---|---|---|---|---|---|---|
| embeddinggemma-2 embedder alone | 32 | 0.781 | 0.660 | 0.175 | 0.734 | 0.812 | 0.666 | 0.091 | 0.766 |
| embeddinggemma-2 + BM25 (RRF) | 32 | 0.656 | 0.596 | 0.150 | 0.609 | 0.719 | 0.606 | 0.084 | 0.688 |
| bge-m3-dense embedder alone | 32 | 0.906 | 0.836 | 0.219 | 0.906 | 0.906 | 0.836 | 0.109 | 0.906 |
| bge-m3-dense + BM25 (RRF) | 32 | 0.719 | 0.653 | 0.175 | 0.703 | 0.719 | 0.653 | 0.091 | 0.719 |
| bge-m3-dense+sparse embedder alone | 32 | 0.875 | 0.780 | 0.213 | 0.875 | 0.906 | 0.785 | 0.109 | 0.906 |
| bge-m3-dense+sparse + BM25 (RRF) | 32 | 0.688 | 0.639 | 0.163 | 0.656 | 0.719 | 0.644 | 0.091 | 0.719 |
| blink-multilingual-64M embedder alone | 32 | 0.625 | 0.540 | 0.125 | 0.562 | 0.781 | 0.560 | 0.084 | 0.719 |
| blink-multilingual-64M + BM25 (RRF) | 32 | 0.656 | 0.519 | 0.150 | 0.609 | 0.688 | 0.524 | 0.078 | 0.641 |
| openai-text-embedding-3-large embedder alone | 32 | 0.844 | 0.768 | 0.206 | 0.844 | 0.875 | 0.773 | 0.106 | 0.875 |
| openai-text-embedding-3-large + BM25 (RRF) | 32 | 0.688 | 0.622 | 0.163 | 0.656 | 0.719 | 0.627 | 0.091 | 0.719 |
| keyword: BM25 | 32 | 0.625 | 0.451 | 0.144 | 0.578 | 0.625 | 0.451 | 0.072 | 0.578 |

### postal-id: 32 questions (provisional)

| Method | n | Hit@5 | MRR@5 | P@5 | R@5 | Hit@10 | MRR@10 | P@10 | R@10 |
|---|---|---|---|---|---|---|---|---|---|
| embeddinggemma-2 embedder alone | 32 | 0.625 | 0.479 | 0.150 | 0.594 | 0.688 | 0.487 | 0.084 | 0.672 |
| embeddinggemma-2 + BM25 (RRF) | 32 | 0.625 | 0.477 | 0.144 | 0.578 | 0.625 | 0.477 | 0.072 | 0.578 |
| bge-m3-dense embedder alone | 32 | 1.000 | 0.889 | 0.238 | 1.000 | 1.000 | 0.889 | 0.119 | 1.000 |
| bge-m3-dense + BM25 (RRF) | 32 | 0.688 | 0.621 | 0.156 | 0.641 | 0.906 | 0.650 | 0.103 | 0.875 |
| bge-m3-dense+sparse embedder alone | 32 | 1.000 | 0.919 | 0.238 | 1.000 | 1.000 | 0.919 | 0.119 | 1.000 |
| bge-m3-dense+sparse + BM25 (RRF) | 32 | 0.688 | 0.600 | 0.156 | 0.641 | 0.906 | 0.629 | 0.109 | 0.906 |
| blink-multilingual-64M embedder alone | 32 | 0.844 | 0.644 | 0.194 | 0.812 | 0.844 | 0.644 | 0.100 | 0.828 |
| blink-multilingual-64M + BM25 (RRF) | 32 | 0.688 | 0.556 | 0.156 | 0.641 | 0.750 | 0.564 | 0.088 | 0.719 |
| openai-text-embedding-3-large embedder alone | 32 | 0.844 | 0.745 | 0.200 | 0.828 | 0.969 | 0.760 | 0.113 | 0.953 |
| openai-text-embedding-3-large + BM25 (RRF) | 32 | 0.625 | 0.565 | 0.144 | 0.578 | 0.812 | 0.588 | 0.091 | 0.766 |
| keyword: BM25 | 32 | 0.594 | 0.461 | 0.131 | 0.531 | 0.625 | 0.464 | 0.072 | 0.578 |

### service-info: 32 questions (provisional)

| Method | n | Hit@5 | MRR@5 | P@5 | R@5 | Hit@10 | MRR@10 | P@10 | R@10 |
|---|---|---|---|---|---|---|---|---|---|
| embeddinggemma-2 embedder alone | 32 | 0.719 | 0.688 | 0.163 | 0.719 | 0.719 | 0.688 | 0.081 | 0.719 |
| embeddinggemma-2 + BM25 (RRF) | 32 | 0.562 | 0.498 | 0.131 | 0.547 | 0.625 | 0.507 | 0.072 | 0.578 |
| bge-m3-dense embedder alone | 32 | 0.844 | 0.823 | 0.194 | 0.844 | 0.875 | 0.827 | 0.100 | 0.859 |
| bge-m3-dense + BM25 (RRF) | 32 | 0.625 | 0.536 | 0.144 | 0.578 | 0.625 | 0.536 | 0.075 | 0.594 |
| bge-m3-dense+sparse embedder alone | 32 | 0.906 | 0.831 | 0.206 | 0.875 | 0.906 | 0.831 | 0.103 | 0.875 |
| bge-m3-dense+sparse + BM25 (RRF) | 32 | 0.625 | 0.578 | 0.144 | 0.578 | 0.625 | 0.578 | 0.075 | 0.594 |
| blink-multilingual-64M embedder alone | 32 | 0.719 | 0.608 | 0.163 | 0.719 | 0.781 | 0.617 | 0.091 | 0.781 |
| blink-multilingual-64M + BM25 (RRF) | 32 | 0.562 | 0.516 | 0.131 | 0.547 | 0.625 | 0.523 | 0.075 | 0.594 |
| openai-text-embedding-3-large embedder alone | 32 | 0.875 | 0.737 | 0.194 | 0.828 | 0.875 | 0.737 | 0.097 | 0.828 |
| openai-text-embedding-3-large + BM25 (RRF) | 32 | 0.625 | 0.594 | 0.144 | 0.578 | 0.625 | 0.594 | 0.072 | 0.578 |
| keyword: BM25 | 32 | 0.594 | 0.513 | 0.138 | 0.562 | 0.625 | 0.517 | 0.072 | 0.578 |

## Per question→chunk language pair

### ceb→ceb: 9 questions (provisional)

| Method | n | Hit@5 | MRR@5 | P@5 | R@5 | Hit@10 | MRR@10 | P@10 | R@10 |
|---|---|---|---|---|---|---|---|---|---|
| embeddinggemma-2 embedder alone | 9 | 0.889 | 0.670 | 0.267 | 0.667 | 0.889 | 0.670 | 0.133 | 0.667 |
| embeddinggemma-2 + BM25 (RRF) | 9 | 0.889 | 0.778 | 0.267 | 0.667 | 1.000 | 0.796 | 0.144 | 0.722 |
| bge-m3-dense embedder alone | 9 | 0.889 | 0.722 | 0.356 | 0.889 | 0.889 | 0.722 | 0.178 | 0.889 |
| bge-m3-dense + BM25 (RRF) | 9 | 1.000 | 0.815 | 0.333 | 0.833 | 1.000 | 0.815 | 0.178 | 0.889 |
| bge-m3-dense+sparse embedder alone | 9 | 1.000 | 0.889 | 0.356 | 0.889 | 1.000 | 0.889 | 0.189 | 0.944 |
| bge-m3-dense+sparse + BM25 (RRF) | 9 | 1.000 | 1.000 | 0.311 | 0.778 | 1.000 | 1.000 | 0.178 | 0.889 |
| blink-multilingual-64M embedder alone | 9 | 0.778 | 0.648 | 0.222 | 0.556 | 0.778 | 0.648 | 0.133 | 0.667 |
| blink-multilingual-64M + BM25 (RRF) | 9 | 0.778 | 0.667 | 0.244 | 0.611 | 0.889 | 0.683 | 0.133 | 0.667 |
| openai-text-embedding-3-large embedder alone | 9 | 1.000 | 0.704 | 0.333 | 0.833 | 1.000 | 0.704 | 0.167 | 0.833 |
| openai-text-embedding-3-large + BM25 (RRF) | 9 | 1.000 | 0.944 | 0.289 | 0.722 | 1.000 | 0.944 | 0.156 | 0.778 |
| keyword: BM25 | 9 | 1.000 | 0.917 | 0.267 | 0.667 | 1.000 | 0.917 | 0.144 | 0.722 |

### ceb→en: 32 questions (provisional)

| Method | n | Hit@5 | MRR@5 | P@5 | R@5 | Hit@10 | MRR@10 | P@10 | R@10 |
|---|---|---|---|---|---|---|---|---|---|
| embeddinggemma-2 embedder alone | 32 | 0.625 | 0.518 | 0.150 | 0.562 | 0.719 | 0.531 | 0.084 | 0.656 |
| embeddinggemma-2 + BM25 (RRF) | 32 | 0.531 | 0.484 | 0.131 | 0.469 | 0.625 | 0.497 | 0.075 | 0.547 |
| bge-m3-dense embedder alone | 32 | 0.938 | 0.819 | 0.238 | 0.938 | 0.938 | 0.819 | 0.119 | 0.938 |
| bge-m3-dense + BM25 (RRF) | 32 | 0.625 | 0.523 | 0.163 | 0.578 | 0.719 | 0.534 | 0.094 | 0.688 |
| bge-m3-dense+sparse embedder alone | 32 | 0.969 | 0.815 | 0.238 | 0.938 | 0.969 | 0.815 | 0.122 | 0.953 |
| bge-m3-dense+sparse + BM25 (RRF) | 32 | 0.594 | 0.569 | 0.150 | 0.531 | 0.719 | 0.585 | 0.094 | 0.688 |
| blink-multilingual-64M embedder alone | 32 | 0.625 | 0.484 | 0.144 | 0.562 | 0.688 | 0.490 | 0.084 | 0.656 |
| blink-multilingual-64M + BM25 (RRF) | 32 | 0.531 | 0.461 | 0.131 | 0.484 | 0.562 | 0.465 | 0.069 | 0.500 |
| openai-text-embedding-3-large embedder alone | 32 | 0.750 | 0.630 | 0.188 | 0.703 | 0.844 | 0.642 | 0.103 | 0.797 |
| openai-text-embedding-3-large + BM25 (RRF) | 32 | 0.531 | 0.516 | 0.131 | 0.453 | 0.656 | 0.531 | 0.081 | 0.594 |
| keyword: BM25 | 32 | 0.562 | 0.477 | 0.131 | 0.469 | 0.562 | 0.477 | 0.069 | 0.484 |

### en→en: 32 questions (provisional)

| Method | n | Hit@5 | MRR@5 | P@5 | R@5 | Hit@10 | MRR@10 | P@10 | R@10 |
|---|---|---|---|---|---|---|---|---|---|
| embeddinggemma-2 embedder alone | 32 | 1.000 | 0.961 | 0.200 | 1.000 | 1.000 | 0.961 | 0.100 | 1.000 |
| embeddinggemma-2 + BM25 (RRF) | 32 | 0.938 | 0.812 | 0.188 | 0.938 | 1.000 | 0.822 | 0.100 | 1.000 |
| bge-m3-dense embedder alone | 32 | 1.000 | 0.964 | 0.200 | 1.000 | 1.000 | 0.964 | 0.100 | 1.000 |
| bge-m3-dense + BM25 (RRF) | 32 | 1.000 | 0.856 | 0.200 | 1.000 | 1.000 | 0.856 | 0.100 | 1.000 |
| bge-m3-dense+sparse embedder alone | 32 | 1.000 | 0.977 | 0.200 | 1.000 | 1.000 | 0.977 | 0.100 | 1.000 |
| bge-m3-dense+sparse + BM25 (RRF) | 32 | 0.969 | 0.847 | 0.194 | 0.969 | 1.000 | 0.852 | 0.100 | 1.000 |
| blink-multilingual-64M embedder alone | 32 | 0.969 | 0.893 | 0.194 | 0.969 | 1.000 | 0.896 | 0.100 | 1.000 |
| blink-multilingual-64M + BM25 (RRF) | 32 | 0.938 | 0.807 | 0.188 | 0.938 | 0.969 | 0.812 | 0.097 | 0.969 |
| openai-text-embedding-3-large embedder alone | 32 | 1.000 | 0.969 | 0.200 | 1.000 | 1.000 | 0.969 | 0.100 | 1.000 |
| openai-text-embedding-3-large + BM25 (RRF) | 32 | 0.969 | 0.859 | 0.194 | 0.969 | 1.000 | 0.864 | 0.100 | 1.000 |
| keyword: BM25 | 32 | 0.844 | 0.695 | 0.169 | 0.844 | 0.875 | 0.699 | 0.088 | 0.875 |

### fil→en: 32 questions (provisional)

| Method | n | Hit@5 | MRR@5 | P@5 | R@5 | Hit@10 | MRR@10 | P@10 | R@10 |
|---|---|---|---|---|---|---|---|---|---|
| embeddinggemma-2 embedder alone | 32 | 0.719 | 0.657 | 0.175 | 0.688 | 0.750 | 0.660 | 0.091 | 0.703 |
| embeddinggemma-2 + BM25 (RRF) | 32 | 0.562 | 0.483 | 0.138 | 0.484 | 0.594 | 0.487 | 0.072 | 0.516 |
| bge-m3-dense embedder alone | 32 | 0.969 | 0.945 | 0.244 | 0.953 | 0.969 | 0.945 | 0.122 | 0.953 |
| bge-m3-dense + BM25 (RRF) | 32 | 0.562 | 0.531 | 0.138 | 0.484 | 0.719 | 0.551 | 0.091 | 0.672 |
| bge-m3-dense+sparse embedder alone | 32 | 0.938 | 0.901 | 0.238 | 0.922 | 0.969 | 0.906 | 0.122 | 0.953 |
| bge-m3-dense+sparse + BM25 (RRF) | 32 | 0.562 | 0.547 | 0.138 | 0.484 | 0.719 | 0.566 | 0.094 | 0.688 |
| blink-multilingual-64M embedder alone | 32 | 0.719 | 0.603 | 0.163 | 0.656 | 0.844 | 0.621 | 0.103 | 0.797 |
| blink-multilingual-64M + BM25 (RRF) | 32 | 0.594 | 0.462 | 0.144 | 0.516 | 0.594 | 0.462 | 0.078 | 0.547 |
| openai-text-embedding-3-large embedder alone | 32 | 0.875 | 0.766 | 0.213 | 0.828 | 0.906 | 0.770 | 0.109 | 0.859 |
| openai-text-embedding-3-large + BM25 (RRF) | 32 | 0.562 | 0.523 | 0.131 | 0.469 | 0.656 | 0.535 | 0.081 | 0.594 |
| keyword: BM25 | 32 | 0.562 | 0.398 | 0.131 | 0.469 | 0.562 | 0.398 | 0.069 | 0.484 |

### fil→fil: 9 questions (provisional)

| Method | n | Hit@5 | MRR@5 | P@5 | R@5 | Hit@10 | MRR@10 | P@10 | R@10 |
|---|---|---|---|---|---|---|---|---|---|
| embeddinggemma-2 embedder alone | 9 | 0.778 | 0.689 | 0.267 | 0.667 | 0.889 | 0.700 | 0.144 | 0.722 |
| embeddinggemma-2 + BM25 (RRF) | 9 | 1.000 | 0.772 | 0.289 | 0.722 | 1.000 | 0.772 | 0.144 | 0.722 |
| bge-m3-dense embedder alone | 9 | 1.000 | 1.000 | 0.378 | 0.944 | 1.000 | 1.000 | 0.189 | 0.944 |
| bge-m3-dense + BM25 (RRF) | 9 | 1.000 | 0.889 | 0.289 | 0.722 | 1.000 | 0.889 | 0.167 | 0.833 |
| bge-m3-dense+sparse embedder alone | 9 | 1.000 | 1.000 | 0.378 | 0.944 | 1.000 | 1.000 | 0.189 | 0.944 |
| bge-m3-dense+sparse + BM25 (RRF) | 9 | 1.000 | 0.944 | 0.289 | 0.722 | 1.000 | 0.944 | 0.178 | 0.889 |
| blink-multilingual-64M embedder alone | 9 | 0.778 | 0.667 | 0.222 | 0.556 | 1.000 | 0.704 | 0.167 | 0.833 |
| blink-multilingual-64M + BM25 (RRF) | 9 | 1.000 | 0.759 | 0.289 | 0.722 | 1.000 | 0.759 | 0.167 | 0.833 |
| openai-text-embedding-3-large embedder alone | 9 | 1.000 | 0.889 | 0.333 | 0.833 | 1.000 | 0.889 | 0.167 | 0.833 |
| openai-text-embedding-3-large + BM25 (RRF) | 9 | 1.000 | 0.944 | 0.267 | 0.667 | 1.000 | 0.944 | 0.156 | 0.778 |
| keyword: BM25 | 9 | 1.000 | 0.707 | 0.267 | 0.667 | 1.000 | 0.707 | 0.144 | 0.722 |

### ilo→en: 32 questions (provisional)

| Method | n | Hit@5 | MRR@5 | P@5 | R@5 | Hit@10 | MRR@10 | P@10 | R@10 |
|---|---|---|---|---|---|---|---|---|---|
| embeddinggemma-2 embedder alone | 32 | 0.656 | 0.454 | 0.150 | 0.578 | 0.688 | 0.457 | 0.084 | 0.641 |
| embeddinggemma-2 + BM25 (RRF) | 32 | 0.531 | 0.411 | 0.125 | 0.453 | 0.594 | 0.418 | 0.072 | 0.516 |
| bge-m3-dense embedder alone | 32 | 0.781 | 0.706 | 0.200 | 0.766 | 0.844 | 0.714 | 0.109 | 0.828 |
| bge-m3-dense + BM25 (RRF) | 32 | 0.625 | 0.522 | 0.150 | 0.547 | 0.688 | 0.531 | 0.088 | 0.641 |
| bge-m3-dense+sparse embedder alone | 32 | 0.844 | 0.720 | 0.213 | 0.812 | 0.875 | 0.723 | 0.109 | 0.844 |
| bge-m3-dense+sparse + BM25 (RRF) | 32 | 0.594 | 0.482 | 0.138 | 0.500 | 0.750 | 0.503 | 0.094 | 0.703 |
| blink-multilingual-64M embedder alone | 32 | 0.594 | 0.454 | 0.144 | 0.547 | 0.656 | 0.462 | 0.078 | 0.594 |
| blink-multilingual-64M + BM25 (RRF) | 32 | 0.531 | 0.428 | 0.125 | 0.453 | 0.656 | 0.442 | 0.078 | 0.578 |
| openai-text-embedding-3-large embedder alone | 32 | 0.594 | 0.510 | 0.144 | 0.516 | 0.688 | 0.522 | 0.081 | 0.609 |
| openai-text-embedding-3-large + BM25 (RRF) | 32 | 0.562 | 0.456 | 0.131 | 0.469 | 0.625 | 0.464 | 0.075 | 0.547 |
| keyword: BM25 | 32 | 0.469 | 0.322 | 0.106 | 0.375 | 0.531 | 0.331 | 0.062 | 0.438 |

### ilo→ilo: 9 questions (provisional)

| Method | n | Hit@5 | MRR@5 | P@5 | R@5 | Hit@10 | MRR@10 | P@10 | R@10 |
|---|---|---|---|---|---|---|---|---|---|
| embeddinggemma-2 embedder alone | 9 | 0.889 | 0.685 | 0.244 | 0.611 | 0.889 | 0.685 | 0.144 | 0.722 |
| embeddinggemma-2 + BM25 (RRF) | 9 | 0.889 | 0.778 | 0.244 | 0.611 | 1.000 | 0.790 | 0.144 | 0.722 |
| bge-m3-dense embedder alone | 9 | 0.889 | 0.759 | 0.333 | 0.833 | 1.000 | 0.775 | 0.189 | 0.944 |
| bge-m3-dense + BM25 (RRF) | 9 | 1.000 | 0.870 | 0.289 | 0.722 | 1.000 | 0.870 | 0.167 | 0.833 |
| bge-m3-dense+sparse embedder alone | 9 | 1.000 | 0.926 | 0.356 | 0.889 | 1.000 | 0.926 | 0.178 | 0.889 |
| bge-m3-dense+sparse + BM25 (RRF) | 9 | 1.000 | 0.815 | 0.267 | 0.667 | 1.000 | 0.815 | 0.167 | 0.833 |
| blink-multilingual-64M embedder alone | 9 | 0.778 | 0.633 | 0.244 | 0.611 | 0.889 | 0.647 | 0.133 | 0.667 |
| blink-multilingual-64M + BM25 (RRF) | 9 | 0.889 | 0.741 | 0.244 | 0.611 | 1.000 | 0.752 | 0.144 | 0.722 |
| openai-text-embedding-3-large embedder alone | 9 | 1.000 | 1.000 | 0.289 | 0.722 | 1.000 | 1.000 | 0.144 | 0.722 |
| openai-text-embedding-3-large + BM25 (RRF) | 9 | 1.000 | 1.000 | 0.267 | 0.667 | 1.000 | 1.000 | 0.144 | 0.722 |
| keyword: BM25 | 9 | 0.889 | 0.731 | 0.222 | 0.556 | 1.000 | 0.747 | 0.133 | 0.667 |

## Ranking by MRR@10 (embedder alone), with ties

Candidates whose paired difference from the top one is within noise are shown as tied. A language stays provisional while any of its questions is unreviewed.

- **all** (n=128) provisional: bge-m3-dense 0.860, bge-m3-dense+sparse 0.855, openai-text-embedding-3-large 0.726, embeddinggemma-2 0.652, blink-multilingual-64M 0.617. Not distinguishable from the top (bge-m3-dense): bge-m3-dense+sparse.
- **en** (n=32) provisional: bge-m3-dense+sparse 0.977, openai-text-embedding-3-large 0.969, bge-m3-dense 0.964, embeddinggemma-2 0.961, blink-multilingual-64M 0.896. Not distinguishable from the top (bge-m3-dense+sparse): openai-text-embedding-3-large, bge-m3-dense, embeddinggemma-2, blink-multilingual-64M.
- **fil** (n=32) provisional: bge-m3-dense 0.945, bge-m3-dense+sparse 0.906, openai-text-embedding-3-large 0.770, embeddinggemma-2 0.660, blink-multilingual-64M 0.621. Not distinguishable from the top (bge-m3-dense): bge-m3-dense+sparse.
- **ceb** (n=32) provisional: bge-m3-dense 0.819, bge-m3-dense+sparse 0.815, openai-text-embedding-3-large 0.642, embeddinggemma-2 0.531, blink-multilingual-64M 0.490. Not distinguishable from the top (bge-m3-dense): bge-m3-dense+sparse.
- **ilo** (n=32) provisional: bge-m3-dense+sparse 0.723, bge-m3-dense 0.714, openai-text-embedding-3-large 0.522, blink-multilingual-64M 0.462, embeddinggemma-2 0.457. Not distinguishable from the top (bge-m3-dense+sparse): bge-m3-dense.

Questions dropped because no candidate retrieved them: 0.
