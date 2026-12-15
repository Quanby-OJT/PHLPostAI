"""Question set for the end-to-end embedder eval (tasks 2.1 to 2.4).

Builds data/e2e/questions.json from:
- the retrieval-routed questions of the 128-question dataset (snapshot 2), and
- new parallel questions in data/source/e2e_questions.yaml,
keeping only questions that both routing paths send to retrieval (see e2e_routing.py).
Every question carries an English reference answer drafted from its source chunk and is
`unreviewed`. The output is deterministic: two builds from the same inputs give the same
content hash.
"""
from __future__ import annotations

import re
from collections import Counter
from pathlib import Path

import yaml

from .common import LANGUAGES, canonical_hash
from .e2e_routing import route_question
from .validate import find_pii

RETRIEVAL_USE_CASES = ("postal-id", "service-info")


def _article(key: str) -> str:
    return key.split(".")[0]


def _expected(article: str, lang: str, by_key: dict) -> list[str]:
    keys = [article] + ([f"{article}.{lang}"] if lang != "en" and f"{article}.{lang}" in by_key else [])
    return keys


def build_e2e(source_path: Path, dataset: dict, snapshot: dict) -> dict:
    src = yaml.safe_load(Path(source_path).read_text(encoding="utf-8"))
    per_language = int(src["per_language"])
    scam_topics = set(src.get("scam_topic_articles", []))
    by_key = {c["key"]: c for c in snapshot["chunks"]}
    by_id = {c["id"]: c for c in snapshot["chunks"]}
    if dataset["chunk_snapshot_hash"] != snapshot["snapshot_hash"]:
        raise ValueError("base dataset was built against a different chunk snapshot")

    kept: dict[str, list[dict]] = {lang: [] for lang in LANGUAGES}
    excluded, rejected_new, spares = [], [], []

    def record(qid, text, lang, use_case, article, ref, origin, code_switched, near=None):
        keys = _expected(article, lang, by_key)
        return {
            "id": qid, "question": text.strip(), "language": lang, "use_case": use_case,
            "code_switched": bool(code_switched),
            "expected_chunk_ids": [by_key[k]["id"] for k in keys],
            "chunk_languages": [by_key[k]["language"] for k in keys],
            "source_article": article, "near_distractor": near,
            "reference_answer": ref.strip(), "reference_language": src["reference_language"],
            "expected_behaviour": "answer", "origin": origin,
            "route": route_question(text, use_case),
            "source": src["source"], "review": {"status": "unreviewed"},
        }

    # 2.1 existing questions: keep the retrieval-routed ones
    for q in dataset["questions"]:
        if q["use_case"] not in RETRIEVAL_USE_CASES:
            excluded.append({"id": q["id"], "reason": f"use case {q['use_case']} routes to a tool"})
            continue
        articles = sorted({_article(by_id[c]["key"]) for c in q["expected_chunk_ids"]})
        if len(articles) != 1:
            raise ValueError(f"{q['id']}: expected chunks span several articles {articles}")
        article = articles[0]
        if article in scam_topics:
            excluded.append({"id": q["id"], "reason": f"scam topic ({article}): the classifier gives scam priority"})
            continue
        base = q["id"].split("-", 1)[1]  # e.g. postal-id-001
        ref = src["existing"].get(base)
        if not ref:
            raise KeyError(f"no reference answer for existing question {base}")
        r = record(q["id"], q["question"], q["language"], q["use_case"], article, ref, "existing", q["code_switched"])
        if not r["route"]["retrieval_ok"]:
            excluded.append({"id": q["id"], "reason": "; ".join(r["route"]["reasons"])})
            continue
        kept[q["language"]].append(r)

    # 2.2/2.3 new questions, in order, until each language is full
    for item in src["new"]:
        if item["chunk"] not in by_key or by_key[item["chunk"]].get("distractor"):
            raise ValueError(f"{item['key']}: source chunk {item['chunk']} is missing or a distractor")
        for lang in LANGUAGES:
            qid = f"{lang}-e2e-{item['key']}"
            r = record(qid, item["questions"][lang], lang, item["use_case"], item["chunk"], item["reference_answer"],
                       "new", lang in item.get("code_switched", []), item.get("near_distractor"))
            if not r["route"]["retrieval_ok"]:
                rejected_new.append({"id": qid, "reason": "; ".join(r["route"]["reasons"])})
            elif len(kept[lang]) < per_language:
                kept[lang].append(r)
            else:
                spares.append(qid)

    questions = [q for lang in LANGUAGES for q in kept[lang]]
    version = str(src["version"])
    if snapshot.get("version"):
        version = f"{version}+chunks.{snapshot['version']}"
    return {
        "version": version,
        "content_hash": canonical_hash(questions),
        "chunk_snapshot_hash": snapshot["snapshot_hash"],
        "base_dataset_hash": dataset["content_hash"],
        "per_language": per_language,
        "min_near_distractor_share": float(src["min_near_distractor_share"]),
        "provisional_notice": ("Questions and reference answers are model-drafted and not reviewed by native "
                               "speakers; ceb and ilo results are provisional."),
        "questions": questions,
        "excluded_existing": excluded,
        "rejected_new": rejected_new,
        "spares": spares,
    }


def validate_e2e(qset: dict, snapshot: dict) -> list[str]:
    errors = []
    qs = qset["questions"]
    chunks = {c["id"]: c for c in snapshot["chunks"]}
    keys = {c["key"]: c for c in snapshot["chunks"]}
    for qid, n in Counter(q["id"] for q in qs).items():
        if n > 1:
            errors.append(f"duplicate question id {qid}")
    per = Counter(q["language"] for q in qs)
    for lang in LANGUAGES:
        if per[lang] != qset["per_language"]:
            errors.append(f"size: {lang} has {per[lang]} questions, needs {qset['per_language']}")
    for lang in LANGUAGES:
        new = [q for q in qs if q["language"] == lang and q["origin"] == "new"]
        share = sum(1 for q in new if q["near_distractor"]) / len(new) if new else 0.0
        if share < qset["min_near_distractor_share"]:
            errors.append(f"distractors: {lang} new questions aimed at distractors {share:.2f} "
                          f"< {qset['min_near_distractor_share']:.2f}")
        texts = Counter(re.sub(r"\s+", " ", q["question"].lower()) for q in qs if q["language"] == lang)
        errors += [f"duplicate question text in {lang}: {t!r}" for t, n in texts.items() if n > 1]
    for q in qs:
        if q["use_case"] not in RETRIEVAL_USE_CASES:
            errors.append(f"{q['id']}: use case {q['use_case']} is not retrieval-routed")
        route = route_question(q["question"], q["use_case"])
        if not route["retrieval_ok"]:
            errors.append(f"{q['id']}: not routed to retrieval ({'; '.join(route['reasons'])})")
        if route != q["route"]:
            errors.append(f"{q['id']}: stored route is stale")
        if not q["expected_chunk_ids"]:
            errors.append(f"{q['id']}: no expected chunk")
        for cid, lang in zip(q["expected_chunk_ids"], q["chunk_languages"]):
            c = chunks.get(cid)
            if c is None:
                errors.append(f"{q['id']}: expected chunk {cid[:12]}… is not in the snapshot")
            elif c.get("distractor"):
                errors.append(f"{q['id']}: expects distractor chunk {c['key']}; a question may not expect a distractor answer")
            elif c["language"] != lang:
                errors.append(f"{q['id']}: chunk {c['key']} is {c['language']}, recorded as {lang}")
        nd = q.get("near_distractor")
        if nd is not None:
            if nd not in keys or not keys[nd].get("distractor"):
                errors.append(f"{q['id']}: near_distractor {nd} is not a distractor article")
            elif any(chunks.get(cid, {}).get("key", "").split(".")[0] == nd for cid in q["expected_chunk_ids"]):
                errors.append(f"{q['id']}: expects its near distractor {nd}")
        if keys.get(q["source_article"], {}).get("distractor"):
            errors.append(f"{q['id']}: reference answer drafted from distractor {q['source_article']}")
        if not q["reference_answer"].strip():
            errors.append(f"{q['id']}: empty reference answer")
        if q["review"].get("status") != "unreviewed":
            errors.append(f"{q['id']}: review status must stay unreviewed (no native-speaker review in scope)")
        errors += [f"personal data: {q['id']} contains a {k}" for k in find_pii(q["question"])]
    if qset["chunk_snapshot_hash"] != snapshot["snapshot_hash"]:
        errors.append("hash: built against a different chunk snapshot")
    if qset["content_hash"] != canonical_hash(qs):
        errors.append("hash: content_hash is stale; rebuild")
    return errors
