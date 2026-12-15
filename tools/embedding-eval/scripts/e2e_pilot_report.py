"""Write the pilot report from the records under --out.

  python scripts/e2e_pilot_report.py --out runs/e2e --report runs/e2e/pilot-report.md [--price-in 0.15 --price-out 0.60]
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from retrieval_eval.e2e_cost import Prices, report_markdown  # noqa: E402


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--report", type=Path, required=True)
    ap.add_argument("--price-in", type=float, help="USD per million input tokens")
    ap.add_argument("--price-out", type=float, help="USD per million output tokens")
    ap.add_argument("--questions", type=int, default=192)
    ap.add_argument("--runs", type=int, default=3)
    a = ap.parse_args(argv)
    prices = Prices(a.price_in, a.price_out, assumed=False) if a.price_in is not None and a.price_out is not None else Prices()
    md = report_markdown(a.out, questions=a.questions, runs=a.runs, prices=prices)
    a.report.write_text(md, encoding="utf-8")
    print(md)
    return 0


if __name__ == "__main__":
    sys.exit(main())
