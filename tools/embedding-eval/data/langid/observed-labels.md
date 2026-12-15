# GlotLID label mapping check

Config hash `0547c2374b8b`. Model: {"model": {"repo": "cis-lmu/glotlid", "file": "model_v4.bin"}, "revision": "bd7574ed2482e425aea09d7df709e7618b72f8d9", "path": "model_v4.bin", "config_hash": "0547c2374b8b"}

| Language | Samples mapped as expected | Labels seen |
|---|---|---|
| en | 6/6 | eng_Latn |
| fil | 5/6 | bcl_Latn, tgl_Latn |
| ceb | 6/6 | ceb_Latn |
| ilo | 6/6 | ilo_Latn |

**Mapping OK.**

Notes:
- fil: 1 of 6 sample(s) were given another label (bcl_Latn 0.511): a classifier miss, not a mapping error

Samples are model-written and unreviewed. Do not report language-check numbers until this table is read.
