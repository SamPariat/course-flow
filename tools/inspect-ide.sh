#!/usr/bin/env bash
# Runs the inspections of an installed JetBrains IDE and fails when they find something.
# The IDE has to be closed: it allows only one copy of itself at a time.
set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd)
report=$(mktemp -d)
found=0
ran=0

inspect() {
  local ide=$1 folder=$2 program
  for program in "/Applications/$ide.app" "$HOME/Applications/$ide.app"; do
    if [[ -x "$program/Contents/bin/inspect.sh" ]]; then
      ran=1
      "$program/Contents/bin/inspect.sh" "$root" "$root/.idea/inspectionProfiles/Strict.xml" "$report/$ide" -d "$root/$folder" -v1
      if grep -rl "<problem>" "$report/$ide"; then found=1; fi
      return
    fi
  done
  echo "$ide is not installed, so $folder was not inspected"
}

inspect WebStorm apps/web
inspect GoLand apps/api

if [[ $ran -eq 0 ]]; then exit 2; fi
echo "Full report: $report"
exit "$found"
