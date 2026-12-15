# Fusing `bge-m3-dense:dense` with `voyage-4-nano:dense`

128 questions (provisional: unreviewed questions, synthetic corpus). Reciprocal rank fusion with constant 60, the weight is the share of `bge-m3-dense:dense`. The verdict compares MRR@10 of each row with the best single candidate, `bge-m3-dense:dense`, using a paired bootstrap on the same questions; a tie means the difference is within noise.

## Overall

### all questions: 128 questions

| Method | Hit@1 | MRR@10 | Hit@10 | ΔMRR@10 vs best single | Verdict |
|---|---|---|---|---|---|
| bge-m3-dense:dense | 0.812 | 0.860 | 0.938 | - | - |
| voyage-4-nano:dense | 0.648 | 0.750 | 0.914 | -0.110 | **worse** |
| fused, 0.3 bge-m3-dense:dense + 0.7 voyage-4-nano:dense | 0.719 | 0.796 | 0.922 | -0.064 | **worse** |
| fused, 0.5 bge-m3-dense:dense + 0.5 voyage-4-nano:dense | 0.750 | 0.821 | 0.938 | -0.040 | **worse** |
| fused, 0.7 bge-m3-dense:dense + 0.3 voyage-4-nano:dense | 0.805 | 0.854 | 0.930 | -0.006 | tie |

## Per language

### en: 32 questions

| Method | Hit@1 | MRR@10 | Hit@10 | ΔMRR@10 vs best single | Verdict |
|---|---|---|---|---|---|
| bge-m3-dense:dense | 0.938 | 0.964 | 1.000 | - | - |
| voyage-4-nano:dense | 0.812 | 0.869 | 1.000 | -0.094 | **worse** |
| fused, 0.3 bge-m3-dense:dense + 0.7 voyage-4-nano:dense | 0.844 | 0.896 | 1.000 | -0.068 | **worse** |
| fused, 0.5 bge-m3-dense:dense + 0.5 voyage-4-nano:dense | 0.875 | 0.924 | 1.000 | -0.039 | **worse** |
| fused, 0.7 bge-m3-dense:dense + 0.3 voyage-4-nano:dense | 0.938 | 0.964 | 1.000 | +0.000 | tie |

### fil: 32 questions

| Method | Hit@1 | MRR@10 | Hit@10 | ΔMRR@10 vs best single | Verdict |
|---|---|---|---|---|---|
| bge-m3-dense:dense | 0.938 | 0.945 | 0.969 | - | - |
| voyage-4-nano:dense | 0.656 | 0.766 | 0.906 | -0.180 | **worse** |
| fused, 0.3 bge-m3-dense:dense + 0.7 voyage-4-nano:dense | 0.750 | 0.834 | 0.969 | -0.111 | **worse** |
| fused, 0.5 bge-m3-dense:dense + 0.5 voyage-4-nano:dense | 0.812 | 0.883 | 0.969 | -0.062 | tie |
| fused, 0.7 bge-m3-dense:dense + 0.3 voyage-4-nano:dense | 0.938 | 0.945 | 0.969 | +0.000 | tie |

### ceb: 32 questions

| Method | Hit@1 | MRR@10 | Hit@10 | ΔMRR@10 vs best single | Verdict |
|---|---|---|---|---|---|
| bge-m3-dense:dense | 0.719 | 0.819 | 0.938 | - | - |
| voyage-4-nano:dense | 0.625 | 0.750 | 0.969 | -0.069 | tie |
| fused, 0.3 bge-m3-dense:dense + 0.7 voyage-4-nano:dense | 0.688 | 0.794 | 0.969 | -0.025 | tie |
| fused, 0.5 bge-m3-dense:dense + 0.5 voyage-4-nano:dense | 0.719 | 0.815 | 1.000 | -0.004 | tie |
| fused, 0.7 bge-m3-dense:dense + 0.3 voyage-4-nano:dense | 0.719 | 0.816 | 0.938 | -0.002 | tie |

### ilo: 32 questions

| Method | Hit@1 | MRR@10 | Hit@10 | ΔMRR@10 vs best single | Verdict |
|---|---|---|---|---|---|
| bge-m3-dense:dense | 0.656 | 0.714 | 0.844 | - | - |
| voyage-4-nano:dense | 0.500 | 0.616 | 0.781 | -0.098 | tie |
| fused, 0.3 bge-m3-dense:dense + 0.7 voyage-4-nano:dense | 0.594 | 0.661 | 0.750 | -0.052 | tie |
| fused, 0.5 bge-m3-dense:dense + 0.5 voyage-4-nano:dense | 0.594 | 0.661 | 0.781 | -0.053 | tie |
| fused, 0.7 bge-m3-dense:dense + 0.3 voyage-4-nano:dense | 0.625 | 0.693 | 0.812 | -0.021 | tie |
