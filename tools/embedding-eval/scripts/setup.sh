#!/usr/bin/env bash
# Create the pinned environment. Run from anywhere: scripts/setup.sh [venv_dir]
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
venv="${1:-$here/.venv}"
python3 -c 'import sys; assert (3,12) <= sys.version_info[:2] < (3,14), f"need Python 3.12 or 3.13, got {sys.version}"'
python3 -m venv "$venv"
"$venv/bin/python" -m pip install --quiet --upgrade pip
"$venv/bin/python" -m pip install --quiet -e "$here[dev,postgres]"
echo "OK: environment ready at $venv"
