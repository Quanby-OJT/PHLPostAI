"""Offline port of the PHLPost routing rules (task 2.1/2.3).

Ported read-only from the PHLPost repo, dev commit 78125551 (see docs/e2e-pipeline-notes.md):
- inquiry-routing.ts `routeForCategory` (tool routes; postal-id status gets a fixed reply)
- postal-id-guidance.ts `postalIdIntent` (STATUS_WORDS, OWN_APPLICATION, ELIGIBILITY)
- customer-chat.service.ts `classifyInquiryCategory` (keyword fallback) and `fallbackCategory`
- tracking defaults (env.config.ts TRACKING_KEYWORDS, TRACKING_NUMBER_PATTERN)
- classification.py `_RULES`: scam "wins over tracking and postal-id"

The live classifier is a model call and cannot be run here. Its category is taken to be the
question's labelled use case, guarded by a scam-vocabulary check because the classifier gives
scam priority. The live route is recorded again for every record in the pilot and full run.
"""
from __future__ import annotations

import re

TOOL_ROUTES = {"tracking": "tracking", "rates": "rates", "scam": "scam"}

STATUS_WORDS = re.compile(
    r"\b(?:status|update|where(?:'s|\s+is)|ready|released?|follow[- ]?up|nasaan|nasan|asan|kumusta|kamusta"
    r"|handa\s+na|asa\s+na|unsa\s+na|ania\s+ti|sadino)\b", re.I)
OWN_APPLICATION = re.compile(
    r"\b(?:my|our|ko|nako|akong|namin|mo|nimo)\b|\b(?:application|aplikasyon|aplikasion)\b", re.I)
ELIGIBILITY = re.compile(
    r"\b(?:am\s+i|i'm|im|will\s+i|would\s+i|can\s+i|do\s+i)\s+(?:be\s+)?(?:eligible|qualified|qualify|approved|accepted)\b"
    r"|\bwill\s+(?:my|our)\s+(?:postal\s+id\s+)?application\s+be\s+(?:approved|accepted|rejected|denied)\b"
    r"|\b(?:eligible|qualified|kwalipikado|kuwalipikado)\s+(?:ba\s+)?(?:ako|ko)\b"
    r"|\b(?:maaa?prubahan|ma-?aprubahan|maaprobahan|maaprobaran)\s+(?:ba|kaya|kadi)\b"
    r"|\bmaikari\s+(?:kadi|ak)\b", re.I)

TRACKING_KEYWORDS = ("track", "tracking", "trace", "where is my", "nasaan ang", "nasaan na", "nasan na", "asan na")
TRACKING_NUMBER = re.compile(r"\b[A-Z]{2}[0-9]{9}[A-Z]{2}\b")

# Words that would likely make the classifier pick "scam" (it wins over postal-id), in the four languages.
SCAM_GUARD = re.compile(
    r"\b(?:scam|scammer|fraud|phishing|suspicious|legit|fake|peke|modus|budol|manloloko|linlang|swindle)\b", re.I)


def postal_id_intent(text: str) -> str:
    if STATUS_WORDS.search(text) and OWN_APPLICATION.search(text):
        return "status"
    if ELIGIBILITY.search(text):
        return "eligibility"
    return "guidance"


def keyword_category(query: str) -> str:
    v = query.lower()
    if re.search(r"\b(complaint|complain|unhappy|bad service|delayed package|lost package)\b", v):
        return "complaint"
    if re.search(r"\b(scam|fraud|phishing|suspicious)\b", v):
        return "scam"
    if re.search(r"\bpostal[ -]?id\b", v):
        return "postal-id"
    if re.search(r"\b(rate|rates|price|cost|postage)\b", v):
        return "rates"
    if re.search(r"\b(track|tracking|parcel|package|mail item)\b", v):
        return "tracking"
    if re.search(r"\b(service|office|branch|hours|deliver|delivery|send|post)\b", v):
        return "service-info"
    return "other"


def is_tracking_question(text: str) -> bool:
    if TRACKING_NUMBER.search(text):
        return True
    return any(re.search(rf"\b{re.escape(k)}\b", text, re.I) for k in TRACKING_KEYWORDS)


def fallback_category(text: str) -> str:
    return "tracking" if is_tracking_question(text) else keyword_category(text)


def route_for_category(category: str, text: str) -> str:
    if category == "postal-id" and postal_id_intent(text) == "status":
        return "postal-id-status"
    return TOOL_ROUTES.get(category, "retrieval")


def route_question(text: str, use_case: str) -> dict:
    """Routes under the classifier path (labelled use case, scam guard) and the keyword fallback.
    `retrieval_ok` is true only when both paths reach retrieval."""
    classifier_category = "scam" if SCAM_GUARD.search(text) else use_case
    fb = fallback_category(text)
    classifier_route = route_for_category(classifier_category, text)
    fallback_route = route_for_category(fb, text)
    reasons = []
    if classifier_route != "retrieval":
        reasons.append(f"classifier path routes to {classifier_route}")
    if fallback_route != "retrieval":
        reasons.append(f"keyword fallback routes to {fallback_route}")
    return {
        "classifier_category": classifier_category,
        "classifier_route": classifier_route,
        "fallback_category": fb,
        "fallback_route": fallback_route,
        "postal_id_intent": postal_id_intent(text) if use_case == "postal-id" else None,
        "retrieval_ok": not reasons,
        "reasons": reasons,
    }
