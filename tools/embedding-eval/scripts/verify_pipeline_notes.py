"""Check every `path:line` reference in docs/e2e-pipeline-notes.md against a PHLPost clone.

Usage: python scripts/verify_pipeline_notes.py --clone <path to clone> [--notes <file>]
Read-only: opens files, changes nothing. Exits 1 on any mismatch.
A table row is: | `path:line` | `text that must appear on that line` | meaning |
"""
from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

ROW = re.compile(r"^\|\s*`([^`:]+):(\d+)`\s*\|\s*`(.+?)`\s*\|", re.MULTILINE)
DEFAULT_NOTES = Path(__file__).resolve().parents[1] / "docs" / "e2e-pipeline-notes.md"


def verify(notes: Path, clone: Path) -> list[str]:
    rows = ROW.findall(notes.read_text(encoding="utf-8"))
    problems = []
    if not rows:
        problems.append("no reference rows found in the notes")
    for rel, line_no, snippet in rows:
        target = (clone / rel).resolve()
        if clone.resolve() not in target.parents:
            problems.append(f"{rel}: outside the clone")
            continue
        if not target.is_file():
            problems.append(f"{rel}: file not found")
            continue
        lines = target.read_text(encoding="utf-8", errors="replace").splitlines()
        n = int(line_no)
        if n < 1 or n > len(lines):
            problems.append(f"{rel}:{n}: line out of range ({len(lines)} lines)")
        elif snippet not in lines[n - 1]:
            problems.append(f"{rel}:{n}: expected {snippet!r}, found {lines[n - 1].strip()!r}")
    return problems


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--clone", required=True, type=Path)
    ap.add_argument("--notes", type=Path, default=DEFAULT_NOTES)
    args = ap.parse_args(argv)
    problems = verify(args.notes, args.clone)
    for p in problems:
        print("MISMATCH", p)
    rows = len(ROW.findall(args.notes.read_text(encoding="utf-8")))
    print(f"{rows - len(problems)} of {rows} references verified")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
