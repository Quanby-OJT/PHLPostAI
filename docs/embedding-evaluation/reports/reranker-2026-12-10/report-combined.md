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
| bge-m3-dense (`BAAI/bge-m3`) | evaluated | 1024 | `5617a9f61b02` | MIT | local | config: mode='dense', max_length=512, fp16=False, prefix=None, weights_dense_sparse=None |
| bge-m3-dense+sparse (`BAAI/bge-m3`) | evaluated | 1024 | `5617a9f61b02` | MIT | local | config: mode='dense+sparse', max_length=512, fp16=False, prefix=None, weights_dense_sparse=[0.4, 0.2] |
| blink-multilingual-64M (`minishlab/blink-multilingual-64M`) | evaluated | 256 | `6107aafa513a` | MIT | local | config: prefix=None |

## Overall

### all questions: 128 questions (provisional)

| Method | n | Hit@5 | MRR@5 | P@5 | R@5 | Hit@10 | MRR@10 | P@10 | R@10 |
|---|---|---|---|---|---|---|---|---|---|
| bge-m3-dense embedder alone | 128 | 0.922 | 0.858 | 0.220 | 0.914 | 0.938 | 0.860 | 0.113 | 0.930 |
| bge-m3-dense + BM25 (RRF) | 128 | 0.703 | 0.608 | 0.163 | 0.652 | 0.781 | 0.618 | 0.093 | 0.750 |
| bge-m3-dense+sparse embedder alone | 128 | 0.938 | 0.853 | 0.222 | 0.918 | 0.953 | 0.855 | 0.113 | 0.938 |
| bge-m3-dense+sparse + BM25 (RRF) | 128 | 0.680 | 0.611 | 0.155 | 0.621 | 0.797 | 0.626 | 0.095 | 0.770 |
| blink-multilingual-64M embedder alone | 128 | 0.727 | 0.608 | 0.161 | 0.684 | 0.797 | 0.617 | 0.091 | 0.762 |
| blink-multilingual-64M + BM25 (RRF) | 128 | 0.648 | 0.540 | 0.147 | 0.598 | 0.695 | 0.545 | 0.080 | 0.648 |
| keyword: BM25 | 128 | 0.609 | 0.473 | 0.134 | 0.539 | 0.633 | 0.476 | 0.072 | 0.570 |

## Per language

### en: 32 questions (provisional)

| Method | n | Hit@5 | MRR@5 | P@5 | R@5 | Hit@10 | MRR@10 | P@10 | R@10 |
|---|---|---|---|---|---|---|---|---|---|
| bge-m3-dense embedder alone | 32 | 1.000 | 0.964 | 0.200 | 1.000 | 1.000 | 0.964 | 0.100 | 1.000 |
| bge-m3-dense + BM25 (RRF) | 32 | 1.000 | 0.856 | 0.200 | 1.000 | 1.000 | 0.856 | 0.100 | 1.000 |
| bge-m3-dense+sparse embedder alone | 32 | 1.000 | 0.977 | 0.200 | 1.000 | 1.000 | 0.977 | 0.100 | 1.000 |
| bge-m3-dense+sparse + BM25 (RRF) | 32 | 0.969 | 0.847 | 0.194 | 0.969 | 1.000 | 0.852 | 0.100 | 1.000 |
| blink-multilingual-64M embedder alone | 32 | 0.969 | 0.893 | 0.194 | 0.969 | 1.000 | 0.896 | 0.100 | 1.000 |
| blink-multilingual-64M + BM25 (RRF) | 32 | 0.938 | 0.807 | 0.188 | 0.938 | 0.969 | 0.812 | 0.097 | 0.969 |
| keyword: BM25 | 32 | 0.844 | 0.695 | 0.169 | 0.844 | 0.875 | 0.699 | 0.088 | 0.875 |

### fil: 32 questions (provisional)

| Method | n | Hit@5 | MRR@5 | P@5 | R@5 | Hit@10 | MRR@10 | P@10 | R@10 |
|---|---|---|---|---|---|---|---|---|---|
| bge-m3-dense embedder alone | 32 | 0.969 | 0.945 | 0.244 | 0.953 | 0.969 | 0.945 | 0.122 | 0.953 |
| bge-m3-dense + BM25 (RRF) | 32 | 0.562 | 0.531 | 0.138 | 0.484 | 0.719 | 0.551 | 0.091 | 0.672 |
| bge-m3-dense+sparse embedder alone | 32 | 0.938 | 0.901 | 0.238 | 0.922 | 0.969 | 0.906 | 0.122 | 0.953 |
| bge-m3-dense+sparse + BM25 (RRF) | 32 | 0.562 | 0.547 | 0.138 | 0.484 | 0.719 | 0.566 | 0.094 | 0.688 |
| blink-multilingual-64M embedder alone | 32 | 0.719 | 0.603 | 0.163 | 0.656 | 0.844 | 0.621 | 0.103 | 0.797 |
| blink-multilingual-64M + BM25 (RRF) | 32 | 0.594 | 0.462 | 0.144 | 0.516 | 0.594 | 0.462 | 0.078 | 0.547 |
| keyword: BM25 | 32 | 0.562 | 0.398 | 0.131 | 0.469 | 0.562 | 0.398 | 0.069 | 0.484 |

### ceb: 32 questions (provisional)

| Method | n | Hit@5 | MRR@5 | P@5 | R@5 | Hit@10 | MRR@10 | P@10 | R@10 |
|---|---|---|---|---|---|---|---|---|---|
| bge-m3-dense embedder alone | 32 | 0.938 | 0.819 | 0.238 | 0.938 | 0.938 | 0.819 | 0.119 | 0.938 |
| bge-m3-dense + BM25 (RRF) | 32 | 0.625 | 0.523 | 0.163 | 0.578 | 0.719 | 0.534 | 0.094 | 0.688 |
| bge-m3-dense+sparse embedder alone | 32 | 0.969 | 0.815 | 0.238 | 0.938 | 0.969 | 0.815 | 0.122 | 0.953 |
| bge-m3-dense+sparse + BM25 (RRF) | 32 | 0.594 | 0.569 | 0.150 | 0.531 | 0.719 | 0.585 | 0.094 | 0.688 |
| blink-multilingual-64M embedder alone | 32 | 0.625 | 0.484 | 0.144 | 0.562 | 0.688 | 0.490 | 0.084 | 0.656 |
| blink-multilingual-64M + BM25 (RRF) | 32 | 0.531 | 0.461 | 0.131 | 0.484 | 0.562 | 0.465 | 0.069 | 0.500 |
| keyword: BM25 | 32 | 0.562 | 0.477 | 0.131 | 0.469 | 0.562 | 0.477 | 0.069 | 0.484 |

### ilo: 32 questions (provisional)

| Method | n | Hit@5 | MRR@5 | P@5 | R@5 | Hit@10 | MRR@10 | P@10 | R@10 |
|---|---|---|---|---|---|---|---|---|---|
| bge-m3-dense embedder alone | 32 | 0.781 | 0.706 | 0.200 | 0.766 | 0.844 | 0.714 | 0.109 | 0.828 |
| bge-m3-dense + BM25 (RRF) | 32 | 0.625 | 0.522 | 0.150 | 0.547 | 0.688 | 0.531 | 0.088 | 0.641 |
| bge-m3-dense+sparse embedder alone | 32 | 0.844 | 0.720 | 0.213 | 0.812 | 0.875 | 0.723 | 0.109 | 0.844 |
| bge-m3-dense+sparse + BM25 (RRF) | 32 | 0.594 | 0.482 | 0.138 | 0.500 | 0.750 | 0.503 | 0.094 | 0.703 |
| blink-multilingual-64M embedder alone | 32 | 0.594 | 0.454 | 0.144 | 0.547 | 0.656 | 0.462 | 0.078 | 0.594 |
| blink-multilingual-64M + BM25 (RRF) | 32 | 0.531 | 0.428 | 0.125 | 0.453 | 0.656 | 0.442 | 0.078 | 0.578 |
| keyword: BM25 | 32 | 0.469 | 0.322 | 0.106 | 0.375 | 0.531 | 0.331 | 0.062 | 0.438 |

## Per use case

### tracking: 32 questions (provisional)

| Method | n | Hit@5 | MRR@5 | P@5 | R@5 | Hit@10 | MRR@10 | P@10 | R@10 |
|---|---|---|---|---|---|---|---|---|---|
| bge-m3-dense embedder alone | 32 | 0.938 | 0.885 | 0.231 | 0.906 | 0.969 | 0.889 | 0.122 | 0.953 |
| bge-m3-dense + BM25 (RRF) | 32 | 0.781 | 0.622 | 0.175 | 0.688 | 0.875 | 0.633 | 0.103 | 0.812 |
| bge-m3-dense+sparse embedder alone | 32 | 0.969 | 0.883 | 0.231 | 0.922 | 1.000 | 0.886 | 0.122 | 0.969 |
| bge-m3-dense+sparse + BM25 (RRF) | 32 | 0.719 | 0.628 | 0.156 | 0.609 | 0.938 | 0.656 | 0.106 | 0.859 |
| blink-multilingual-64M embedder alone | 32 | 0.719 | 0.642 | 0.163 | 0.641 | 0.781 | 0.648 | 0.091 | 0.719 |
| blink-multilingual-64M + BM25 (RRF) | 32 | 0.688 | 0.568 | 0.150 | 0.594 | 0.719 | 0.571 | 0.081 | 0.641 |
| keyword: BM25 | 32 | 0.625 | 0.467 | 0.125 | 0.484 | 0.656 | 0.471 | 0.072 | 0.547 |

### rates: 32 questions (provisional)

| Method | n | Hit@5 | MRR@5 | P@5 | R@5 | Hit@10 | MRR@10 | P@10 | R@10 |
|---|---|---|---|---|---|---|---|---|---|
| bge-m3-dense embedder alone | 32 | 0.906 | 0.836 | 0.219 | 0.906 | 0.906 | 0.836 | 0.109 | 0.906 |
| bge-m3-dense + BM25 (RRF) | 32 | 0.719 | 0.653 | 0.175 | 0.703 | 0.719 | 0.653 | 0.091 | 0.719 |
| bge-m3-dense+sparse embedder alone | 32 | 0.875 | 0.780 | 0.213 | 0.875 | 0.906 | 0.785 | 0.109 | 0.906 |
| bge-m3-dense+sparse + BM25 (RRF) | 32 | 0.688 | 0.639 | 0.163 | 0.656 | 0.719 | 0.644 | 0.091 | 0.719 |
| blink-multilingual-64M embedder alone | 32 | 0.625 | 0.540 | 0.125 | 0.562 | 0.781 | 0.560 | 0.084 | 0.719 |
| blink-multilingual-64M + BM25 (RRF) | 32 | 0.656 | 0.519 | 0.150 | 0.609 | 0.688 | 0.524 | 0.078 | 0.641 |
| keyword: BM25 | 32 | 0.625 | 0.451 | 0.144 | 0.578 | 0.625 | 0.451 | 0.072 | 0.578 |

### postal-id: 32 questions (provisional)

| Method | n | Hit@5 | MRR@5 | P@5 | R@5 | Hit@10 | MRR@10 | P@10 | R@10 |
|---|---|---|---|---|---|---|---|---|---|
| bge-m3-dense embedder alone | 32 | 1.000 | 0.889 | 0.238 | 1.000 | 1.000 | 0.889 | 0.119 | 1.000 |
| bge-m3-dense + BM25 (RRF) | 32 | 0.688 | 0.621 | 0.156 | 0.641 | 0.906 | 0.650 | 0.103 | 0.875 |
| bge-m3-dense+sparse embedder alone | 32 | 1.000 | 0.919 | 0.238 | 1.000 | 1.000 | 0.919 | 0.119 | 1.000 |
| bge-m3-dense+sparse + BM25 (RRF) | 32 | 0.688 | 0.600 | 0.156 | 0.641 | 0.906 | 0.629 | 0.109 | 0.906 |
| blink-multilingual-64M embedder alone | 32 | 0.844 | 0.644 | 0.194 | 0.812 | 0.844 | 0.644 | 0.100 | 0.828 |
| blink-multilingual-64M + BM25 (RRF) | 32 | 0.688 | 0.556 | 0.156 | 0.641 | 0.750 | 0.564 | 0.088 | 0.719 |
| keyword: BM25 | 32 | 0.594 | 0.461 | 0.131 | 0.531 | 0.625 | 0.464 | 0.072 | 0.578 |

### service-info: 32 questions (provisional)

| Method | n | Hit@5 | MRR@5 | P@5 | R@5 | Hit@10 | MRR@10 | P@10 | R@10 |
|---|---|---|---|---|---|---|---|---|---|
| bge-m3-dense embedder alone | 32 | 0.844 | 0.823 | 0.194 | 0.844 | 0.875 | 0.827 | 0.100 | 0.859 |
| bge-m3-dense + BM25 (RRF) | 32 | 0.625 | 0.536 | 0.144 | 0.578 | 0.625 | 0.536 | 0.075 | 0.594 |
| bge-m3-dense+sparse embedder alone | 32 | 0.906 | 0.831 | 0.206 | 0.875 | 0.906 | 0.831 | 0.103 | 0.875 |
| bge-m3-dense+sparse + BM25 (RRF) | 32 | 0.625 | 0.578 | 0.144 | 0.578 | 0.625 | 0.578 | 0.075 | 0.594 |
| blink-multilingual-64M embedder alone | 32 | 0.719 | 0.608 | 0.163 | 0.719 | 0.781 | 0.617 | 0.091 | 0.781 |
| blink-multilingual-64M + BM25 (RRF) | 32 | 0.562 | 0.516 | 0.131 | 0.547 | 0.625 | 0.523 | 0.075 | 0.594 |
| keyword: BM25 | 32 | 0.594 | 0.513 | 0.138 | 0.562 | 0.625 | 0.517 | 0.072 | 0.578 |

## Per question→chunk language pair

### ceb→ceb: 9 questions (provisional)

| Method | n | Hit@5 | MRR@5 | P@5 | R@5 | Hit@10 | MRR@10 | P@10 | R@10 |
|---|---|---|---|---|---|---|---|---|---|
| bge-m3-dense embedder alone | 9 | 0.889 | 0.722 | 0.356 | 0.889 | 0.889 | 0.722 | 0.178 | 0.889 |
| bge-m3-dense + BM25 (RRF) | 9 | 1.000 | 0.815 | 0.333 | 0.833 | 1.000 | 0.815 | 0.178 | 0.889 |
| bge-m3-dense+sparse embedder alone | 9 | 1.000 | 0.889 | 0.356 | 0.889 | 1.000 | 0.889 | 0.189 | 0.944 |
| bge-m3-dense+sparse + BM25 (RRF) | 9 | 1.000 | 1.000 | 0.311 | 0.778 | 1.000 | 1.000 | 0.178 | 0.889 |
| blink-multilingual-64M embedder alone | 9 | 0.778 | 0.648 | 0.222 | 0.556 | 0.778 | 0.648 | 0.133 | 0.667 |
| blink-multilingual-64M + BM25 (RRF) | 9 | 0.778 | 0.667 | 0.244 | 0.611 | 0.889 | 0.683 | 0.133 | 0.667 |
| keyword: BM25 | 9 | 1.000 | 0.917 | 0.267 | 0.667 | 1.000 | 0.917 | 0.144 | 0.722 |

### ceb→en: 32 questions (provisional)

| Method | n | Hit@5 | MRR@5 | P@5 | R@5 | Hit@10 | MRR@10 | P@10 | R@10 |
|---|---|---|---|---|---|---|---|---|---|
| bge-m3-dense embedder alone | 32 | 0.938 | 0.819 | 0.238 | 0.938 | 0.938 | 0.819 | 0.119 | 0.938 |
| bge-m3-dense + BM25 (RRF) | 32 | 0.625 | 0.523 | 0.163 | 0.578 | 0.719 | 0.534 | 0.094 | 0.688 |
| bge-m3-dense+sparse embedder alone | 32 | 0.969 | 0.815 | 0.238 | 0.938 | 0.969 | 0.815 | 0.122 | 0.953 |
| bge-m3-dense+sparse + BM25 (RRF) | 32 | 0.594 | 0.569 | 0.150 | 0.531 | 0.719 | 0.585 | 0.094 | 0.688 |
| blink-multilingual-64M embedder alone | 32 | 0.625 | 0.484 | 0.144 | 0.562 | 0.688 | 0.490 | 0.084 | 0.656 |
| blink-multilingual-64M + BM25 (RRF) | 32 | 0.531 | 0.461 | 0.131 | 0.484 | 0.562 | 0.465 | 0.069 | 0.500 |
| keyword: BM25 | 32 | 0.562 | 0.477 | 0.131 | 0.469 | 0.562 | 0.477 | 0.069 | 0.484 |

### en→en: 32 questions (provisional)

| Method | n | Hit@5 | MRR@5 | P@5 | R@5 | Hit@10 | MRR@10 | P@10 | R@10 |
|---|---|---|---|---|---|---|---|---|---|
| bge-m3-dense embedder alone | 32 | 1.000 | 0.964 | 0.200 | 1.000 | 1.000 | 0.964 | 0.100 | 1.000 |
| bge-m3-dense + BM25 (RRF) | 32 | 1.000 | 0.856 | 0.200 | 1.000 | 1.000 | 0.856 | 0.100 | 1.000 |
| bge-m3-dense+sparse embedder alone | 32 | 1.000 | 0.977 | 0.200 | 1.000 | 1.000 | 0.977 | 0.100 | 1.000 |
| bge-m3-dense+sparse + BM25 (RRF) | 32 | 0.969 | 0.847 | 0.194 | 0.969 | 1.000 | 0.852 | 0.100 | 1.000 |
| blink-multilingual-64M embedder alone | 32 | 0.969 | 0.893 | 0.194 | 0.969 | 1.000 | 0.896 | 0.100 | 1.000 |
| blink-multilingual-64M + BM25 (RRF) | 32 | 0.938 | 0.807 | 0.188 | 0.938 | 0.969 | 0.812 | 0.097 | 0.969 |
| keyword: BM25 | 32 | 0.844 | 0.695 | 0.169 | 0.844 | 0.875 | 0.699 | 0.088 | 0.875 |

### fil→en: 32 questions (provisional)

| Method | n | Hit@5 | MRR@5 | P@5 | R@5 | Hit@10 | MRR@10 | P@10 | R@10 |
|---|---|---|---|---|---|---|---|---|---|
| bge-m3-dense embedder alone | 32 | 0.969 | 0.945 | 0.244 | 0.953 | 0.969 | 0.945 | 0.122 | 0.953 |
| bge-m3-dense + BM25 (RRF) | 32 | 0.562 | 0.531 | 0.138 | 0.484 | 0.719 | 0.551 | 0.091 | 0.672 |
| bge-m3-dense+sparse embedder alone | 32 | 0.938 | 0.901 | 0.238 | 0.922 | 0.969 | 0.906 | 0.122 | 0.953 |
| bge-m3-dense+sparse + BM25 (RRF) | 32 | 0.562 | 0.547 | 0.138 | 0.484 | 0.719 | 0.566 | 0.094 | 0.688 |
| blink-multilingual-64M embedder alone | 32 | 0.719 | 0.603 | 0.163 | 0.656 | 0.844 | 0.621 | 0.103 | 0.797 |
| blink-multilingual-64M + BM25 (RRF) | 32 | 0.594 | 0.462 | 0.144 | 0.516 | 0.594 | 0.462 | 0.078 | 0.547 |
| keyword: BM25 | 32 | 0.562 | 0.398 | 0.131 | 0.469 | 0.562 | 0.398 | 0.069 | 0.484 |

### fil→fil: 9 questions (provisional)

| Method | n | Hit@5 | MRR@5 | P@5 | R@5 | Hit@10 | MRR@10 | P@10 | R@10 |
|---|---|---|---|---|---|---|---|---|---|
| bge-m3-dense embedder alone | 9 | 1.000 | 1.000 | 0.378 | 0.944 | 1.000 | 1.000 | 0.189 | 0.944 |
| bge-m3-dense + BM25 (RRF) | 9 | 1.000 | 0.889 | 0.289 | 0.722 | 1.000 | 0.889 | 0.167 | 0.833 |
| bge-m3-dense+sparse embedder alone | 9 | 1.000 | 1.000 | 0.378 | 0.944 | 1.000 | 1.000 | 0.189 | 0.944 |
| bge-m3-dense+sparse + BM25 (RRF) | 9 | 1.000 | 0.944 | 0.289 | 0.722 | 1.000 | 0.944 | 0.178 | 0.889 |
| blink-multilingual-64M embedder alone | 9 | 0.778 | 0.667 | 0.222 | 0.556 | 1.000 | 0.704 | 0.167 | 0.833 |
| blink-multilingual-64M + BM25 (RRF) | 9 | 1.000 | 0.759 | 0.289 | 0.722 | 1.000 | 0.759 | 0.167 | 0.833 |
| keyword: BM25 | 9 | 1.000 | 0.707 | 0.267 | 0.667 | 1.000 | 0.707 | 0.144 | 0.722 |

### ilo→en: 32 questions (provisional)

| Method | n | Hit@5 | MRR@5 | P@5 | R@5 | Hit@10 | MRR@10 | P@10 | R@10 |
|---|---|---|---|---|---|---|---|---|---|
| bge-m3-dense embedder alone | 32 | 0.781 | 0.706 | 0.200 | 0.766 | 0.844 | 0.714 | 0.109 | 0.828 |
| bge-m3-dense + BM25 (RRF) | 32 | 0.625 | 0.522 | 0.150 | 0.547 | 0.688 | 0.531 | 0.088 | 0.641 |
| bge-m3-dense+sparse embedder alone | 32 | 0.844 | 0.720 | 0.213 | 0.812 | 0.875 | 0.723 | 0.109 | 0.844 |
| bge-m3-dense+sparse + BM25 (RRF) | 32 | 0.594 | 0.482 | 0.138 | 0.500 | 0.750 | 0.503 | 0.094 | 0.703 |
| blink-multilingual-64M embedder alone | 32 | 0.594 | 0.454 | 0.144 | 0.547 | 0.656 | 0.462 | 0.078 | 0.594 |
| blink-multilingual-64M + BM25 (RRF) | 32 | 0.531 | 0.428 | 0.125 | 0.453 | 0.656 | 0.442 | 0.078 | 0.578 |
| keyword: BM25 | 32 | 0.469 | 0.322 | 0.106 | 0.375 | 0.531 | 0.331 | 0.062 | 0.438 |

### ilo→ilo: 9 questions (provisional)

| Method | n | Hit@5 | MRR@5 | P@5 | R@5 | Hit@10 | MRR@10 | P@10 | R@10 |
|---|---|---|---|---|---|---|---|---|---|
| bge-m3-dense embedder alone | 9 | 0.889 | 0.759 | 0.333 | 0.833 | 1.000 | 0.775 | 0.189 | 0.944 |
| bge-m3-dense + BM25 (RRF) | 9 | 1.000 | 0.870 | 0.289 | 0.722 | 1.000 | 0.870 | 0.167 | 0.833 |
| bge-m3-dense+sparse embedder alone | 9 | 1.000 | 0.926 | 0.356 | 0.889 | 1.000 | 0.926 | 0.178 | 0.889 |
| bge-m3-dense+sparse + BM25 (RRF) | 9 | 1.000 | 0.815 | 0.267 | 0.667 | 1.000 | 0.815 | 0.167 | 0.833 |
| blink-multilingual-64M embedder alone | 9 | 0.778 | 0.633 | 0.244 | 0.611 | 0.889 | 0.647 | 0.133 | 0.667 |
| blink-multilingual-64M + BM25 (RRF) | 9 | 0.889 | 0.741 | 0.244 | 0.611 | 1.000 | 0.752 | 0.144 | 0.722 |
| keyword: BM25 | 9 | 0.889 | 0.731 | 0.222 | 0.556 | 1.000 | 0.747 | 0.133 | 0.667 |

## Reranking against the first stage (`bge-m3-dense:dense`, window 20)

First stage `bge-m3-dense:dense`, candidate window 20, 128 questions (provisional). The baseline is the same first stage without reranking; every reranker received identical candidates. Δ is reranker minus baseline.

| Method | Hit@1 | ΔHit@1 | MRR@10 | ΔMRR@10 | nDCG@10 | ΔnDCG@10 | Hit@10 | ΔHit@10 |
|---|---|---|---|---|---|---|---|---|
| **no rerank (baseline)** | 0.812 | - | 0.860 | - | 0.865 | - | 0.938 | - |
| bge-reranker-v2-m3 | 0.719 | -0.094 | 0.777 | -0.083 | 0.784 | -0.081 | 0.930 | -0.008 |
| bge-reranker-v2-m3 + first stage, first-stage weight 0.25 | 0.758 | -0.055 | 0.808 | -0.052 | 0.807 | -0.058 | 0.922 | -0.016 |
| bge-reranker-v2-m3 + first stage, first-stage weight 0.5 | 0.812 | +0.000 | 0.857 | -0.004 | 0.855 | -0.010 | 0.938 | +0.000 |
| bge-reranker-v2-m3 + first stage, first-stage weight 0.75 | 0.781 | -0.031 | 0.845 | -0.015 | 0.853 | -0.012 | 0.938 | +0.000 |
| jina-reranker-v3.5 | 0.734 | -0.078 | 0.790 | -0.071 | 0.813 | -0.051 | 0.922 | -0.016 |
| jina-reranker-v3.5 + first stage, first-stage weight 0.25 | 0.758 | -0.055 | 0.817 | -0.043 | 0.835 | -0.030 | 0.922 | -0.016 |
| jina-reranker-v3.5 + first stage, first-stage weight 0.5 | 0.805 | -0.008 | 0.851 | -0.010 | 0.860 | -0.005 | 0.945 | +0.008 |
| jina-reranker-v3.5 + first stage, first-stage weight 0.75 | 0.805 | -0.008 | 0.854 | -0.006 | 0.861 | -0.004 | 0.938 | +0.000 |
| mxbai-rerank-large-v2 | 0.750 | -0.062 | 0.812 | -0.048 | 0.822 | -0.043 | 0.930 | -0.008 |
| mxbai-rerank-large-v2 + first stage, first-stage weight 0.25 | 0.750 | -0.062 | 0.822 | -0.038 | 0.836 | -0.028 | 0.945 | +0.008 |
| mxbai-rerank-large-v2 + first stage, first-stage weight 0.5 | 0.789 | -0.023 | 0.852 | -0.008 | 0.866 | +0.001 | 0.953 | +0.016 |
| mxbai-rerank-large-v2 + first stage, first-stage weight 0.75 | 0.812 | +0.000 | 0.865 | +0.005 | 0.871 | +0.007 | 0.938 | +0.000 |
| tencent-yuanbao-reranker-v1.5-2b | 0.742 | -0.070 | 0.822 | -0.038 | 0.841 | -0.023 | 0.953 | +0.016 |
| tencent-yuanbao-reranker-v1.5-2b + first stage, first-stage weight 0.25 | 0.781 | -0.031 | 0.847 | -0.013 | 0.861 | -0.004 | 0.961 | +0.023 |
| tencent-yuanbao-reranker-v1.5-2b + first stage, first-stage weight 0.5 | 0.828 | +0.016 | 0.878 | +0.017 | 0.884 | +0.019 | 0.953 | +0.016 |
| tencent-yuanbao-reranker-v1.5-2b + first stage, first-stage weight 0.75 | 0.844 | +0.031 | 0.880 | +0.019 | 0.880 | +0.015 | 0.938 | +0.000 |

The `+ first stage` rows blend ranks instead of replacing the order: each candidate scores w/(60+first-stage rank) + (1-w)/(60+reranker rank), where w is the first-stage weight and 60 is the repo's RRF constant. Only ranks are used, so the reranker's score scale does not matter. They are an extra experiment; the plain reranker rows are what the repo does today (replace the order). Per-slice tables, calibration and latency use the plain rows only.

### Rerankers: licences, hosting and code execution

| Reranker | Status | Licence | Licence text | Runs | Remote code | Input limit | Notes |
|---|---|---|---|---|---|---|---|
| bge-reranker-v2-m3 | evaluated | Apache-2.0 | taken from the model card, licence file not read | local | no | 512 | - |
| jina-reranker-v3.5 | evaluated | CC-BY-NC-4.0 (non-commercial) | taken from the model card, licence file not read | local | yes (`trust_remote_code`) | not set | **NON-COMMERCIAL licence: not usable for a paid contract without PHLPost's acceptance**; runs code from the model repository; reviewed commit `e8a93f33f0b2` |
| mxbai-rerank-large-v2 | evaluated | Apache-2.0 | taken from the model card, licence file not read | local | no | not set | - |
| tencent-yuanbao-reranker-v1.5-2b | evaluated | Apache-2.0 per the LICENSE file (the model card metadata names a custom licence id) | reviewed: LICENSE file read 2026-12-10: the model is Apache-2.0 (full text included), with the Qwen3-4B base (Apache-2.0, modified by Tencent) under its own terms and stated to add no further restrictions. No territory, user-count, revenue or field-of-use limit found; Apache-2.0 conditions apply (give recipients the licence, keep notices, mark changes). The card metadata names a custom licence id, but the file text is plain Apache-2.0. Not legal advice. | local | no | not set | - |

### Score calibration against the repo's Confidence

128 questions (provisional). The repo uses the top rerank score as Confidence: used as is when it lies in 0 to 1, otherwise passed through a sigmoid, and the chat is handed to a person when Confidence is below the threshold (default 0.7). A top result is *correct* when the first-ranked chunk is an expected one. Only the retrieval part of Confidence is modelled; the repo also multiplies by groundedness, so real Confidence is never higher than shown here.

**This section is advice, not a change.** The suggested ranges are starting points for a later change to the PHLPost repository. Adopting any threshold, or a different score mapping, needs that separate change and a new baseline for the repo's evaluation gate. Nothing in the PHLPost repository, its settings or its default threshold of 0.7 was changed by this evaluation.

#### bge-reranker-v2-m3

> **Mapping flag: raw top scores straddle 0 to 1.** 15 of 128 top scores lie inside 0 to 1 and are used as is; the other 113 go through a sigmoid. The same model's scores are therefore mapped two different ways, so Confidence is not a smooth function of the score. Fix the mapping in the same repo change as the threshold.

| Top score | n | min | p25 | median | p75 | max | mean | std |
|---|---|---|---|---|---|---|---|---|
| raw, all questions | 128 | -6.127 | -1.830 | 0.460 | 3.301 | 6.590 | 0.557 | 3.293 |
| raw, top result correct | 92 | -5.080 | -0.901 | 2.136 | 3.960 | 6.590 | 1.416 | 3.033 |
| raw, top result wrong | 36 | -6.127 | -3.712 | -1.713 | 0.075 | 5.289 | -1.638 | 2.888 |
| after repo mapping, all questions | 128 | 0.002 | 0.133 | 0.470 | 0.964 | 0.999 | 0.531 | 0.410 |
| after repo mapping, top result correct | 92 | 0.006 | 0.213 | 0.894 | 0.981 | 0.999 | 0.634 | 0.390 |
| after repo mapping, top result wrong | 36 | 0.002 | 0.024 | 0.143 | 0.297 | 0.995 | 0.268 | 0.333 |

Separation of correct from wrong top results (AUC of the raw score, 0.5 = none, 1 = perfect, independent of the score scale): **0.764**.

| Threshold | Correct top results below it (answered "not sure") | Wrong top results at or above it (let through) |
|---|---|---|
| 0.10 | 15 of 92 (16.3%) | 21 of 36 (58.3%) |
| 0.20 | 23 of 92 (25.0%) | 12 of 36 (33.3%) |
| 0.30 | 30 of 92 (32.6%) | 9 of 36 (25.0%) |
| 0.40 | 35 of 92 (38.0%) | 9 of 36 (25.0%) |
| 0.50 | 36 of 92 (39.1%) | 7 of 36 (19.4%) |
| 0.60 | 37 of 92 (40.2%) | 7 of 36 (19.4%) |
| 0.70 **(default)** | 38 of 92 (41.3%) | 7 of 36 (19.4%) |
| 0.80 | 40 of 92 (43.5%) | 6 of 36 (16.7%) |
| 0.90 | 48 of 92 (52.2%) | 4 of 36 (11.1%) |
| 0.95 | 57 of 92 (62.0%) | 3 of 36 (8.3%) |

Suggested threshold range: **0.15 to 0.17**, the values on a 0.01 grid where at most 20% of correct top results fall below it and at most 50% of wrong ones are let through. Those two limits are judgement calls, not findings; with few wrong top results the range is coarse.

#### jina-reranker-v3.5

> **Mapping flag: raw top scores straddle 0 to 1.** 127 of 128 top scores lie inside 0 to 1 and are used as is; the other 1 go through a sigmoid. The same model's scores are therefore mapped two different ways, so Confidence is not a smooth function of the score. Fix the mapping in the same repo change as the threshold.

| Top score | n | min | p25 | median | p75 | max | mean | std |
|---|---|---|---|---|---|---|---|---|
| raw, all questions | 128 | -0.009 | 0.295 | 0.405 | 0.531 | 0.682 | 0.399 | 0.157 |
| raw, top result correct | 94 | 0.114 | 0.354 | 0.437 | 0.557 | 0.682 | 0.437 | 0.142 |
| raw, top result wrong | 34 | -0.009 | 0.190 | 0.300 | 0.384 | 0.593 | 0.294 | 0.148 |
| after repo mapping, all questions | 128 | 0.077 | 0.301 | 0.412 | 0.531 | 0.682 | 0.403 | 0.153 |
| after repo mapping, top result correct | 94 | 0.114 | 0.354 | 0.437 | 0.557 | 0.682 | 0.437 | 0.142 |
| after repo mapping, top result wrong | 34 | 0.077 | 0.198 | 0.308 | 0.411 | 0.593 | 0.309 | 0.142 |

Separation of correct from wrong top results (AUC of the raw score, 0.5 = none, 1 = perfect, independent of the score scale): **0.757**.

| Threshold | Correct top results below it (answered "not sure") | Wrong top results at or above it (let through) |
|---|---|---|
| 0.10 | 0 of 94 (0.0%) | 32 of 34 (94.1%) |
| 0.20 | 8 of 94 (8.5%) | 25 of 34 (73.5%) |
| 0.30 | 16 of 94 (17.0%) | 18 of 34 (52.9%) |
| 0.40 | 35 of 94 (37.2%) | 9 of 34 (26.5%) |
| 0.50 | 61 of 94 (64.9%) | 4 of 34 (11.8%) |
| 0.60 | 82 of 94 (87.2%) | 0 of 34 (0.0%) |
| 0.70 **(default)** | 94 of 94 (100.0%) | 0 of 34 (0.0%) |
| 0.80 | 94 of 94 (100.0%) | 0 of 34 (0.0%) |
| 0.90 | 94 of 94 (100.0%) | 0 of 34 (0.0%) |
| 0.95 | 94 of 94 (100.0%) | 0 of 34 (0.0%) |

Suggested threshold range: **0.31 to 0.31**, the values on a 0.01 grid where at most 20% of correct top results fall below it and at most 50% of wrong ones are let through. Those two limits are judgement calls, not findings; with few wrong top results the range is coarse.

#### mxbai-rerank-large-v2

All raw top scores lie inside 0 to 1, so the repo uses them as is (no sigmoid).

| Top score | n | min | p25 | median | p75 | max | mean | std |
|---|---|---|---|---|---|---|---|---|
| raw, all questions | 128 | 0.601 | 0.999 | 1.000 | 1.000 | 1.000 | 0.990 | 0.047 |
| raw, top result correct | 96 | 0.724 | 1.000 | 1.000 | 1.000 | 1.000 | 0.996 | 0.028 |
| raw, top result wrong | 32 | 0.601 | 0.993 | 0.999 | 1.000 | 1.000 | 0.973 | 0.079 |
| after repo mapping, all questions | 128 | 0.601 | 0.999 | 1.000 | 1.000 | 1.000 | 0.990 | 0.047 |
| after repo mapping, top result correct | 96 | 0.724 | 1.000 | 1.000 | 1.000 | 1.000 | 0.996 | 0.028 |
| after repo mapping, top result wrong | 32 | 0.601 | 0.993 | 0.999 | 1.000 | 1.000 | 0.973 | 0.079 |

Separation of correct from wrong top results (AUC of the raw score, 0.5 = none, 1 = perfect, independent of the score scale): **0.772**.

| Threshold | Correct top results below it (answered "not sure") | Wrong top results at or above it (let through) |
|---|---|---|
| 0.10 | 0 of 96 (0.0%) | 32 of 32 (100.0%) |
| 0.20 | 0 of 96 (0.0%) | 32 of 32 (100.0%) |
| 0.30 | 0 of 96 (0.0%) | 32 of 32 (100.0%) |
| 0.40 | 0 of 96 (0.0%) | 32 of 32 (100.0%) |
| 0.50 | 0 of 96 (0.0%) | 32 of 32 (100.0%) |
| 0.60 | 0 of 96 (0.0%) | 32 of 32 (100.0%) |
| 0.70 **(default)** | 0 of 96 (0.0%) | 31 of 32 (96.9%) |
| 0.80 | 1 of 96 (1.0%) | 31 of 32 (96.9%) |
| 0.90 | 1 of 96 (1.0%) | 29 of 32 (90.6%) |
| 0.95 | 1 of 96 (1.0%) | 29 of 32 (90.6%) |

Suggested threshold range: **none**. no threshold keeps correct answers and stops wrong ones at the stated limits: the scores do not separate them well enough.

#### tencent-yuanbao-reranker-v1.5-2b

> **Mapping flag: raw top scores straddle 0 to 1.** 6 of 128 top scores lie inside 0 to 1 and are used as is; the other 122 go through a sigmoid. The same model's scores are therefore mapped two different ways, so Confidence is not a smooth function of the score. Fix the mapping in the same repo change as the threshold.

| Top score | n | min | p25 | median | p75 | max | mean | std |
|---|---|---|---|---|---|---|---|---|
| raw, all questions | 128 | -6.257 | 3.053 | 5.435 | 6.521 | 9.385 | 4.487 | 2.922 |
| raw, top result correct | 95 | -5.398 | 4.122 | 5.630 | 6.686 | 9.385 | 4.961 | 2.580 |
| raw, top result wrong | 33 | -6.257 | 1.172 | 3.854 | 5.846 | 7.896 | 3.122 | 3.382 |
| after repo mapping, all questions | 128 | 0.002 | 0.960 | 0.996 | 0.999 | 1.000 | 0.888 | 0.247 |
| after repo mapping, top result correct | 95 | 0.005 | 0.984 | 0.996 | 0.999 | 1.000 | 0.918 | 0.199 |
| after repo mapping, top result wrong | 33 | 0.002 | 0.781 | 0.979 | 0.997 | 1.000 | 0.802 | 0.335 |

Separation of correct from wrong top results (AUC of the raw score, 0.5 = none, 1 = perfect, independent of the score scale): **0.671**.

| Threshold | Correct top results below it (answered "not sure") | Wrong top results at or above it (let through) |
|---|---|---|
| 0.10 | 1 of 95 (1.1%) | 30 of 33 (90.9%) |
| 0.20 | 1 of 95 (1.1%) | 28 of 33 (84.8%) |
| 0.30 | 3 of 95 (3.2%) | 27 of 33 (81.8%) |
| 0.40 | 4 of 95 (4.2%) | 27 of 33 (81.8%) |
| 0.50 | 9 of 95 (9.5%) | 27 of 33 (81.8%) |
| 0.60 | 10 of 95 (10.5%) | 27 of 33 (81.8%) |
| 0.70 **(default)** | 11 of 95 (11.6%) | 27 of 33 (81.8%) |
| 0.80 | 11 of 95 (11.6%) | 24 of 33 (72.7%) |
| 0.90 | 14 of 95 (14.7%) | 24 of 33 (72.7%) |
| 0.95 | 18 of 95 (18.9%) | 21 of 33 (63.6%) |

Suggested threshold range: **none**. no threshold keeps correct answers and stops wrong ones at the stated limits: the scores do not separate them well enough.

### Reranking by slice: `bge-m3-dense:dense`, window 20

Δ is reranker minus baseline (the same first stage without reranking). The verdict compares MRR@10 per question: *tie* means the difference is within the noise of the question count, *better* or *worse* means it is not. Per-language rows are provisional while their questions are unreviewed.

#### Per language

##### en: 32 questions (provisional)

| Method | n | Hit@1 | ΔHit@1 | MRR@10 | ΔMRR@10 | nDCG@10 | ΔnDCG@10 | MRR@10 verdict |
|---|---|---|---|---|---|---|---|---|
| **no rerank (baseline)** | 32 | 0.938 | - | 0.964 | - | 0.973 | - | - |
| bge-reranker-v2-m3 | 32 | 0.938 | +0.000 | 0.961 | -0.003 | 0.971 | -0.002 | tie |
| jina-reranker-v3.5 | 32 | 1.000 | +0.062 | 1.000 | +0.036 | 1.000 | +0.027 | tie |
| mxbai-rerank-large-v2 | 32 | 0.938 | +0.000 | 0.964 | +0.000 | 0.973 | +0.000 | tie |
| tencent-yuanbao-reranker-v1.5-2b | 32 | 0.844 | -0.094 | 0.901 | -0.062 | 0.926 | -0.047 | tie |

##### fil: 32 questions (provisional)

| Method | n | Hit@1 | ΔHit@1 | MRR@10 | ΔMRR@10 | nDCG@10 | ΔnDCG@10 | MRR@10 verdict |
|---|---|---|---|---|---|---|---|---|
| **no rerank (baseline)** | 32 | 0.938 | - | 0.945 | - | 0.924 | - | - |
| bge-reranker-v2-m3 | 32 | 0.875 | -0.062 | 0.910 | -0.036 | 0.910 | -0.014 | tie |
| jina-reranker-v3.5 | 32 | 0.688 | -0.250 | 0.785 | -0.160 | 0.823 | -0.101 | **worse** |
| mxbai-rerank-large-v2 | 32 | 0.844 | -0.094 | 0.881 | -0.064 | 0.874 | -0.050 | tie |
| tencent-yuanbao-reranker-v1.5-2b | 32 | 0.844 | -0.094 | 0.917 | -0.029 | 0.912 | -0.012 | tie |

##### ceb: 32 questions (provisional)

| Method | n | Hit@1 | ΔHit@1 | MRR@10 | ΔMRR@10 | nDCG@10 | ΔnDCG@10 | MRR@10 verdict |
|---|---|---|---|---|---|---|---|---|
| **no rerank (baseline)** | 32 | 0.719 | - | 0.819 | - | 0.836 | - | - |
| bge-reranker-v2-m3 | 32 | 0.562 | -0.156 | 0.651 | -0.168 | 0.680 | -0.157 | **worse** |
| jina-reranker-v3.5 | 32 | 0.594 | -0.125 | 0.681 | -0.137 | 0.729 | -0.108 | **worse** |
| mxbai-rerank-large-v2 | 32 | 0.594 | -0.125 | 0.702 | -0.117 | 0.727 | -0.109 | tie |
| tencent-yuanbao-reranker-v1.5-2b | 32 | 0.625 | -0.094 | 0.741 | -0.078 | 0.783 | -0.053 | tie |

##### ilo: 32 questions (provisional)

| Method | n | Hit@1 | ΔHit@1 | MRR@10 | ΔMRR@10 | nDCG@10 | ΔnDCG@10 | MRR@10 verdict |
|---|---|---|---|---|---|---|---|---|
| **no rerank (baseline)** | 32 | 0.656 | - | 0.714 | - | 0.726 | - | - |
| bge-reranker-v2-m3 | 32 | 0.500 | -0.156 | 0.586 | -0.128 | 0.577 | -0.150 | tie |
| jina-reranker-v3.5 | 32 | 0.656 | +0.000 | 0.692 | -0.022 | 0.702 | -0.024 | tie |
| mxbai-rerank-large-v2 | 32 | 0.625 | -0.031 | 0.702 | -0.012 | 0.716 | -0.010 | tie |
| tencent-yuanbao-reranker-v1.5-2b | 32 | 0.656 | +0.000 | 0.729 | +0.016 | 0.745 | +0.019 | tie |

#### Per use case

##### tracking: 32 questions (provisional)

| Method | n | Hit@1 | ΔHit@1 | MRR@10 | ΔMRR@10 | nDCG@10 | ΔnDCG@10 | MRR@10 verdict |
|---|---|---|---|---|---|---|---|---|
| **no rerank (baseline)** | 32 | 0.844 | - | 0.889 | - | 0.878 | - | - |
| bge-reranker-v2-m3 | 32 | 0.781 | -0.062 | 0.838 | -0.051 | 0.801 | -0.077 | tie |
| jina-reranker-v3.5 | 32 | 0.812 | -0.031 | 0.860 | -0.029 | 0.890 | +0.012 | tie |
| mxbai-rerank-large-v2 | 32 | 0.812 | -0.031 | 0.878 | -0.011 | 0.863 | -0.015 | tie |
| tencent-yuanbao-reranker-v1.5-2b | 32 | 0.688 | -0.156 | 0.764 | -0.125 | 0.785 | -0.093 | **worse** |

##### rates: 32 questions (provisional)

| Method | n | Hit@1 | ΔHit@1 | MRR@10 | ΔMRR@10 | nDCG@10 | ΔnDCG@10 | MRR@10 verdict |
|---|---|---|---|---|---|---|---|---|
| **no rerank (baseline)** | 32 | 0.781 | - | 0.836 | - | 0.847 | - | - |
| bge-reranker-v2-m3 | 32 | 0.625 | -0.156 | 0.697 | -0.139 | 0.748 | -0.099 | **worse** |
| jina-reranker-v3.5 | 32 | 0.781 | +0.000 | 0.821 | -0.015 | 0.836 | -0.011 | tie |
| mxbai-rerank-large-v2 | 32 | 0.812 | +0.031 | 0.857 | +0.021 | 0.874 | +0.028 | tie |
| tencent-yuanbao-reranker-v1.5-2b | 32 | 0.781 | +0.000 | 0.859 | +0.023 | 0.883 | +0.036 | tie |

##### postal-id: 32 questions (provisional)

| Method | n | Hit@1 | ΔHit@1 | MRR@10 | ΔMRR@10 | nDCG@10 | ΔnDCG@10 | MRR@10 verdict |
|---|---|---|---|---|---|---|---|---|
| **no rerank (baseline)** | 32 | 0.812 | - | 0.889 | - | 0.912 | - | - |
| bge-reranker-v2-m3 | 32 | 0.719 | -0.094 | 0.781 | -0.108 | 0.794 | -0.118 | tie |
| jina-reranker-v3.5 | 32 | 0.594 | -0.219 | 0.701 | -0.188 | 0.752 | -0.160 | **worse** |
| mxbai-rerank-large-v2 | 32 | 0.688 | -0.125 | 0.785 | -0.104 | 0.817 | -0.095 | tie |
| tencent-yuanbao-reranker-v1.5-2b | 32 | 0.719 | -0.094 | 0.841 | -0.048 | 0.877 | -0.035 | tie |

##### service-info: 32 questions (provisional)

| Method | n | Hit@1 | ΔHit@1 | MRR@10 | ΔMRR@10 | nDCG@10 | ΔnDCG@10 | MRR@10 verdict |
|---|---|---|---|---|---|---|---|---|
| **no rerank (baseline)** | 32 | 0.812 | - | 0.827 | - | 0.823 | - | - |
| bge-reranker-v2-m3 | 32 | 0.750 | -0.062 | 0.791 | -0.036 | 0.794 | -0.028 | tie |
| jina-reranker-v3.5 | 32 | 0.750 | -0.062 | 0.777 | -0.051 | 0.776 | -0.047 | tie |
| mxbai-rerank-large-v2 | 32 | 0.688 | -0.125 | 0.729 | -0.098 | 0.735 | -0.088 | tie |
| tencent-yuanbao-reranker-v1.5-2b | 32 | 0.781 | -0.031 | 0.823 | -0.004 | 0.820 | -0.003 | tie |

#### Per question→chunk language pair

##### ceb→ceb: 9 questions (provisional)

| Method | n | Hit@1 | ΔHit@1 | MRR@10 | ΔMRR@10 | nDCG@10 | ΔnDCG@10 | MRR@10 verdict |
|---|---|---|---|---|---|---|---|---|
| **no rerank (baseline)** | 9 | 0.556 | - | 0.722 | - | 0.720 | - | - |
| bge-reranker-v2-m3 | 9 | 0.778 | +0.222 | 0.815 | +0.093 | 0.696 | -0.024 | tie |
| jina-reranker-v3.5 | 9 | 0.778 | +0.222 | 0.806 | +0.083 | 0.802 | +0.082 | tie |
| mxbai-rerank-large-v2 | 9 | 0.667 | +0.111 | 0.759 | +0.037 | 0.728 | +0.008 | tie |
| tencent-yuanbao-reranker-v1.5-2b | 9 | 0.556 | +0.000 | 0.685 | -0.037 | 0.714 | -0.006 | tie |

##### ceb→en: 32 questions (provisional)

| Method | n | Hit@1 | ΔHit@1 | MRR@10 | ΔMRR@10 | nDCG@10 | ΔnDCG@10 | MRR@10 verdict |
|---|---|---|---|---|---|---|---|---|
| **no rerank (baseline)** | 32 | 0.719 | - | 0.819 | - | 0.836 | - | - |
| bge-reranker-v2-m3 | 32 | 0.562 | -0.156 | 0.651 | -0.168 | 0.680 | -0.157 | **worse** |
| jina-reranker-v3.5 | 32 | 0.594 | -0.125 | 0.681 | -0.137 | 0.729 | -0.108 | **worse** |
| mxbai-rerank-large-v2 | 32 | 0.594 | -0.125 | 0.702 | -0.117 | 0.727 | -0.109 | tie |
| tencent-yuanbao-reranker-v1.5-2b | 32 | 0.625 | -0.094 | 0.741 | -0.078 | 0.783 | -0.053 | tie |

##### en→en: 32 questions (provisional)

| Method | n | Hit@1 | ΔHit@1 | MRR@10 | ΔMRR@10 | nDCG@10 | ΔnDCG@10 | MRR@10 verdict |
|---|---|---|---|---|---|---|---|---|
| **no rerank (baseline)** | 32 | 0.938 | - | 0.964 | - | 0.973 | - | - |
| bge-reranker-v2-m3 | 32 | 0.938 | +0.000 | 0.961 | -0.003 | 0.971 | -0.002 | tie |
| jina-reranker-v3.5 | 32 | 1.000 | +0.062 | 1.000 | +0.036 | 1.000 | +0.027 | tie |
| mxbai-rerank-large-v2 | 32 | 0.938 | +0.000 | 0.964 | +0.000 | 0.973 | +0.000 | tie |
| tencent-yuanbao-reranker-v1.5-2b | 32 | 0.844 | -0.094 | 0.901 | -0.062 | 0.926 | -0.047 | tie |

##### fil→en: 32 questions (provisional)

| Method | n | Hit@1 | ΔHit@1 | MRR@10 | ΔMRR@10 | nDCG@10 | ΔnDCG@10 | MRR@10 verdict |
|---|---|---|---|---|---|---|---|---|
| **no rerank (baseline)** | 32 | 0.938 | - | 0.945 | - | 0.924 | - | - |
| bge-reranker-v2-m3 | 32 | 0.875 | -0.062 | 0.910 | -0.036 | 0.910 | -0.014 | tie |
| jina-reranker-v3.5 | 32 | 0.688 | -0.250 | 0.785 | -0.160 | 0.823 | -0.101 | **worse** |
| mxbai-rerank-large-v2 | 32 | 0.844 | -0.094 | 0.881 | -0.064 | 0.874 | -0.050 | tie |
| tencent-yuanbao-reranker-v1.5-2b | 32 | 0.844 | -0.094 | 0.917 | -0.029 | 0.912 | -0.012 | tie |

##### fil→fil: 9 questions (provisional)

| Method | n | Hit@1 | ΔHit@1 | MRR@10 | ΔMRR@10 | nDCG@10 | ΔnDCG@10 | MRR@10 verdict |
|---|---|---|---|---|---|---|---|---|
| **no rerank (baseline)** | 9 | 1.000 | - | 1.000 | - | 0.904 | - | - |
| bge-reranker-v2-m3 | 9 | 0.889 | -0.111 | 0.926 | -0.074 | 0.868 | -0.036 | tie |
| jina-reranker-v3.5 | 9 | 0.778 | -0.222 | 0.889 | -0.111 | 0.891 | -0.013 | tie |
| mxbai-rerank-large-v2 | 9 | 1.000 | +0.000 | 1.000 | +0.000 | 0.898 | -0.006 | tie |
| tencent-yuanbao-reranker-v1.5-2b | 9 | 0.889 | -0.111 | 0.944 | -0.056 | 0.866 | -0.038 | tie |

##### ilo→en: 32 questions (provisional)

| Method | n | Hit@1 | ΔHit@1 | MRR@10 | ΔMRR@10 | nDCG@10 | ΔnDCG@10 | MRR@10 verdict |
|---|---|---|---|---|---|---|---|---|
| **no rerank (baseline)** | 32 | 0.656 | - | 0.714 | - | 0.726 | - | - |
| bge-reranker-v2-m3 | 32 | 0.500 | -0.156 | 0.586 | -0.128 | 0.577 | -0.150 | tie |
| jina-reranker-v3.5 | 32 | 0.656 | +0.000 | 0.692 | -0.022 | 0.702 | -0.024 | tie |
| mxbai-rerank-large-v2 | 32 | 0.625 | -0.031 | 0.702 | -0.012 | 0.716 | -0.010 | tie |
| tencent-yuanbao-reranker-v1.5-2b | 32 | 0.656 | +0.000 | 0.729 | +0.016 | 0.745 | +0.019 | tie |

##### ilo→ilo: 9 questions (provisional)

| Method | n | Hit@1 | ΔHit@1 | MRR@10 | ΔMRR@10 | nDCG@10 | ΔnDCG@10 | MRR@10 verdict |
|---|---|---|---|---|---|---|---|---|
| **no rerank (baseline)** | 9 | 0.667 | - | 0.775 | - | 0.764 | - | - |
| bge-reranker-v2-m3 | 9 | 0.778 | +0.111 | 0.856 | +0.080 | 0.693 | -0.072 | tie |
| jina-reranker-v3.5 | 9 | 0.778 | +0.111 | 0.837 | +0.062 | 0.815 | +0.050 | tie |
| mxbai-rerank-large-v2 | 9 | 0.889 | +0.222 | 0.905 | +0.130 | 0.830 | +0.065 | tie |
| tencent-yuanbao-reranker-v1.5-2b | 9 | 0.667 | +0.000 | 0.800 | +0.025 | 0.779 | +0.015 | tie |

#### Where a reranker is clearly worse than no reranking

- **fil** (per language, n=32): jina-reranker-v3.5 lowers MRR@10 from 0.945 to 0.785 (-0.160).
- **ceb** (per language, n=32): bge-reranker-v2-m3 lowers MRR@10 from 0.819 to 0.651 (-0.168).
- **ceb** (per language, n=32): jina-reranker-v3.5 lowers MRR@10 from 0.819 to 0.681 (-0.137).
- **tracking** (per use case, n=32): tencent-yuanbao-reranker-v1.5-2b lowers MRR@10 from 0.889 to 0.764 (-0.125).
- **rates** (per use case, n=32): bge-reranker-v2-m3 lowers MRR@10 from 0.836 to 0.697 (-0.139).
- **postal-id** (per use case, n=32): jina-reranker-v3.5 lowers MRR@10 from 0.889 to 0.701 (-0.188).
- **ceb→en** (per question→chunk language pair, n=32): bge-reranker-v2-m3 lowers MRR@10 from 0.819 to 0.651 (-0.168).
- **ceb→en** (per question→chunk language pair, n=32): jina-reranker-v3.5 lowers MRR@10 from 0.819 to 0.681 (-0.137).
- **fil→en** (per question→chunk language pair, n=32): jina-reranker-v3.5 lowers MRR@10 from 0.945 to 0.785 (-0.160).

#### Ranking by MRR@10 with the baseline, with ties

The first stage without reranking takes part as `no rerank`. A tie means the paired difference from the top entry is within noise.

- **all** (n=128) provisional: no rerank 0.860, tencent-yuanbao-reranker-v1.5-2b 0.822, mxbai-rerank-large-v2 0.812, jina-reranker-v3.5 0.790, bge-reranker-v2-m3 0.777. Not distinguishable from the top (no rerank): tencent-yuanbao-reranker-v1.5-2b, mxbai-rerank-large-v2.
- **en** (n=32) provisional: jina-reranker-v3.5 1.000, mxbai-rerank-large-v2 0.964, no rerank 0.964, bge-reranker-v2-m3 0.961, tencent-yuanbao-reranker-v1.5-2b 0.901. Not distinguishable from the top (jina-reranker-v3.5): mxbai-rerank-large-v2, no rerank, bge-reranker-v2-m3.
- **fil** (n=32) provisional: no rerank 0.945, tencent-yuanbao-reranker-v1.5-2b 0.917, bge-reranker-v2-m3 0.910, mxbai-rerank-large-v2 0.881, jina-reranker-v3.5 0.785. Not distinguishable from the top (no rerank): tencent-yuanbao-reranker-v1.5-2b, bge-reranker-v2-m3, mxbai-rerank-large-v2.
- **ceb** (n=32) provisional: no rerank 0.819, tencent-yuanbao-reranker-v1.5-2b 0.741, mxbai-rerank-large-v2 0.702, jina-reranker-v3.5 0.681, bge-reranker-v2-m3 0.651. Not distinguishable from the top (no rerank): tencent-yuanbao-reranker-v1.5-2b, mxbai-rerank-large-v2.
- **ilo** (n=32) provisional: tencent-yuanbao-reranker-v1.5-2b 0.729, no rerank 0.714, mxbai-rerank-large-v2 0.702, jina-reranker-v3.5 0.692, bge-reranker-v2-m3 0.586. Not distinguishable from the top (tencent-yuanbao-reranker-v1.5-2b): no rerank, mxbai-rerank-large-v2, jina-reranker-v3.5.

### Latency and hardware: `bge-m3-dense:dense`, window 20

Hardware: Tesla T4 (14.6 GiB); torch 2.15.0+cu132, CUDA 13.2; x86_64. One query means one question scored against 20 candidates, with the model already loaded and one warm-up call excluded. GPU times are NOT comparable with the earlier CPU embedding timings. A median above 5 seconds is flagged as slow for interactive chat.

| Reranker | Precision | Queries timed | Median s | p95 s | Peak GPU memory | Flag |
|---|---|---|---|---|---|---|
| bge-reranker-v2-m3 | float32 | 128 | 0.286 | 0.325 | 2.2 GiB | timings read from the score cache (taken on NVIDIA GeForce RTX 4050 Laptop GPU) |
| jina-reranker-v3.5 | float32 | 128 | 0.676 | 0.856 | 2.7 GiB | timings read from the score cache (taken on NVIDIA GeForce RTX 4050 Laptop GPU) |
| mxbai-rerank-large-v2 | float32 | 128 | 3.920 | 4.415 | 6.0 GiB | - |
| tencent-yuanbao-reranker-v1.5-2b | float32 | 128 | 6.765 | 7.742 | 9.9 GiB | **SLOW for interactive chat on this hardware (median over 5 s)** |

Precision is float32 unless a row says otherwise. A half-precision run is a separate, labelled variant, because precision can change scores.

### Run record: `bge-m3-dense:dense`, window 20

- Date: 2026-12-10; Python 3.13.18; k = 5, 10
- Dataset `0.1.0+chunks.2`, hash `dfb284da1d93`, chunk snapshot `0cb8eef92d12`; 128 chunks
- Libraries: numpy 2.5.5, torch 2.15.0, transformers 5.27.0, sentence-transformers 6.3.0, FlagEmbedding 1.4.2, model2vec 0.12.1, openai 2.54.0, huggingface_hub 2.6.0, tokenizers 0.23.3
- Reproducibility tolerance: metrics from a repeat run agree within 0.005 (see `compare-runs`).

| Reranker | Model | Revision | Precision | Input limit | Prompt or instruction | Scores | Cache |
|---|---|---|---|---|---|---|---|
| bge-reranker-v2-m3 | `BAAI/bge-reranker-v2-m3` | `953dc6f6f85a` | float32 | 512 | none | raw logits | miss |
| jina-reranker-v3.5 | `jinaai/jina-reranker-v3.5` | `e8a93f33f0b2` | float32 | model default (card: up to 131K tokens; query 1024, document 8192 per the code) | none | cosine similarity as relevance_score, returned by model.rerank | miss |
| mxbai-rerank-large-v2 | `mixedbread-ai/mxbai-rerank-large-v2` | `ca7e1ee484c3` | float32 | library default | none (model card gives none) | as returned by CrossEncoder.predict | miss |
| tencent-yuanbao-reranker-v1.5-2b | `tencent/Tencent-Yuanbao-Reranker-v1.5-2B` | `424f968518e5` | float32 | none set (card gives none) | <\|im_start\|>system\nJudge whether the Document meets the requirements based on the Query and the Instruct provided. Note that the answer can only be "yes" or "no".<\|im_end\|>\n<\|im_start\|>user\n: Given a web search query, retrieve relevant passages that answer the query\n: {query}\n: {document}<\|im_end\|>\n<\|im_start\|>assistant\n\n\n\n\n | logit(yes) - logit(no); sigmoid not applied | miss |

## Reranking against the first stage (`bge-m3-dense+sparse:dense`, window 20)

First stage `bge-m3-dense+sparse:dense`, candidate window 20, 128 questions (provisional). The baseline is the same first stage without reranking; every reranker received identical candidates. Δ is reranker minus baseline.

| Method | Hit@1 | ΔHit@1 | MRR@10 | ΔMRR@10 | nDCG@10 | ΔnDCG@10 | Hit@10 | ΔHit@10 |
|---|---|---|---|---|---|---|---|---|
| **no rerank (baseline)** | 0.805 | - | 0.855 | - | 0.854 | - | 0.953 | - |
| bge-reranker-v2-m3 | 0.711 | -0.094 | 0.771 | -0.084 | 0.775 | -0.079 | 0.922 | -0.031 |
| bge-reranker-v2-m3 + first stage, first-stage weight 0.25 | 0.734 | -0.070 | 0.797 | -0.058 | 0.797 | -0.057 | 0.930 | -0.023 |
| bge-reranker-v2-m3 + first stage, first-stage weight 0.5 | 0.789 | -0.016 | 0.839 | -0.016 | 0.836 | -0.018 | 0.938 | -0.016 |
| bge-reranker-v2-m3 + first stage, first-stage weight 0.75 | 0.797 | -0.008 | 0.849 | -0.006 | 0.848 | -0.006 | 0.945 | -0.008 |
| jina-reranker-v3.5 | 0.734 | -0.070 | 0.787 | -0.068 | 0.806 | -0.048 | 0.922 | -0.031 |
| jina-reranker-v3.5 + first stage, first-stage weight 0.25 | 0.750 | -0.055 | 0.808 | -0.047 | 0.826 | -0.028 | 0.938 | -0.016 |
| jina-reranker-v3.5 + first stage, first-stage weight 0.5 | 0.797 | -0.008 | 0.844 | -0.011 | 0.848 | -0.007 | 0.953 | +0.000 |
| jina-reranker-v3.5 + first stage, first-stage weight 0.75 | 0.828 | +0.023 | 0.866 | +0.011 | 0.864 | +0.010 | 0.953 | +0.000 |
| mxbai-rerank-large-v2 | 0.750 | -0.055 | 0.814 | -0.041 | 0.822 | -0.032 | 0.938 | -0.016 |
| mxbai-rerank-large-v2 + first stage, first-stage weight 0.25 | 0.766 | -0.039 | 0.830 | -0.025 | 0.837 | -0.017 | 0.938 | -0.016 |
| mxbai-rerank-large-v2 + first stage, first-stage weight 0.5 | 0.805 | +0.000 | 0.860 | +0.004 | 0.866 | +0.011 | 0.969 | +0.016 |
| mxbai-rerank-large-v2 + first stage, first-stage weight 0.75 | 0.812 | +0.008 | 0.862 | +0.007 | 0.861 | +0.007 | 0.953 | +0.000 |
| tencent-yuanbao-reranker-v1.5-2b | 0.727 | -0.078 | 0.817 | -0.038 | 0.837 | -0.017 | 0.961 | +0.008 |
| tencent-yuanbao-reranker-v1.5-2b + first stage, first-stage weight 0.25 | 0.766 | -0.039 | 0.841 | -0.014 | 0.854 | +0.000 | 0.961 | +0.008 |
| tencent-yuanbao-reranker-v1.5-2b + first stage, first-stage weight 0.5 | 0.812 | +0.008 | 0.875 | +0.020 | 0.879 | +0.025 | 0.969 | +0.016 |
| tencent-yuanbao-reranker-v1.5-2b + first stage, first-stage weight 0.75 | 0.836 | +0.031 | 0.880 | +0.025 | 0.874 | +0.020 | 0.953 | +0.000 |

The `+ first stage` rows blend ranks instead of replacing the order: each candidate scores w/(60+first-stage rank) + (1-w)/(60+reranker rank), where w is the first-stage weight and 60 is the repo's RRF constant. Only ranks are used, so the reranker's score scale does not matter. They are an extra experiment; the plain reranker rows are what the repo does today (replace the order). Per-slice tables, calibration and latency use the plain rows only.

### Rerankers: licences, hosting and code execution

| Reranker | Status | Licence | Licence text | Runs | Remote code | Input limit | Notes |
|---|---|---|---|---|---|---|---|
| bge-reranker-v2-m3 | evaluated | Apache-2.0 | taken from the model card, licence file not read | local | no | 512 | - |
| jina-reranker-v3.5 | evaluated | CC-BY-NC-4.0 (non-commercial) | taken from the model card, licence file not read | local | yes (`trust_remote_code`) | not set | **NON-COMMERCIAL licence: not usable for a paid contract without PHLPost's acceptance**; runs code from the model repository; reviewed commit `e8a93f33f0b2` |
| mxbai-rerank-large-v2 | evaluated | Apache-2.0 | taken from the model card, licence file not read | local | no | not set | - |
| tencent-yuanbao-reranker-v1.5-2b | evaluated | Apache-2.0 per the LICENSE file (the model card metadata names a custom licence id) | reviewed: LICENSE file read 2026-12-10: the model is Apache-2.0 (full text included), with the Qwen3-4B base (Apache-2.0, modified by Tencent) under its own terms and stated to add no further restrictions. No territory, user-count, revenue or field-of-use limit found; Apache-2.0 conditions apply (give recipients the licence, keep notices, mark changes). The card metadata names a custom licence id, but the file text is plain Apache-2.0. Not legal advice. | local | no | not set | - |

### Score calibration against the repo's Confidence

128 questions (provisional). The repo uses the top rerank score as Confidence: used as is when it lies in 0 to 1, otherwise passed through a sigmoid, and the chat is handed to a person when Confidence is below the threshold (default 0.7). A top result is *correct* when the first-ranked chunk is an expected one. Only the retrieval part of Confidence is modelled; the repo also multiplies by groundedness, so real Confidence is never higher than shown here.

**This section is advice, not a change.** The suggested ranges are starting points for a later change to the PHLPost repository. Adopting any threshold, or a different score mapping, needs that separate change and a new baseline for the repo's evaluation gate. Nothing in the PHLPost repository, its settings or its default threshold of 0.7 was changed by this evaluation.

#### bge-reranker-v2-m3

> **Mapping flag: raw top scores straddle 0 to 1.** 15 of 128 top scores lie inside 0 to 1 and are used as is; the other 113 go through a sigmoid. The same model's scores are therefore mapped two different ways, so Confidence is not a smooth function of the score. Fix the mapping in the same repo change as the threshold.

| Top score | n | min | p25 | median | p75 | max | mean | std |
|---|---|---|---|---|---|---|---|---|
| raw, all questions | 128 | -6.127 | -1.830 | 0.460 | 3.301 | 6.590 | 0.602 | 3.225 |
| raw, top result correct | 91 | -4.556 | -0.885 | 2.139 | 4.013 | 6.590 | 1.488 | 2.971 |
| raw, top result wrong | 37 | -6.127 | -3.524 | -1.783 | 0.031 | 5.289 | -1.577 | 2.756 |
| after repo mapping, all questions | 128 | 0.002 | 0.133 | 0.470 | 0.964 | 0.999 | 0.532 | 0.409 |
| after repo mapping, top result correct | 91 | 0.010 | 0.224 | 0.895 | 0.982 | 0.999 | 0.641 | 0.387 |
| after repo mapping, top result wrong | 37 | 0.002 | 0.029 | 0.142 | 0.246 | 0.995 | 0.263 | 0.329 |

Separation of correct from wrong top results (AUC of the raw score, 0.5 = none, 1 = perfect, independent of the score scale): **0.771**.

| Threshold | Correct top results below it (answered "not sure") | Wrong top results at or above it (let through) |
|---|---|---|
| 0.10 | 14 of 91 (15.4%) | 21 of 37 (56.8%) |
| 0.20 | 22 of 91 (24.2%) | 12 of 37 (32.4%) |
| 0.30 | 29 of 91 (31.9%) | 9 of 37 (24.3%) |
| 0.40 | 34 of 91 (37.4%) | 9 of 37 (24.3%) |
| 0.50 | 35 of 91 (38.5%) | 7 of 37 (18.9%) |
| 0.60 | 36 of 91 (39.6%) | 7 of 37 (18.9%) |
| 0.70 **(default)** | 37 of 91 (40.7%) | 7 of 37 (18.9%) |
| 0.80 | 39 of 91 (42.9%) | 6 of 37 (16.2%) |
| 0.90 | 47 of 91 (51.6%) | 4 of 37 (10.8%) |
| 0.95 | 56 of 91 (61.5%) | 3 of 37 (8.1%) |

Suggested threshold range: **0.15 to 0.18**, the values on a 0.01 grid where at most 20% of correct top results fall below it and at most 50% of wrong ones are let through. Those two limits are judgement calls, not findings; with few wrong top results the range is coarse.

#### jina-reranker-v3.5

> **Mapping flag: raw top scores straddle 0 to 1.** 127 of 128 top scores lie inside 0 to 1 and are used as is; the other 1 go through a sigmoid. The same model's scores are therefore mapped two different ways, so Confidence is not a smooth function of the score. Fix the mapping in the same repo change as the threshold.

| Top score | n | min | p25 | median | p75 | max | mean | std |
|---|---|---|---|---|---|---|---|---|
| raw, all questions | 128 | -0.024 | 0.264 | 0.408 | 0.535 | 0.687 | 0.396 | 0.163 |
| raw, top result correct | 94 | 0.112 | 0.360 | 0.442 | 0.562 | 0.687 | 0.442 | 0.144 |
| raw, top result wrong | 34 | -0.024 | 0.161 | 0.242 | 0.377 | 0.554 | 0.268 | 0.140 |
| after repo mapping, all questions | 128 | 0.071 | 0.278 | 0.409 | 0.535 | 0.687 | 0.400 | 0.158 |
| after repo mapping, top result correct | 94 | 0.112 | 0.360 | 0.442 | 0.562 | 0.687 | 0.442 | 0.144 |
| after repo mapping, top result wrong | 34 | 0.071 | 0.162 | 0.262 | 0.386 | 0.554 | 0.283 | 0.135 |

Separation of correct from wrong top results (AUC of the raw score, 0.5 = none, 1 = perfect, independent of the score scale): **0.803**.

| Threshold | Correct top results below it (answered "not sure") | Wrong top results at or above it (let through) |
|---|---|---|
| 0.10 | 0 of 94 (0.0%) | 31 of 34 (91.2%) |
| 0.20 | 9 of 94 (9.6%) | 22 of 34 (64.7%) |
| 0.30 | 16 of 94 (17.0%) | 16 of 34 (47.1%) |
| 0.40 | 32 of 94 (34.0%) | 8 of 34 (23.5%) |
| 0.50 | 59 of 94 (62.8%) | 2 of 34 (5.9%) |
| 0.60 | 80 of 94 (85.1%) | 0 of 34 (0.0%) |
| 0.70 **(default)** | 94 of 94 (100.0%) | 0 of 34 (0.0%) |
| 0.80 | 94 of 94 (100.0%) | 0 of 34 (0.0%) |
| 0.90 | 94 of 94 (100.0%) | 0 of 34 (0.0%) |
| 0.95 | 94 of 94 (100.0%) | 0 of 34 (0.0%) |

Suggested threshold range: **0.25 to 0.32**, the values on a 0.01 grid where at most 20% of correct top results fall below it and at most 50% of wrong ones are let through. Those two limits are judgement calls, not findings; with few wrong top results the range is coarse.

#### mxbai-rerank-large-v2

All raw top scores lie inside 0 to 1, so the repo uses them as is (no sigmoid).

| Top score | n | min | p25 | median | p75 | max | mean | std |
|---|---|---|---|---|---|---|---|---|
| raw, all questions | 128 | 0.724 | 0.999 | 1.000 | 1.000 | 1.000 | 0.992 | 0.038 |
| raw, top result correct | 96 | 0.724 | 1.000 | 1.000 | 1.000 | 1.000 | 0.994 | 0.036 |
| raw, top result wrong | 32 | 0.803 | 0.996 | 0.999 | 1.000 | 1.000 | 0.986 | 0.042 |
| after repo mapping, all questions | 128 | 0.724 | 0.999 | 1.000 | 1.000 | 1.000 | 0.992 | 0.038 |
| after repo mapping, top result correct | 96 | 0.724 | 1.000 | 1.000 | 1.000 | 1.000 | 0.994 | 0.036 |
| after repo mapping, top result wrong | 32 | 0.803 | 0.996 | 0.999 | 1.000 | 1.000 | 0.986 | 0.042 |

Separation of correct from wrong top results (AUC of the raw score, 0.5 = none, 1 = perfect, independent of the score scale): **0.767**.

| Threshold | Correct top results below it (answered "not sure") | Wrong top results at or above it (let through) |
|---|---|---|
| 0.10 | 0 of 96 (0.0%) | 32 of 32 (100.0%) |
| 0.20 | 0 of 96 (0.0%) | 32 of 32 (100.0%) |
| 0.30 | 0 of 96 (0.0%) | 32 of 32 (100.0%) |
| 0.40 | 0 of 96 (0.0%) | 32 of 32 (100.0%) |
| 0.50 | 0 of 96 (0.0%) | 32 of 32 (100.0%) |
| 0.60 | 0 of 96 (0.0%) | 32 of 32 (100.0%) |
| 0.70 **(default)** | 0 of 96 (0.0%) | 32 of 32 (100.0%) |
| 0.80 | 2 of 96 (2.1%) | 32 of 32 (100.0%) |
| 0.90 | 2 of 96 (2.1%) | 30 of 32 (93.8%) |
| 0.95 | 2 of 96 (2.1%) | 30 of 32 (93.8%) |

Suggested threshold range: **none**. no threshold keeps correct answers and stops wrong ones at the stated limits: the scores do not separate them well enough.

#### tencent-yuanbao-reranker-v1.5-2b

> **Mapping flag: raw top scores straddle 0 to 1.** 6 of 128 top scores lie inside 0 to 1 and are used as is; the other 122 go through a sigmoid. The same model's scores are therefore mapped two different ways, so Confidence is not a smooth function of the score. Fix the mapping in the same repo change as the threshold.

| Top score | n | min | p25 | median | p75 | max | mean | std |
|---|---|---|---|---|---|---|---|---|
| raw, all questions | 128 | -6.257 | 3.230 | 5.435 | 6.521 | 9.385 | 4.537 | 2.846 |
| raw, top result correct | 93 | -5.398 | 4.254 | 5.633 | 6.708 | 9.385 | 5.090 | 2.470 |
| raw, top result wrong | 35 | -6.257 | 1.046 | 3.599 | 5.651 | 7.896 | 3.069 | 3.231 |
| after repo mapping, all questions | 128 | 0.002 | 0.964 | 0.996 | 0.999 | 1.000 | 0.894 | 0.237 |
| after repo mapping, top result correct | 93 | 0.005 | 0.986 | 0.996 | 0.999 | 1.000 | 0.930 | 0.184 |
| after repo mapping, top result wrong | 35 | 0.002 | 0.772 | 0.976 | 0.996 | 1.000 | 0.798 | 0.321 |

Separation of correct from wrong top results (AUC of the raw score, 0.5 = none, 1 = perfect, independent of the score scale): **0.695**.

| Threshold | Correct top results below it (answered "not sure") | Wrong top results at or above it (let through) |
|---|---|---|
| 0.10 | 1 of 93 (1.1%) | 33 of 35 (94.3%) |
| 0.20 | 1 of 93 (1.1%) | 31 of 35 (88.6%) |
| 0.30 | 2 of 93 (2.2%) | 29 of 35 (82.9%) |
| 0.40 | 3 of 93 (3.2%) | 28 of 35 (80.0%) |
| 0.50 | 8 of 93 (8.6%) | 28 of 35 (80.0%) |
| 0.60 | 8 of 93 (8.6%) | 28 of 35 (80.0%) |
| 0.70 **(default)** | 9 of 93 (9.7%) | 28 of 35 (80.0%) |
| 0.80 | 9 of 93 (9.7%) | 24 of 35 (68.6%) |
| 0.90 | 11 of 93 (11.8%) | 24 of 35 (68.6%) |
| 0.95 | 15 of 93 (16.1%) | 22 of 35 (62.9%) |

Suggested threshold range: **none**. no threshold keeps correct answers and stops wrong ones at the stated limits: the scores do not separate them well enough.

### Reranking by slice: `bge-m3-dense+sparse:dense`, window 20

Δ is reranker minus baseline (the same first stage without reranking). The verdict compares MRR@10 per question: *tie* means the difference is within the noise of the question count, *better* or *worse* means it is not. Per-language rows are provisional while their questions are unreviewed.

#### Per language

##### en: 32 questions (provisional)

| Method | n | Hit@1 | ΔHit@1 | MRR@10 | ΔMRR@10 | nDCG@10 | ΔnDCG@10 | MRR@10 verdict |
|---|---|---|---|---|---|---|---|---|
| **no rerank (baseline)** | 32 | 0.969 | - | 0.977 | - | 0.982 | - | - |
| bge-reranker-v2-m3 | 32 | 0.938 | -0.031 | 0.961 | -0.016 | 0.971 | -0.012 | tie |
| jina-reranker-v3.5 | 32 | 1.000 | +0.031 | 1.000 | +0.023 | 1.000 | +0.018 | tie |
| mxbai-rerank-large-v2 | 32 | 0.938 | -0.031 | 0.964 | -0.013 | 0.973 | -0.009 | tie |
| tencent-yuanbao-reranker-v1.5-2b | 32 | 0.844 | -0.125 | 0.901 | -0.076 | 0.926 | -0.056 | tie |

##### fil: 32 questions (provisional)

| Method | n | Hit@1 | ΔHit@1 | MRR@10 | ΔMRR@10 | nDCG@10 | ΔnDCG@10 | MRR@10 verdict |
|---|---|---|---|---|---|---|---|---|
| **no rerank (baseline)** | 32 | 0.875 | - | 0.906 | - | 0.890 | - | - |
| bge-reranker-v2-m3 | 32 | 0.875 | +0.000 | 0.906 | +0.000 | 0.900 | +0.010 | tie |
| jina-reranker-v3.5 | 32 | 0.719 | -0.156 | 0.803 | -0.103 | 0.818 | -0.073 | **worse** |
| mxbai-rerank-large-v2 | 32 | 0.844 | -0.031 | 0.880 | -0.027 | 0.872 | -0.018 | tie |
| tencent-yuanbao-reranker-v1.5-2b | 32 | 0.844 | -0.031 | 0.917 | +0.010 | 0.912 | +0.022 | tie |

##### ceb: 32 questions (provisional)

| Method | n | Hit@1 | ΔHit@1 | MRR@10 | ΔMRR@10 | nDCG@10 | ΔnDCG@10 | MRR@10 verdict |
|---|---|---|---|---|---|---|---|---|
| **no rerank (baseline)** | 32 | 0.719 | - | 0.815 | - | 0.823 | - | - |
| bge-reranker-v2-m3 | 32 | 0.562 | -0.156 | 0.649 | -0.166 | 0.666 | -0.157 | **worse** |
| jina-reranker-v3.5 | 32 | 0.625 | -0.094 | 0.693 | -0.122 | 0.730 | -0.093 | **worse** |
| mxbai-rerank-large-v2 | 32 | 0.625 | -0.094 | 0.728 | -0.087 | 0.742 | -0.081 | tie |
| tencent-yuanbao-reranker-v1.5-2b | 32 | 0.594 | -0.125 | 0.738 | -0.077 | 0.777 | -0.045 | tie |

##### ilo: 32 questions (provisional)

| Method | n | Hit@1 | ΔHit@1 | MRR@10 | ΔMRR@10 | nDCG@10 | ΔnDCG@10 | MRR@10 verdict |
|---|---|---|---|---|---|---|---|---|
| **no rerank (baseline)** | 32 | 0.656 | - | 0.723 | - | 0.722 | - | - |
| bge-reranker-v2-m3 | 32 | 0.469 | -0.188 | 0.568 | -0.155 | 0.562 | -0.159 | **worse** |
| jina-reranker-v3.5 | 32 | 0.594 | -0.062 | 0.651 | -0.072 | 0.678 | -0.044 | tie |
| mxbai-rerank-large-v2 | 32 | 0.594 | -0.062 | 0.685 | -0.038 | 0.702 | -0.019 | tie |
| tencent-yuanbao-reranker-v1.5-2b | 32 | 0.625 | -0.031 | 0.712 | -0.012 | 0.733 | +0.012 | tie |

#### Per use case

##### tracking: 32 questions (provisional)

| Method | n | Hit@1 | ΔHit@1 | MRR@10 | ΔMRR@10 | nDCG@10 | ΔnDCG@10 | MRR@10 verdict |
|---|---|---|---|---|---|---|---|---|
| **no rerank (baseline)** | 32 | 0.844 | - | 0.886 | - | 0.868 | - | - |
| bge-reranker-v2-m3 | 32 | 0.781 | -0.062 | 0.836 | -0.050 | 0.794 | -0.074 | tie |
| jina-reranker-v3.5 | 32 | 0.750 | -0.094 | 0.824 | -0.062 | 0.847 | -0.021 | **worse** |
| mxbai-rerank-large-v2 | 32 | 0.781 | -0.062 | 0.857 | -0.030 | 0.846 | -0.022 | tie |
| tencent-yuanbao-reranker-v1.5-2b | 32 | 0.688 | -0.156 | 0.761 | -0.125 | 0.780 | -0.088 | **worse** |

##### rates: 32 questions (provisional)

| Method | n | Hit@1 | ΔHit@1 | MRR@10 | ΔMRR@10 | nDCG@10 | ΔnDCG@10 | MRR@10 verdict |
|---|---|---|---|---|---|---|---|---|
| **no rerank (baseline)** | 32 | 0.719 | - | 0.785 | - | 0.808 | - | - |
| bge-reranker-v2-m3 | 32 | 0.594 | -0.125 | 0.663 | -0.122 | 0.708 | -0.100 | **worse** |
| jina-reranker-v3.5 | 32 | 0.781 | +0.062 | 0.809 | +0.024 | 0.828 | +0.020 | tie |
| mxbai-rerank-large-v2 | 32 | 0.812 | +0.094 | 0.857 | +0.072 | 0.874 | +0.067 | tie |
| tencent-yuanbao-reranker-v1.5-2b | 32 | 0.719 | +0.000 | 0.828 | +0.043 | 0.860 | +0.053 | tie |

##### postal-id: 32 questions (provisional)

| Method | n | Hit@1 | ΔHit@1 | MRR@10 | ΔMRR@10 | nDCG@10 | ΔnDCG@10 | MRR@10 verdict |
|---|---|---|---|---|---|---|---|---|
| **no rerank (baseline)** | 32 | 0.875 | - | 0.919 | - | 0.921 | - | - |
| bge-reranker-v2-m3 | 32 | 0.719 | -0.156 | 0.781 | -0.138 | 0.793 | -0.128 | **worse** |
| jina-reranker-v3.5 | 32 | 0.656 | -0.219 | 0.727 | -0.192 | 0.762 | -0.159 | **worse** |
| mxbai-rerank-large-v2 | 32 | 0.688 | -0.188 | 0.783 | -0.136 | 0.815 | -0.106 | **worse** |
| tencent-yuanbao-reranker-v1.5-2b | 32 | 0.719 | -0.156 | 0.840 | -0.079 | 0.876 | -0.045 | tie |

##### service-info: 32 questions (provisional)

| Method | n | Hit@1 | ΔHit@1 | MRR@10 | ΔMRR@10 | nDCG@10 | ΔnDCG@10 | MRR@10 verdict |
|---|---|---|---|---|---|---|---|---|
| **no rerank (baseline)** | 32 | 0.781 | - | 0.831 | - | 0.820 | - | - |
| bge-reranker-v2-m3 | 32 | 0.750 | -0.031 | 0.804 | -0.027 | 0.804 | -0.016 | tie |
| jina-reranker-v3.5 | 32 | 0.750 | -0.031 | 0.787 | -0.043 | 0.788 | -0.032 | tie |
| mxbai-rerank-large-v2 | 32 | 0.719 | -0.062 | 0.760 | -0.071 | 0.754 | -0.066 | tie |
| tencent-yuanbao-reranker-v1.5-2b | 32 | 0.781 | +0.000 | 0.839 | +0.008 | 0.832 | +0.012 | tie |

#### Per question→chunk language pair

##### ceb→ceb: 9 questions (provisional)

| Method | n | Hit@1 | ΔHit@1 | MRR@10 | ΔMRR@10 | nDCG@10 | ΔnDCG@10 | MRR@10 verdict |
|---|---|---|---|---|---|---|---|---|
| **no rerank (baseline)** | 9 | 0.778 | - | 0.889 | - | 0.810 | - | - |
| bge-reranker-v2-m3 | 9 | 0.889 | +0.111 | 0.926 | +0.037 | 0.764 | -0.046 | tie |
| jina-reranker-v3.5 | 9 | 0.889 | +0.111 | 0.917 | +0.028 | 0.865 | +0.056 | tie |
| mxbai-rerank-large-v2 | 9 | 0.778 | +0.000 | 0.870 | -0.019 | 0.796 | -0.014 | tie |
| tencent-yuanbao-reranker-v1.5-2b | 9 | 0.667 | -0.111 | 0.796 | -0.093 | 0.783 | -0.027 | tie |

##### ceb→en: 32 questions (provisional)

| Method | n | Hit@1 | ΔHit@1 | MRR@10 | ΔMRR@10 | nDCG@10 | ΔnDCG@10 | MRR@10 verdict |
|---|---|---|---|---|---|---|---|---|
| **no rerank (baseline)** | 32 | 0.719 | - | 0.815 | - | 0.823 | - | - |
| bge-reranker-v2-m3 | 32 | 0.562 | -0.156 | 0.649 | -0.166 | 0.666 | -0.157 | **worse** |
| jina-reranker-v3.5 | 32 | 0.625 | -0.094 | 0.693 | -0.122 | 0.730 | -0.093 | **worse** |
| mxbai-rerank-large-v2 | 32 | 0.625 | -0.094 | 0.728 | -0.087 | 0.742 | -0.081 | tie |
| tencent-yuanbao-reranker-v1.5-2b | 32 | 0.594 | -0.125 | 0.738 | -0.077 | 0.777 | -0.045 | tie |

##### en→en: 32 questions (provisional)

| Method | n | Hit@1 | ΔHit@1 | MRR@10 | ΔMRR@10 | nDCG@10 | ΔnDCG@10 | MRR@10 verdict |
|---|---|---|---|---|---|---|---|---|
| **no rerank (baseline)** | 32 | 0.969 | - | 0.977 | - | 0.982 | - | - |
| bge-reranker-v2-m3 | 32 | 0.938 | -0.031 | 0.961 | -0.016 | 0.971 | -0.012 | tie |
| jina-reranker-v3.5 | 32 | 1.000 | +0.031 | 1.000 | +0.023 | 1.000 | +0.018 | tie |
| mxbai-rerank-large-v2 | 32 | 0.938 | -0.031 | 0.964 | -0.013 | 0.973 | -0.009 | tie |
| tencent-yuanbao-reranker-v1.5-2b | 32 | 0.844 | -0.125 | 0.901 | -0.076 | 0.926 | -0.056 | tie |

##### fil→en: 32 questions (provisional)

| Method | n | Hit@1 | ΔHit@1 | MRR@10 | ΔMRR@10 | nDCG@10 | ΔnDCG@10 | MRR@10 verdict |
|---|---|---|---|---|---|---|---|---|
| **no rerank (baseline)** | 32 | 0.875 | - | 0.906 | - | 0.890 | - | - |
| bge-reranker-v2-m3 | 32 | 0.875 | +0.000 | 0.906 | +0.000 | 0.900 | +0.010 | tie |
| jina-reranker-v3.5 | 32 | 0.719 | -0.156 | 0.803 | -0.103 | 0.818 | -0.073 | **worse** |
| mxbai-rerank-large-v2 | 32 | 0.844 | -0.031 | 0.880 | -0.027 | 0.872 | -0.018 | tie |
| tencent-yuanbao-reranker-v1.5-2b | 32 | 0.844 | -0.031 | 0.917 | +0.010 | 0.912 | +0.022 | tie |

##### fil→fil: 9 questions (provisional)

| Method | n | Hit@1 | ΔHit@1 | MRR@10 | ΔMRR@10 | nDCG@10 | ΔnDCG@10 | MRR@10 verdict |
|---|---|---|---|---|---|---|---|---|
| **no rerank (baseline)** | 9 | 1.000 | - | 1.000 | - | 0.889 | - | - |
| bge-reranker-v2-m3 | 9 | 0.889 | -0.111 | 0.926 | -0.074 | 0.868 | -0.021 | tie |
| jina-reranker-v3.5 | 9 | 0.889 | -0.111 | 0.944 | -0.056 | 0.891 | +0.002 | tie |
| mxbai-rerank-large-v2 | 9 | 1.000 | +0.000 | 1.000 | +0.000 | 0.898 | +0.009 | tie |
| tencent-yuanbao-reranker-v1.5-2b | 9 | 0.889 | -0.111 | 0.944 | -0.056 | 0.866 | -0.023 | tie |

##### ilo→en: 32 questions (provisional)

| Method | n | Hit@1 | ΔHit@1 | MRR@10 | ΔMRR@10 | nDCG@10 | ΔnDCG@10 | MRR@10 verdict |
|---|---|---|---|---|---|---|---|---|
| **no rerank (baseline)** | 32 | 0.656 | - | 0.723 | - | 0.722 | - | - |
| bge-reranker-v2-m3 | 32 | 0.469 | -0.188 | 0.568 | -0.155 | 0.562 | -0.159 | **worse** |
| jina-reranker-v3.5 | 32 | 0.594 | -0.062 | 0.651 | -0.072 | 0.678 | -0.044 | tie |
| mxbai-rerank-large-v2 | 32 | 0.594 | -0.062 | 0.685 | -0.038 | 0.702 | -0.019 | tie |
| tencent-yuanbao-reranker-v1.5-2b | 32 | 0.625 | -0.031 | 0.712 | -0.012 | 0.733 | +0.012 | tie |

##### ilo→ilo: 9 questions (provisional)

| Method | n | Hit@1 | ΔHit@1 | MRR@10 | ΔMRR@10 | nDCG@10 | ΔnDCG@10 | MRR@10 verdict |
|---|---|---|---|---|---|---|---|---|
| **no rerank (baseline)** | 9 | 0.889 | - | 0.926 | - | 0.809 | - | - |
| bge-reranker-v2-m3 | 9 | 0.667 | -0.222 | 0.800 | -0.126 | 0.648 | -0.161 | **worse** |
| jina-reranker-v3.5 | 9 | 0.667 | -0.222 | 0.754 | -0.172 | 0.773 | -0.036 | tie |
| mxbai-rerank-large-v2 | 9 | 0.889 | +0.000 | 0.901 | -0.025 | 0.824 | +0.015 | tie |
| tencent-yuanbao-reranker-v1.5-2b | 9 | 0.556 | -0.333 | 0.744 | -0.181 | 0.745 | -0.064 | **worse** |

#### Where a reranker is clearly worse than no reranking

- **fil** (per language, n=32): jina-reranker-v3.5 lowers MRR@10 from 0.906 to 0.803 (-0.103).
- **ceb** (per language, n=32): bge-reranker-v2-m3 lowers MRR@10 from 0.815 to 0.649 (-0.166).
- **ceb** (per language, n=32): jina-reranker-v3.5 lowers MRR@10 from 0.815 to 0.693 (-0.122).
- **ilo** (per language, n=32): bge-reranker-v2-m3 lowers MRR@10 from 0.723 to 0.568 (-0.155).
- **tracking** (per use case, n=32): jina-reranker-v3.5 lowers MRR@10 from 0.886 to 0.824 (-0.062).
- **tracking** (per use case, n=32): tencent-yuanbao-reranker-v1.5-2b lowers MRR@10 from 0.886 to 0.761 (-0.125).
- **rates** (per use case, n=32): bge-reranker-v2-m3 lowers MRR@10 from 0.785 to 0.663 (-0.122).
- **postal-id** (per use case, n=32): bge-reranker-v2-m3 lowers MRR@10 from 0.919 to 0.781 (-0.138).
- **postal-id** (per use case, n=32): jina-reranker-v3.5 lowers MRR@10 from 0.919 to 0.727 (-0.192).
- **postal-id** (per use case, n=32): mxbai-rerank-large-v2 lowers MRR@10 from 0.919 to 0.783 (-0.136).
- **ceb→en** (per question→chunk language pair, n=32): bge-reranker-v2-m3 lowers MRR@10 from 0.815 to 0.649 (-0.166).
- **ceb→en** (per question→chunk language pair, n=32): jina-reranker-v3.5 lowers MRR@10 from 0.815 to 0.693 (-0.122).
- **fil→en** (per question→chunk language pair, n=32): jina-reranker-v3.5 lowers MRR@10 from 0.906 to 0.803 (-0.103).
- **ilo→en** (per question→chunk language pair, n=32): bge-reranker-v2-m3 lowers MRR@10 from 0.723 to 0.568 (-0.155).
- **ilo→ilo** (per question→chunk language pair, n=9): bge-reranker-v2-m3 lowers MRR@10 from 0.926 to 0.800 (-0.126).
- **ilo→ilo** (per question→chunk language pair, n=9): tencent-yuanbao-reranker-v1.5-2b lowers MRR@10 from 0.926 to 0.744 (-0.181).

#### Ranking by MRR@10 with the baseline, with ties

The first stage without reranking takes part as `no rerank`. A tie means the paired difference from the top entry is within noise.

- **all** (n=128) provisional: no rerank 0.855, tencent-yuanbao-reranker-v1.5-2b 0.817, mxbai-rerank-large-v2 0.814, jina-reranker-v3.5 0.787, bge-reranker-v2-m3 0.771. Not distinguishable from the top (no rerank): tencent-yuanbao-reranker-v1.5-2b, mxbai-rerank-large-v2.
- **en** (n=32) provisional: jina-reranker-v3.5 1.000, no rerank 0.977, mxbai-rerank-large-v2 0.964, bge-reranker-v2-m3 0.961, tencent-yuanbao-reranker-v1.5-2b 0.901. Not distinguishable from the top (jina-reranker-v3.5): no rerank, mxbai-rerank-large-v2, bge-reranker-v2-m3.
- **fil** (n=32) provisional: tencent-yuanbao-reranker-v1.5-2b 0.917, bge-reranker-v2-m3 0.906, no rerank 0.906, mxbai-rerank-large-v2 0.880, jina-reranker-v3.5 0.803. Not distinguishable from the top (tencent-yuanbao-reranker-v1.5-2b): bge-reranker-v2-m3, no rerank, mxbai-rerank-large-v2.
- **ceb** (n=32) provisional: no rerank 0.815, tencent-yuanbao-reranker-v1.5-2b 0.738, mxbai-rerank-large-v2 0.728, jina-reranker-v3.5 0.693, bge-reranker-v2-m3 0.649. Not distinguishable from the top (no rerank): tencent-yuanbao-reranker-v1.5-2b, mxbai-rerank-large-v2.
- **ilo** (n=32) provisional: no rerank 0.723, tencent-yuanbao-reranker-v1.5-2b 0.712, mxbai-rerank-large-v2 0.685, jina-reranker-v3.5 0.651, bge-reranker-v2-m3 0.568. Not distinguishable from the top (no rerank): tencent-yuanbao-reranker-v1.5-2b, mxbai-rerank-large-v2, jina-reranker-v3.5.

### Latency and hardware: `bge-m3-dense+sparse:dense`, window 20

Hardware: Tesla T4 (14.6 GiB); torch 2.15.0+cu132, CUDA 13.2; x86_64. One query means one question scored against 20 candidates, with the model already loaded and one warm-up call excluded. GPU times are NOT comparable with the earlier CPU embedding timings. A median above 5 seconds is flagged as slow for interactive chat.

| Reranker | Precision | Queries timed | Median s | p95 s | Peak GPU memory | Flag |
|---|---|---|---|---|---|---|
| bge-reranker-v2-m3 | float32 | 128 | 0.291 | 0.334 | 2.2 GiB | timings read from the score cache (taken on NVIDIA GeForce RTX 4050 Laptop GPU) |
| jina-reranker-v3.5 | float32 | 128 | 0.702 | 0.910 | 2.7 GiB | timings read from the score cache (taken on NVIDIA GeForce RTX 4050 Laptop GPU) |
| mxbai-rerank-large-v2 | float32 | 128 | 4.036 | 4.435 | 6.0 GiB | - |
| tencent-yuanbao-reranker-v1.5-2b | float32 | 128 | 6.738 | 7.851 | 9.9 GiB | **SLOW for interactive chat on this hardware (median over 5 s)** |

Precision is float32 unless a row says otherwise. A half-precision run is a separate, labelled variant, because precision can change scores.

### Run record: `bge-m3-dense+sparse:dense`, window 20

- Date: 2026-12-10; Python 3.13.18; k = 5, 10
- Dataset `0.1.0+chunks.2`, hash `dfb284da1d93`, chunk snapshot `0cb8eef92d12`; 128 chunks
- Libraries: numpy 2.5.5, torch 2.15.0, transformers 5.27.0, sentence-transformers 6.3.0, FlagEmbedding 1.4.2, model2vec 0.12.1, openai 2.54.0, huggingface_hub 2.6.0, tokenizers 0.23.3
- Reproducibility tolerance: metrics from a repeat run agree within 0.005 (see `compare-runs`).

| Reranker | Model | Revision | Precision | Input limit | Prompt or instruction | Scores | Cache |
|---|---|---|---|---|---|---|---|
| bge-reranker-v2-m3 | `BAAI/bge-reranker-v2-m3` | `953dc6f6f85a` | float32 | 512 | none | raw logits | miss |
| jina-reranker-v3.5 | `jinaai/jina-reranker-v3.5` | `e8a93f33f0b2` | float32 | model default (card: up to 131K tokens; query 1024, document 8192 per the code) | none | cosine similarity as relevance_score, returned by model.rerank | miss |
| mxbai-rerank-large-v2 | `mixedbread-ai/mxbai-rerank-large-v2` | `ca7e1ee484c3` | float32 | library default | none (model card gives none) | as returned by CrossEncoder.predict | miss |
| tencent-yuanbao-reranker-v1.5-2b | `tencent/Tencent-Yuanbao-Reranker-v1.5-2B` | `424f968518e5` | float32 | none set (card gives none) | <\|im_start\|>system\nJudge whether the Document meets the requirements based on the Query and the Instruct provided. Note that the answer can only be "yes" or "no".<\|im_end\|>\n<\|im_start\|>user\n: Given a web search query, retrieve relevant passages that answer the query\n: {query}\n: {document}<\|im_end\|>\n<\|im_start\|>assistant\n\n\n\n\n | logit(yes) - logit(no); sigmoid not applied | miss |

## Reranking against the first stage (`blink-multilingual-64M:dense`, window 20)

First stage `blink-multilingual-64M:dense`, candidate window 20, 128 questions (provisional). The baseline is the same first stage without reranking; every reranker received identical candidates. Δ is reranker minus baseline.

| Method | Hit@1 | ΔHit@1 | MRR@10 | ΔMRR@10 | nDCG@10 | ΔnDCG@10 | Hit@10 | ΔHit@10 |
|---|---|---|---|---|---|---|---|---|
| **no rerank (baseline)** | 0.539 | - | 0.617 | - | 0.635 | - | 0.797 | - |
| bge-reranker-v2-m3 | 0.703 | +0.164 | 0.755 | +0.137 | 0.748 | +0.113 | 0.867 | +0.070 |
| bge-reranker-v2-m3 + first stage, first-stage weight 0.25 | 0.656 | +0.117 | 0.731 | +0.113 | 0.732 | +0.097 | 0.867 | +0.070 |
| bge-reranker-v2-m3 + first stage, first-stage weight 0.5 | 0.641 | +0.102 | 0.713 | +0.095 | 0.720 | +0.085 | 0.867 | +0.070 |
| bge-reranker-v2-m3 + first stage, first-stage weight 0.75 | 0.609 | +0.070 | 0.672 | +0.055 | 0.680 | +0.044 | 0.836 | +0.039 |
| jina-reranker-v3.5 | 0.734 | +0.195 | 0.775 | +0.158 | 0.781 | +0.146 | 0.867 | +0.070 |
| jina-reranker-v3.5 + first stage, first-stage weight 0.25 | 0.695 | +0.156 | 0.748 | +0.131 | 0.760 | +0.125 | 0.875 | +0.078 |
| jina-reranker-v3.5 + first stage, first-stage weight 0.5 | 0.625 | +0.086 | 0.694 | +0.076 | 0.716 | +0.081 | 0.867 | +0.070 |
| jina-reranker-v3.5 + first stage, first-stage weight 0.75 | 0.578 | +0.039 | 0.648 | +0.031 | 0.667 | +0.032 | 0.836 | +0.039 |
| mxbai-rerank-large-v2 | 0.711 | +0.172 | 0.774 | +0.156 | 0.771 | +0.136 | 0.875 | +0.078 |
| mxbai-rerank-large-v2 + first stage, first-stage weight 0.25 | 0.672 | +0.133 | 0.747 | +0.130 | 0.752 | +0.117 | 0.875 | +0.078 |
| mxbai-rerank-large-v2 + first stage, first-stage weight 0.5 | 0.633 | +0.094 | 0.719 | +0.102 | 0.732 | +0.097 | 0.875 | +0.078 |
| mxbai-rerank-large-v2 + first stage, first-stage weight 0.75 | 0.578 | +0.039 | 0.654 | +0.037 | 0.668 | +0.032 | 0.820 | +0.023 |
| tencent-yuanbao-reranker-v1.5-2b | 0.734 | +0.195 | 0.792 | +0.175 | 0.792 | +0.156 | 0.891 | +0.094 |
| tencent-yuanbao-reranker-v1.5-2b + first stage, first-stage weight 0.25 | 0.672 | +0.133 | 0.756 | +0.139 | 0.764 | +0.129 | 0.891 | +0.094 |
| tencent-yuanbao-reranker-v1.5-2b + first stage, first-stage weight 0.5 | 0.609 | +0.070 | 0.707 | +0.089 | 0.725 | +0.090 | 0.875 | +0.078 |
| tencent-yuanbao-reranker-v1.5-2b + first stage, first-stage weight 0.75 | 0.609 | +0.070 | 0.673 | +0.056 | 0.683 | +0.048 | 0.844 | +0.047 |

The `+ first stage` rows blend ranks instead of replacing the order: each candidate scores w/(60+first-stage rank) + (1-w)/(60+reranker rank), where w is the first-stage weight and 60 is the repo's RRF constant. Only ranks are used, so the reranker's score scale does not matter. They are an extra experiment; the plain reranker rows are what the repo does today (replace the order). Per-slice tables, calibration and latency use the plain rows only.

### Rerankers: licences, hosting and code execution

| Reranker | Status | Licence | Licence text | Runs | Remote code | Input limit | Notes |
|---|---|---|---|---|---|---|---|
| bge-reranker-v2-m3 | evaluated | Apache-2.0 | taken from the model card, licence file not read | local | no | 512 | - |
| jina-reranker-v3.5 | evaluated | CC-BY-NC-4.0 (non-commercial) | taken from the model card, licence file not read | local | yes (`trust_remote_code`) | not set | **NON-COMMERCIAL licence: not usable for a paid contract without PHLPost's acceptance**; runs code from the model repository; reviewed commit `e8a93f33f0b2` |
| mxbai-rerank-large-v2 | evaluated | Apache-2.0 | taken from the model card, licence file not read | local | no | not set | - |
| tencent-yuanbao-reranker-v1.5-2b | evaluated | Apache-2.0 per the LICENSE file (the model card metadata names a custom licence id) | reviewed: LICENSE file read 2026-12-10: the model is Apache-2.0 (full text included), with the Qwen3-4B base (Apache-2.0, modified by Tencent) under its own terms and stated to add no further restrictions. No territory, user-count, revenue or field-of-use limit found; Apache-2.0 conditions apply (give recipients the licence, keep notices, mark changes). The card metadata names a custom licence id, but the file text is plain Apache-2.0. Not legal advice. | local | no | not set | - |

### Score calibration against the repo's Confidence

128 questions (provisional). The repo uses the top rerank score as Confidence: used as is when it lies in 0 to 1, otherwise passed through a sigmoid, and the chat is handed to a person when Confidence is below the threshold (default 0.7). A top result is *correct* when the first-ranked chunk is an expected one. Only the retrieval part of Confidence is modelled; the repo also multiplies by groundedness, so real Confidence is never higher than shown here.

**This section is advice, not a change.** The suggested ranges are starting points for a later change to the PHLPost repository. Adopting any threshold, or a different score mapping, needs that separate change and a new baseline for the repo's evaluation gate. Nothing in the PHLPost repository, its settings or its default threshold of 0.7 was changed by this evaluation.

#### bge-reranker-v2-m3

> **Mapping flag: raw top scores straddle 0 to 1.** 15 of 128 top scores lie inside 0 to 1 and are used as is; the other 113 go through a sigmoid. The same model's scores are therefore mapped two different ways, so Confidence is not a smooth function of the score. Fix the mapping in the same repo change as the threshold.

| Top score | n | min | p25 | median | p75 | max | mean | std |
|---|---|---|---|---|---|---|---|---|
| raw, all questions | 128 | -7.803 | -1.873 | 0.391 | 3.301 | 6.590 | 0.483 | 3.345 |
| raw, top result correct | 90 | -4.556 | -0.891 | 2.136 | 4.066 | 6.590 | 1.460 | 2.990 |
| raw, top result wrong | 38 | -7.803 | -4.059 | -1.826 | 0.102 | 5.289 | -1.831 | 2.982 |
| after repo mapping, all questions | 128 | 0.000 | 0.128 | 0.439 | 0.964 | 0.999 | 0.527 | 0.410 |
| after repo mapping, top result correct | 90 | 0.010 | 0.221 | 0.894 | 0.983 | 0.999 | 0.637 | 0.388 |
| after repo mapping, top result wrong | 38 | 0.000 | 0.017 | 0.139 | 0.315 | 0.995 | 0.267 | 0.339 |

Separation of correct from wrong top results (AUC of the raw score, 0.5 = none, 1 = perfect, independent of the score scale): **0.778**.

| Threshold | Correct top results below it (answered "not sure") | Wrong top results at or above it (let through) |
|---|---|---|
| 0.10 | 14 of 90 (15.6%) | 22 of 38 (57.9%) |
| 0.20 | 22 of 90 (24.4%) | 13 of 38 (34.2%) |
| 0.30 | 29 of 90 (32.2%) | 10 of 38 (26.3%) |
| 0.40 | 34 of 90 (37.8%) | 9 of 38 (23.7%) |
| 0.50 | 35 of 90 (38.9%) | 7 of 38 (18.4%) |
| 0.60 | 36 of 90 (40.0%) | 7 of 38 (18.4%) |
| 0.70 **(default)** | 37 of 90 (41.1%) | 7 of 38 (18.4%) |
| 0.80 | 40 of 90 (44.4%) | 7 of 38 (18.4%) |
| 0.90 | 47 of 90 (52.2%) | 5 of 38 (13.2%) |
| 0.95 | 56 of 90 (62.2%) | 4 of 38 (10.5%) |

Suggested threshold range: **0.14 to 0.18**, the values on a 0.01 grid where at most 20% of correct top results fall below it and at most 50% of wrong ones are let through. Those two limits are judgement calls, not findings; with few wrong top results the range is coarse.

#### jina-reranker-v3.5

> **Mapping flag: raw top scores straddle 0 to 1.** 127 of 128 top scores lie inside 0 to 1 and are used as is; the other 1 go through a sigmoid. The same model's scores are therefore mapped two different ways, so Confidence is not a smooth function of the score. Fix the mapping in the same repo change as the threshold.

| Top score | n | min | p25 | median | p75 | max | mean | std |
|---|---|---|---|---|---|---|---|---|
| raw, all questions | 128 | -0.017 | 0.291 | 0.416 | 0.533 | 0.676 | 0.399 | 0.161 |
| raw, top result correct | 94 | -0.017 | 0.360 | 0.455 | 0.550 | 0.676 | 0.445 | 0.142 |
| raw, top result wrong | 34 | 0.009 | 0.146 | 0.252 | 0.364 | 0.551 | 0.272 | 0.142 |
| after repo mapping, all questions | 128 | 0.009 | 0.306 | 0.418 | 0.533 | 0.676 | 0.403 | 0.157 |
| after repo mapping, top result correct | 94 | 0.142 | 0.364 | 0.466 | 0.550 | 0.676 | 0.450 | 0.134 |
| after repo mapping, top result wrong | 34 | 0.009 | 0.146 | 0.252 | 0.364 | 0.551 | 0.272 | 0.142 |

Separation of correct from wrong top results (AUC of the raw score, 0.5 = none, 1 = perfect, independent of the score scale): **0.808**.

| Threshold | Correct top results below it (answered "not sure") | Wrong top results at or above it (let through) |
|---|---|---|
| 0.10 | 0 of 94 (0.0%) | 31 of 34 (91.2%) |
| 0.20 | 7 of 94 (7.4%) | 20 of 34 (58.8%) |
| 0.30 | 13 of 94 (13.8%) | 15 of 34 (44.1%) |
| 0.40 | 30 of 94 (31.9%) | 7 of 34 (20.6%) |
| 0.50 | 54 of 94 (57.4%) | 3 of 34 (8.8%) |
| 0.60 | 80 of 94 (85.1%) | 0 of 34 (0.0%) |
| 0.70 **(default)** | 94 of 94 (100.0%) | 0 of 34 (0.0%) |
| 0.80 | 94 of 94 (100.0%) | 0 of 34 (0.0%) |
| 0.90 | 94 of 94 (100.0%) | 0 of 34 (0.0%) |
| 0.95 | 94 of 94 (100.0%) | 0 of 34 (0.0%) |

Suggested threshold range: **0.25 to 0.33**, the values on a 0.01 grid where at most 20% of correct top results fall below it and at most 50% of wrong ones are let through. Those two limits are judgement calls, not findings; with few wrong top results the range is coarse.

#### mxbai-rerank-large-v2

All raw top scores lie inside 0 to 1, so the repo uses them as is (no sigmoid).

| Top score | n | min | p25 | median | p75 | max | mean | std |
|---|---|---|---|---|---|---|---|---|
| raw, all questions | 128 | 0.724 | 0.999 | 1.000 | 1.000 | 1.000 | 0.991 | 0.040 |
| raw, top result correct | 91 | 0.724 | 1.000 | 1.000 | 1.000 | 1.000 | 0.996 | 0.029 |
| raw, top result wrong | 37 | 0.728 | 0.985 | 0.999 | 1.000 | 1.000 | 0.977 | 0.056 |
| after repo mapping, all questions | 128 | 0.724 | 0.999 | 1.000 | 1.000 | 1.000 | 0.991 | 0.040 |
| after repo mapping, top result correct | 91 | 0.724 | 1.000 | 1.000 | 1.000 | 1.000 | 0.996 | 0.029 |
| after repo mapping, top result wrong | 37 | 0.728 | 0.985 | 0.999 | 1.000 | 1.000 | 0.977 | 0.056 |

Separation of correct from wrong top results (AUC of the raw score, 0.5 = none, 1 = perfect, independent of the score scale): **0.810**.

| Threshold | Correct top results below it (answered "not sure") | Wrong top results at or above it (let through) |
|---|---|---|
| 0.10 | 0 of 91 (0.0%) | 37 of 37 (100.0%) |
| 0.20 | 0 of 91 (0.0%) | 37 of 37 (100.0%) |
| 0.30 | 0 of 91 (0.0%) | 37 of 37 (100.0%) |
| 0.40 | 0 of 91 (0.0%) | 37 of 37 (100.0%) |
| 0.50 | 0 of 91 (0.0%) | 37 of 37 (100.0%) |
| 0.60 | 0 of 91 (0.0%) | 37 of 37 (100.0%) |
| 0.70 **(default)** | 0 of 91 (0.0%) | 37 of 37 (100.0%) |
| 0.80 | 1 of 91 (1.1%) | 36 of 37 (97.3%) |
| 0.90 | 1 of 91 (1.1%) | 34 of 37 (91.9%) |
| 0.95 | 1 of 91 (1.1%) | 33 of 37 (89.2%) |

Suggested threshold range: **none**. no threshold keeps correct answers and stops wrong ones at the stated limits: the scores do not separate them well enough.

#### tencent-yuanbao-reranker-v1.5-2b

> **Mapping flag: raw top scores straddle 0 to 1.** 6 of 128 top scores lie inside 0 to 1 and are used as is; the other 122 go through a sigmoid. The same model's scores are therefore mapped two different ways, so Confidence is not a smooth function of the score. Fix the mapping in the same repo change as the threshold.

| Top score | n | min | p25 | median | p75 | max | mean | std |
|---|---|---|---|---|---|---|---|---|
| raw, all questions | 128 | -6.722 | 2.858 | 5.407 | 6.521 | 9.385 | 4.364 | 3.075 |
| raw, top result correct | 94 | -1.146 | 3.882 | 5.631 | 6.697 | 9.385 | 5.052 | 2.369 |
| raw, top result wrong | 34 | -6.722 | 0.083 | 3.134 | 5.749 | 7.896 | 2.461 | 3.890 |
| after repo mapping, all questions | 128 | 0.001 | 0.946 | 0.996 | 0.999 | 1.000 | 0.870 | 0.265 |
| after repo mapping, top result correct | 94 | 0.241 | 0.979 | 0.996 | 0.999 | 1.000 | 0.927 | 0.176 |
| after repo mapping, top result wrong | 34 | 0.001 | 0.313 | 0.958 | 0.997 | 1.000 | 0.713 | 0.381 |

Separation of correct from wrong top results (AUC of the raw score, 0.5 = none, 1 = perfect, independent of the score scale): **0.702**.

| Threshold | Correct top results below it (answered "not sure") | Wrong top results at or above it (let through) |
|---|---|---|
| 0.10 | 0 of 94 (0.0%) | 29 of 34 (85.3%) |
| 0.20 | 0 of 94 (0.0%) | 28 of 34 (82.4%) |
| 0.30 | 2 of 94 (2.1%) | 26 of 34 (76.5%) |
| 0.40 | 3 of 94 (3.2%) | 24 of 34 (70.6%) |
| 0.50 | 8 of 94 (8.5%) | 24 of 34 (70.6%) |
| 0.60 | 9 of 94 (9.6%) | 24 of 34 (70.6%) |
| 0.70 **(default)** | 10 of 94 (10.6%) | 24 of 34 (70.6%) |
| 0.80 | 10 of 94 (10.6%) | 21 of 34 (61.8%) |
| 0.90 | 13 of 94 (13.8%) | 20 of 34 (58.8%) |
| 0.95 | 17 of 94 (18.1%) | 18 of 34 (52.9%) |

Suggested threshold range: **0.96 to 0.96**, the values on a 0.01 grid where at most 20% of correct top results fall below it and at most 50% of wrong ones are let through. Those two limits are judgement calls, not findings; with few wrong top results the range is coarse.

### Reranking by slice: `blink-multilingual-64M:dense`, window 20

Δ is reranker minus baseline (the same first stage without reranking). The verdict compares MRR@10 per question: *tie* means the difference is within the noise of the question count, *better* or *worse* means it is not. Per-language rows are provisional while their questions are unreviewed.

#### Per language

##### en: 32 questions (provisional)

| Method | n | Hit@1 | ΔHit@1 | MRR@10 | ΔMRR@10 | nDCG@10 | ΔnDCG@10 | MRR@10 verdict |
|---|---|---|---|---|---|---|---|---|
| **no rerank (baseline)** | 32 | 0.844 | - | 0.896 | - | 0.921 | - | - |
| bge-reranker-v2-m3 | 32 | 0.938 | +0.094 | 0.961 | +0.065 | 0.971 | +0.049 | tie |
| jina-reranker-v3.5 | 32 | 1.000 | +0.156 | 1.000 | +0.104 | 1.000 | +0.079 | better |
| mxbai-rerank-large-v2 | 32 | 0.938 | +0.094 | 0.964 | +0.067 | 0.973 | +0.052 | tie |
| tencent-yuanbao-reranker-v1.5-2b | 32 | 0.844 | +0.000 | 0.901 | +0.005 | 0.926 | +0.004 | tie |

##### fil: 32 questions (provisional)

| Method | n | Hit@1 | ΔHit@1 | MRR@10 | ΔMRR@10 | nDCG@10 | ΔnDCG@10 | MRR@10 verdict |
|---|---|---|---|---|---|---|---|---|
| **no rerank (baseline)** | 32 | 0.531 | - | 0.621 | - | 0.642 | - | - |
| bge-reranker-v2-m3 | 32 | 0.844 | +0.312 | 0.872 | +0.252 | 0.868 | +0.226 | better |
| jina-reranker-v3.5 | 32 | 0.781 | +0.250 | 0.831 | +0.210 | 0.856 | +0.214 | better |
| mxbai-rerank-large-v2 | 32 | 0.812 | +0.281 | 0.846 | +0.226 | 0.835 | +0.193 | better |
| tencent-yuanbao-reranker-v1.5-2b | 32 | 0.844 | +0.312 | 0.891 | +0.270 | 0.877 | +0.235 | better |

##### ceb: 32 questions (provisional)

| Method | n | Hit@1 | ΔHit@1 | MRR@10 | ΔMRR@10 | nDCG@10 | ΔnDCG@10 | MRR@10 verdict |
|---|---|---|---|---|---|---|---|---|
| **no rerank (baseline)** | 32 | 0.406 | - | 0.490 | - | 0.505 | - | - |
| bge-reranker-v2-m3 | 32 | 0.500 | +0.094 | 0.578 | +0.088 | 0.572 | +0.067 | tie |
| jina-reranker-v3.5 | 32 | 0.531 | +0.125 | 0.599 | +0.109 | 0.607 | +0.102 | tie |
| mxbai-rerank-large-v2 | 32 | 0.531 | +0.125 | 0.625 | +0.135 | 0.626 | +0.121 | better |
| tencent-yuanbao-reranker-v1.5-2b | 32 | 0.594 | +0.188 | 0.658 | +0.167 | 0.660 | +0.155 | better |

##### ilo: 32 questions (provisional)

| Method | n | Hit@1 | ΔHit@1 | MRR@10 | ΔMRR@10 | nDCG@10 | ΔnDCG@10 | MRR@10 verdict |
|---|---|---|---|---|---|---|---|---|
| **no rerank (baseline)** | 32 | 0.375 | - | 0.462 | - | 0.473 | - | - |
| bge-reranker-v2-m3 | 32 | 0.531 | +0.156 | 0.607 | +0.145 | 0.583 | +0.110 | tie |
| jina-reranker-v3.5 | 32 | 0.625 | +0.250 | 0.671 | +0.209 | 0.662 | +0.189 | better |
| mxbai-rerank-large-v2 | 32 | 0.562 | +0.188 | 0.659 | +0.197 | 0.650 | +0.177 | better |
| tencent-yuanbao-reranker-v1.5-2b | 32 | 0.656 | +0.281 | 0.718 | +0.256 | 0.705 | +0.231 | better |

#### Per use case

##### tracking: 32 questions (provisional)

| Method | n | Hit@1 | ΔHit@1 | MRR@10 | ΔMRR@10 | nDCG@10 | ΔnDCG@10 | MRR@10 verdict |
|---|---|---|---|---|---|---|---|---|
| **no rerank (baseline)** | 32 | 0.594 | - | 0.648 | - | 0.625 | - | - |
| bge-reranker-v2-m3 | 32 | 0.719 | +0.125 | 0.772 | +0.124 | 0.741 | +0.116 | better |
| jina-reranker-v3.5 | 32 | 0.781 | +0.188 | 0.816 | +0.168 | 0.829 | +0.204 | better |
| mxbai-rerank-large-v2 | 32 | 0.750 | +0.156 | 0.818 | +0.170 | 0.791 | +0.166 | better |
| tencent-yuanbao-reranker-v1.5-2b | 32 | 0.656 | +0.062 | 0.732 | +0.084 | 0.747 | +0.122 | tie |

##### rates: 32 questions (provisional)

| Method | n | Hit@1 | ΔHit@1 | MRR@10 | ΔMRR@10 | nDCG@10 | ΔnDCG@10 | MRR@10 verdict |
|---|---|---|---|---|---|---|---|---|
| **no rerank (baseline)** | 32 | 0.500 | - | 0.560 | - | 0.572 | - | - |
| bge-reranker-v2-m3 | 32 | 0.625 | +0.125 | 0.678 | +0.118 | 0.696 | +0.124 | tie |
| jina-reranker-v3.5 | 32 | 0.750 | +0.250 | 0.764 | +0.204 | 0.761 | +0.189 | better |
| mxbai-rerank-large-v2 | 32 | 0.688 | +0.188 | 0.750 | +0.190 | 0.745 | +0.174 | better |
| tencent-yuanbao-reranker-v1.5-2b | 32 | 0.750 | +0.250 | 0.773 | +0.214 | 0.764 | +0.193 | better |

##### postal-id: 32 questions (provisional)

| Method | n | Hit@1 | ΔHit@1 | MRR@10 | ΔMRR@10 | nDCG@10 | ΔnDCG@10 | MRR@10 verdict |
|---|---|---|---|---|---|---|---|---|
| **no rerank (baseline)** | 32 | 0.531 | - | 0.644 | - | 0.686 | - | - |
| bge-reranker-v2-m3 | 32 | 0.688 | +0.156 | 0.756 | +0.111 | 0.758 | +0.071 | tie |
| jina-reranker-v3.5 | 32 | 0.625 | +0.094 | 0.705 | +0.061 | 0.730 | +0.043 | tie |
| mxbai-rerank-large-v2 | 32 | 0.719 | +0.188 | 0.793 | +0.149 | 0.806 | +0.120 | tie |
| tencent-yuanbao-reranker-v1.5-2b | 32 | 0.719 | +0.188 | 0.823 | +0.179 | 0.836 | +0.150 | better |

##### service-info: 32 questions (provisional)

| Method | n | Hit@1 | ΔHit@1 | MRR@10 | ΔMRR@10 | nDCG@10 | ΔnDCG@10 | MRR@10 verdict |
|---|---|---|---|---|---|---|---|---|
| **no rerank (baseline)** | 32 | 0.531 | - | 0.617 | - | 0.658 | - | - |
| bge-reranker-v2-m3 | 32 | 0.781 | +0.250 | 0.812 | +0.196 | 0.799 | +0.141 | better |
| jina-reranker-v3.5 | 32 | 0.781 | +0.250 | 0.816 | +0.199 | 0.806 | +0.147 | better |
| mxbai-rerank-large-v2 | 32 | 0.688 | +0.156 | 0.733 | +0.116 | 0.741 | +0.083 | tie |
| tencent-yuanbao-reranker-v1.5-2b | 32 | 0.812 | +0.281 | 0.839 | +0.222 | 0.819 | +0.161 | better |

#### Per question→chunk language pair

##### ceb→ceb: 9 questions (provisional)

| Method | n | Hit@1 | ΔHit@1 | MRR@10 | ΔMRR@10 | nDCG@10 | ΔnDCG@10 | MRR@10 verdict |
|---|---|---|---|---|---|---|---|---|
| **no rerank (baseline)** | 9 | 0.556 | - | 0.648 | - | 0.568 | - | - |
| bge-reranker-v2-m3 | 9 | 0.778 | +0.222 | 0.815 | +0.167 | 0.662 | +0.094 | tie |
| jina-reranker-v3.5 | 9 | 0.778 | +0.222 | 0.846 | +0.198 | 0.785 | +0.217 | tie |
| mxbai-rerank-large-v2 | 9 | 0.667 | +0.111 | 0.781 | +0.133 | 0.702 | +0.134 | tie |
| tencent-yuanbao-reranker-v1.5-2b | 9 | 0.556 | +0.000 | 0.699 | +0.051 | 0.672 | +0.104 | tie |

##### ceb→en: 32 questions (provisional)

| Method | n | Hit@1 | ΔHit@1 | MRR@10 | ΔMRR@10 | nDCG@10 | ΔnDCG@10 | MRR@10 verdict |
|---|---|---|---|---|---|---|---|---|
| **no rerank (baseline)** | 32 | 0.406 | - | 0.490 | - | 0.505 | - | - |
| bge-reranker-v2-m3 | 32 | 0.500 | +0.094 | 0.578 | +0.088 | 0.572 | +0.067 | tie |
| jina-reranker-v3.5 | 32 | 0.531 | +0.125 | 0.599 | +0.109 | 0.607 | +0.102 | tie |
| mxbai-rerank-large-v2 | 32 | 0.531 | +0.125 | 0.625 | +0.135 | 0.626 | +0.121 | better |
| tencent-yuanbao-reranker-v1.5-2b | 32 | 0.594 | +0.188 | 0.658 | +0.167 | 0.660 | +0.155 | better |

##### en→en: 32 questions (provisional)

| Method | n | Hit@1 | ΔHit@1 | MRR@10 | ΔMRR@10 | nDCG@10 | ΔnDCG@10 | MRR@10 verdict |
|---|---|---|---|---|---|---|---|---|
| **no rerank (baseline)** | 32 | 0.844 | - | 0.896 | - | 0.921 | - | - |
| bge-reranker-v2-m3 | 32 | 0.938 | +0.094 | 0.961 | +0.065 | 0.971 | +0.049 | tie |
| jina-reranker-v3.5 | 32 | 1.000 | +0.156 | 1.000 | +0.104 | 1.000 | +0.079 | better |
| mxbai-rerank-large-v2 | 32 | 0.938 | +0.094 | 0.964 | +0.067 | 0.973 | +0.052 | tie |
| tencent-yuanbao-reranker-v1.5-2b | 32 | 0.844 | +0.000 | 0.901 | +0.005 | 0.926 | +0.004 | tie |

##### fil→en: 32 questions (provisional)

| Method | n | Hit@1 | ΔHit@1 | MRR@10 | ΔMRR@10 | nDCG@10 | ΔnDCG@10 | MRR@10 verdict |
|---|---|---|---|---|---|---|---|---|
| **no rerank (baseline)** | 32 | 0.531 | - | 0.621 | - | 0.642 | - | - |
| bge-reranker-v2-m3 | 32 | 0.844 | +0.312 | 0.872 | +0.252 | 0.868 | +0.226 | better |
| jina-reranker-v3.5 | 32 | 0.781 | +0.250 | 0.831 | +0.210 | 0.856 | +0.214 | better |
| mxbai-rerank-large-v2 | 32 | 0.812 | +0.281 | 0.846 | +0.226 | 0.835 | +0.193 | better |
| tencent-yuanbao-reranker-v1.5-2b | 32 | 0.844 | +0.312 | 0.891 | +0.270 | 0.877 | +0.235 | better |

##### fil→fil: 9 questions (provisional)

| Method | n | Hit@1 | ΔHit@1 | MRR@10 | ΔMRR@10 | nDCG@10 | ΔnDCG@10 | MRR@10 verdict |
|---|---|---|---|---|---|---|---|---|
| **no rerank (baseline)** | 9 | 0.556 | - | 0.704 | - | 0.663 | - | - |
| bge-reranker-v2-m3 | 9 | 0.889 | +0.333 | 0.926 | +0.222 | 0.870 | +0.207 | tie |
| jina-reranker-v3.5 | 9 | 0.889 | +0.333 | 0.944 | +0.241 | 0.957 | +0.294 | tie |
| mxbai-rerank-large-v2 | 9 | 1.000 | +0.444 | 1.000 | +0.296 | 0.905 | +0.243 | better |
| tencent-yuanbao-reranker-v1.5-2b | 9 | 0.889 | +0.333 | 0.944 | +0.241 | 0.866 | +0.203 | better |

##### ilo→en: 32 questions (provisional)

| Method | n | Hit@1 | ΔHit@1 | MRR@10 | ΔMRR@10 | nDCG@10 | ΔnDCG@10 | MRR@10 verdict |
|---|---|---|---|---|---|---|---|---|
| **no rerank (baseline)** | 32 | 0.375 | - | 0.462 | - | 0.473 | - | - |
| bge-reranker-v2-m3 | 32 | 0.531 | +0.156 | 0.607 | +0.145 | 0.583 | +0.110 | tie |
| jina-reranker-v3.5 | 32 | 0.625 | +0.250 | 0.671 | +0.209 | 0.662 | +0.189 | better |
| mxbai-rerank-large-v2 | 32 | 0.562 | +0.188 | 0.659 | +0.197 | 0.650 | +0.177 | better |
| tencent-yuanbao-reranker-v1.5-2b | 32 | 0.656 | +0.281 | 0.718 | +0.256 | 0.705 | +0.231 | better |

##### ilo→ilo: 9 questions (provisional)

| Method | n | Hit@1 | ΔHit@1 | MRR@10 | ΔMRR@10 | nDCG@10 | ΔnDCG@10 | MRR@10 verdict |
|---|---|---|---|---|---|---|---|---|
| **no rerank (baseline)** | 9 | 0.556 | - | 0.647 | - | 0.578 | - | - |
| bge-reranker-v2-m3 | 9 | 0.889 | +0.333 | 0.911 | +0.264 | 0.699 | +0.121 | tie |
| jina-reranker-v3.5 | 9 | 0.778 | +0.222 | 0.856 | +0.208 | 0.768 | +0.191 | tie |
| mxbai-rerank-large-v2 | 9 | 0.889 | +0.333 | 0.900 | +0.253 | 0.753 | +0.175 | better |
| tencent-yuanbao-reranker-v1.5-2b | 9 | 0.778 | +0.222 | 0.856 | +0.208 | 0.736 | +0.159 | tie |

#### Where a reranker is clearly worse than no reranking

None: no slice shows a reranker clearly below the baseline.

#### Ranking by MRR@10 with the baseline, with ties

The first stage without reranking takes part as `no rerank`. A tie means the paired difference from the top entry is within noise.

- **all** (n=128) provisional: tencent-yuanbao-reranker-v1.5-2b 0.792, jina-reranker-v3.5 0.775, mxbai-rerank-large-v2 0.774, bge-reranker-v2-m3 0.755, no rerank 0.617. Not distinguishable from the top (tencent-yuanbao-reranker-v1.5-2b): jina-reranker-v3.5, mxbai-rerank-large-v2, bge-reranker-v2-m3.
- **en** (n=32) provisional: jina-reranker-v3.5 1.000, mxbai-rerank-large-v2 0.964, bge-reranker-v2-m3 0.961, tencent-yuanbao-reranker-v1.5-2b 0.901, no rerank 0.896. Not distinguishable from the top (jina-reranker-v3.5): mxbai-rerank-large-v2, bge-reranker-v2-m3.
- **fil** (n=32) provisional: tencent-yuanbao-reranker-v1.5-2b 0.891, bge-reranker-v2-m3 0.872, mxbai-rerank-large-v2 0.846, jina-reranker-v3.5 0.831, no rerank 0.621. Not distinguishable from the top (tencent-yuanbao-reranker-v1.5-2b): bge-reranker-v2-m3, mxbai-rerank-large-v2, jina-reranker-v3.5.
- **ceb** (n=32) provisional: tencent-yuanbao-reranker-v1.5-2b 0.658, mxbai-rerank-large-v2 0.625, jina-reranker-v3.5 0.599, bge-reranker-v2-m3 0.578, no rerank 0.490. Not distinguishable from the top (tencent-yuanbao-reranker-v1.5-2b): mxbai-rerank-large-v2, jina-reranker-v3.5, bge-reranker-v2-m3.
- **ilo** (n=32) provisional: tencent-yuanbao-reranker-v1.5-2b 0.718, jina-reranker-v3.5 0.671, mxbai-rerank-large-v2 0.659, bge-reranker-v2-m3 0.607, no rerank 0.462. Not distinguishable from the top (tencent-yuanbao-reranker-v1.5-2b): jina-reranker-v3.5, mxbai-rerank-large-v2, bge-reranker-v2-m3.

### Latency and hardware: `blink-multilingual-64M:dense`, window 20

Hardware: Tesla T4 (14.6 GiB); torch 2.15.0+cu132, CUDA 13.2; x86_64. One query means one question scored against 20 candidates, with the model already loaded and one warm-up call excluded. GPU times are NOT comparable with the earlier CPU embedding timings. A median above 5 seconds is flagged as slow for interactive chat.

| Reranker | Precision | Queries timed | Median s | p95 s | Peak GPU memory | Flag |
|---|---|---|---|---|---|---|
| bge-reranker-v2-m3 | float32 | 128 | 0.287 | 0.341 | 2.2 GiB | timings read from the score cache (taken on NVIDIA GeForce RTX 4050 Laptop GPU) |
| jina-reranker-v3.5 | float32 | 128 | 0.644 | 0.896 | 2.7 GiB | timings read from the score cache (taken on NVIDIA GeForce RTX 4050 Laptop GPU) |
| mxbai-rerank-large-v2 | float32 | 128 | 3.897 | 4.442 | 6.0 GiB | - |
| tencent-yuanbao-reranker-v1.5-2b | float32 | 128 | 6.556 | 7.766 | 9.9 GiB | **SLOW for interactive chat on this hardware (median over 5 s)** |

Precision is float32 unless a row says otherwise. A half-precision run is a separate, labelled variant, because precision can change scores.

### Run record: `blink-multilingual-64M:dense`, window 20

- Date: 2026-12-10; Python 3.13.18; k = 5, 10
- Dataset `0.1.0+chunks.2`, hash `dfb284da1d93`, chunk snapshot `0cb8eef92d12`; 128 chunks
- Libraries: numpy 2.5.5, torch 2.15.0, transformers 5.27.0, sentence-transformers 6.3.0, FlagEmbedding 1.4.2, model2vec 0.12.1, openai 2.54.0, huggingface_hub 2.6.0, tokenizers 0.23.3
- Reproducibility tolerance: metrics from a repeat run agree within 0.005 (see `compare-runs`).

| Reranker | Model | Revision | Precision | Input limit | Prompt or instruction | Scores | Cache |
|---|---|---|---|---|---|---|---|
| bge-reranker-v2-m3 | `BAAI/bge-reranker-v2-m3` | `953dc6f6f85a` | float32 | 512 | none | raw logits | miss |
| jina-reranker-v3.5 | `jinaai/jina-reranker-v3.5` | `e8a93f33f0b2` | float32 | model default (card: up to 131K tokens; query 1024, document 8192 per the code) | none | cosine similarity as relevance_score, returned by model.rerank | miss |
| mxbai-rerank-large-v2 | `mixedbread-ai/mxbai-rerank-large-v2` | `ca7e1ee484c3` | float32 | library default | none (model card gives none) | as returned by CrossEncoder.predict | miss |
| tencent-yuanbao-reranker-v1.5-2b | `tencent/Tencent-Yuanbao-Reranker-v1.5-2B` | `424f968518e5` | float32 | none set (card gives none) | <\|im_start\|>system\nJudge whether the Document meets the requirements based on the Query and the Instruct provided. Note that the answer can only be "yes" or "no".<\|im_end\|>\n<\|im_start\|>user\n: Given a web search query, retrieve relevant passages that answer the query\n: {query}\n: {document}<\|im_end\|>\n<\|im_start\|>assistant\n\n\n\n\n | logit(yes) - logit(no); sigmoid not applied | miss |

## Ranking by MRR@10 (embedder alone), with ties

Candidates whose paired difference from the top one is within noise are shown as tied. A language stays provisional while any of its questions is unreviewed.

- **all** (n=128) provisional: bge-m3-dense 0.860, bge-m3-dense+sparse 0.855, blink-multilingual-64M 0.617. Not distinguishable from the top (bge-m3-dense): bge-m3-dense+sparse.
- **en** (n=32) provisional: bge-m3-dense+sparse 0.977, bge-m3-dense 0.964, blink-multilingual-64M 0.896. Not distinguishable from the top (bge-m3-dense+sparse): bge-m3-dense, blink-multilingual-64M.
- **fil** (n=32) provisional: bge-m3-dense 0.945, bge-m3-dense+sparse 0.906, blink-multilingual-64M 0.621. Not distinguishable from the top (bge-m3-dense): bge-m3-dense+sparse.
- **ceb** (n=32) provisional: bge-m3-dense 0.819, bge-m3-dense+sparse 0.815, blink-multilingual-64M 0.490. Not distinguishable from the top (bge-m3-dense): bge-m3-dense+sparse.
- **ilo** (n=32) provisional: bge-m3-dense+sparse 0.723, bge-m3-dense 0.714, blink-multilingual-64M 0.462. Not distinguishable from the top (bge-m3-dense+sparse): bge-m3-dense.

Questions dropped because no candidate retrieved them: 0.
