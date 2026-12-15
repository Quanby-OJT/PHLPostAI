"""Blind judging and verdict for the end-to-end embedder comparison (group 4).

  python scripts/e2e_judge.py export  --runs <runs dir>            # items to judge + private key
  python scripts/e2e_judge.py import  --runs <runs dir> <judgment files or folders>
  python scripts/e2e_judge.py verdict --runs <runs dir>            # report + verdict

The judging folder defaults to <runs>/judging. The judge reads judge/RUBRIC.md and judge/items-*.jsonl and
never private/key.json.
"""
import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from retrieval_eval.common import DATA_DIR, load_json  # noqa: E402
from retrieval_eval.e2e_compare import VerdictRefused, compare, write_outputs  # noqa: E402
from retrieval_eval.e2e_judge import JudgeError, export_items, import_judgments  # noqa: E402
from retrieval_eval.e2e_run import load_questions  # noqa: E402
from retrieval_eval.verdict_rule import load_rule  # noqa: E402


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("cmd", choices=["export", "import", "verdict"])
    p.add_argument("files", nargs="*", type=Path, help="import: judgment files or folders")
    p.add_argument("--runs", type=Path, required=True)
    p.add_argument("--judging", type=Path, default=None)
    p.add_argument("--questions", type=Path, default=DATA_DIR / "e2e" / "questions.json")
    p.add_argument("--chunks", type=Path, default=DATA_DIR / "v2" / "chunks.json")
    p.add_argument("--batch-size", type=int, default=40)
    p.add_argument("--rule-changed-ok", action="store_true")
    p.add_argument("--judge-runs", default=None, help="export: judge only these runs, e.g. r1 or r1,r2 (default: all runs)")
    a = p.parse_args(argv)
    judging = a.judging or a.runs / "judging"
    try:
        if a.cmd == "export":
            r = export_items(a.runs, judging, load_questions(a.questions), load_json(a.chunks),
                             rule_hash=load_rule().rule_hash, batch_size=a.batch_size,
                             judge_runs=[x for x in a.judge_runs.split(',')] if a.judge_runs else None)
            print(f"{r['items']} items ({r['records']} records + {r['second_pass']} second-pass copies) in {len(r['files'])} file(s) "
                  f"under {judging / 'judge'}; key at {r['key']} (do not give it to the judge)")
            for w in r["warnings"]:
                print("WARNING", w)
        elif a.cmd == "import":
            if not a.files:
                p.error("import needs judgment files")
            r = import_judgments(judging, a.files)
            print(f"imported {r['imported']} judgments; {len(r['missing'])} of {r['total']} items still have none")
        else:
            res = compare(a.runs, judging, load_questions(a.questions), rule_changed_ok=a.rule_changed_ok)
            out = write_outputs(res, judging, a.runs)
            print(f"verdict: {res['verdict'].verdict}  gain {res['gain']:+.3f}  interval [{res['ci'][0]:+.3f}, {res['ci'][1]:+.3f}]")
            print("report:", out["report"])
    except (JudgeError, VerdictRefused) as e:
        print("STOP:", e)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
