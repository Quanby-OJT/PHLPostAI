#!/usr/bin/env bash
# Usage: scripts/check_repo_unchanged.sh snapshot|verify /path/to/PHLPost
# snapshot: record `git status --porcelain` and HEAD of the PHLPost repo.
# verify:   fail if either differs from the snapshot.
set -euo pipefail
mode="${1:?snapshot|verify}"; repo="${2:?path to PHLPost repo}"
snap="${TMPDIR:-/tmp}/phlpost_repo_snapshot.txt"
state() { git -C "$repo" rev-parse HEAD; git -C "$repo" status --porcelain=v1 --untracked-files=all; }
case "$mode" in
  snapshot) state > "$snap"; echo "snapshot saved to $snap" ;;
  verify) if state | diff -u "$snap" - ; then echo "OK: PHLPost repo unchanged"; else echo "FAIL: PHLPost repo changed" >&2; exit 1; fi ;;
  *) echo "unknown mode" >&2; exit 2 ;;
esac
