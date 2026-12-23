#!/bin/sh
# End-to-end sync test: a stand-in Supabase (Auth + REST on PGlite with the real schema and policies) on :54329,
# a build of the app pointed at it, served on :4174, then the browser test. Run from the project folder.
set -e
pkill -f "mock-supabase.mjs" 2>/dev/null || true
node tests/e2e/mock-supabase.mjs 54329 > /tmp/semester-garden-mock.log 2>&1 &
ANON=$(node -e "const b=o=>Buffer.from(JSON.stringify(o)).toString('base64url');console.log(b({alg:'HS256',typ:'JWT'})+'.'+b({role:'anon',iss:'supabase-mock'})+'.mock')")
VITE_SUPABASE_URL=http://127.0.0.1:54329 VITE_SUPABASE_ANON_KEY=$ANON npx vite build --outDir node_modules/.tmp/sync-dist --emptyOutDir
npx vite preview --outDir node_modules/.tmp/sync-dist --port 4174 --strictPort > /tmp/semester-garden-preview.log 2>&1 &
sleep 3
python3 tests/e2e/e2e_sync.py
