"""Run the end-to-end question set through one arm of a running RAG service.

  python scripts/run_e2e_arm.py --arm openai --translate on --run-id r1 --out runs/e2e [--pilot]
  python scripts/run_e2e_arm.py --arm bge-m3-padded --translate off --mode retrieve --run-id r1 --out runs/e2e

The RAG service for the arm must already be running (docs/e2e-run-guide-windows.md). Set the service token
secret in RAG_SERVICE_TOKEN_SECRET (the same value the service uses). Re-running resumes.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from retrieval_eval.common import DATA_DIR, load_json  # noqa: E402
from retrieval_eval.e2e_run import Arm, Expect, RunError, Service, load_questions, run_arm, select_pilot  # noqa: E402


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--arm", required=True, choices=["openai", "bge-m3-padded"])
    ap.add_argument("--translate", required=True, choices=["on", "off"])
    ap.add_argument("--mode", default="chat", choices=["chat", "retrieve"])
    ap.add_argument("--run-id", required=True)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--url", default="http://127.0.0.1:18030")
    ap.add_argument("--questions", type=Path, default=DATA_DIR / "e2e" / "questions.json")
    ap.add_argument("--chunks", type=Path, default=DATA_DIR / "v2" / "chunks.json")
    ap.add_argument("--corpus-stamp", type=Path, required=True, help="corpus-<arm>.json written by eval_e2e.load_corpus")
    ap.add_argument("--model", default="gpt-4o-mini", help="the generation model every answer must come from")
    ap.add_argument("--profile", default="baseline")
    ap.add_argument("--pilot", action="store_true", help="only the 10 pilot questions")
    ap.add_argument("--ids", type=Path, help="JSON list of question ids to run (e.g. contexts that changed)")
    a = ap.parse_args(argv)
    secret = os.environ.get("RAG_SERVICE_TOKEN_SECRET")
    if not secret:
        print("Set RAG_SERVICE_TOKEN_SECRET to the secret the RAG service uses.", file=sys.stderr)
        return 2
    qs = load_questions(a.questions)
    ids = select_pilot(qs["questions"]) if a.pilot else (json.loads(a.ids.read_text()) if a.ids else None)
    arm = Arm(a.arm, a.translate == "on")
    try:
        path = run_arm(service=Service(a.url, secret), arm=arm, questions=qs, chunks=load_json(a.chunks),
                       corpus_stamp=load_json(a.corpus_stamp), out_dir=a.out, run_id=a.run_id, mode=a.mode,
                       only_ids=ids, expect=Expect(arm, model=a.model, rag_profile=a.profile))
    except RunError as e:
        print(f"STOPPED: {e}", file=sys.stderr)
        return 1
    print(f"records: {path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
