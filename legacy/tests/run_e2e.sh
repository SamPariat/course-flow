#!/usr/bin/env bash
# Every browser test, on a fresh build. Exits non-zero if any of them fails.
#   npm run test:e2e
# The book-PDF test needs your own textbooks (BOOKS_DIR=/path/to/pdfs); it is skipped without them.
cd "$(dirname "$0")/.."
node scripts/copy-pdfjs-assets.mjs && node node_modules/vite/bin/vite.js build >/dev/null || exit 1
node node_modules/vite/bin/vite.js preview --port 4173 --strictPort >/dev/null 2>&1 &
WEB=$!
trap 'kill $WEB 2>/dev/null' EXIT
sleep 3
kill -0 $WEB 2>/dev/null || { echo "Port 4173 is in use: stop the other preview first."; exit 1; }

failed=()
for f in tests/e2e/e2e_*.py; do
  case "$f" in
    *e2e_sync.py | *e2e_datasafety.py | *e2e_account.py | *e2e_group.py | *e2e_reads.py) continue ;; # need the sync build, below
    *e2e_bookpdf.py) ls "${BOOKS_DIR:-/nonexistent}"/*.pdf >/dev/null 2>&1 || { echo "skip  $f (set BOOKS_DIR to your textbooks)"; continue; } ;;
  esac
  echo "=== $f"
  python3 "$f" || failed+=("$f")
done
for f in tests/e2e/e2e_{sync,datasafety,account,group,reads}.py; do
  echo "=== $f"
  bash tests/run_sync_e2e.sh "$f" || failed+=("$f")
done

if [ ${#failed[@]} -gt 0 ]; then
  printf '\n%d test file(s) failed:\n' "${#failed[@]}"
  printf '  %s\n' "${failed[@]}"
  exit 1
fi
echo; echo "All browser tests passed."
