#!/usr/bin/env bash
# Cloud-sync end-to-end: a stand-in Supabase on :54329 plus a build pointed at it, served on :4174.
set -e
cd "$(dirname "$0")/.."
OUT="${SYNC_DIST:-/tmp/e2e-sync-dist}"
VITE_SUPABASE_URL=http://127.0.0.1:54329 VITE_SUPABASE_ANON_KEY=test-anon-key node node_modules/vite/bin/vite.js build --outDir "$OUT" --emptyOutDir >/dev/null
node tests/e2e/mock-supabase.mjs 54329 & MOCK=$!
python3 -m http.server 4174 --directory "$OUT" >/dev/null 2>&1 & WEB=$!
trap 'kill $MOCK $WEB 2>/dev/null' EXIT
sleep 6
python3 -I "${1:-tests/e2e/e2e_sync.py}"
