// Runs the unit and database tests: each test file is bundled with esbuild and run with Node.
// The database tests use PGlite (PostgreSQL in WebAssembly) with the generated schema and its security rules.
import { build } from 'esbuild'
import { spawnSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'

const tests = ['schedule', 'lifecycle', 'review', 'links', 'books', 'sync', 'sections', 'merge', 'summary', 'coverage', 'ticks', 'setup', 'reset', 'classroom', 'lecturematch', 'subjectnumbers', 'abdulbari', 'honest', 'planchoices', 'homeworkbank', 'topicwork', 'damaged', 'studytimer', 'coursespeed', 'playerspeed', 'playererrors', 'videoids', 'topicnames', 'search', 'se', 'booktext', 'practice', 'revision', 'mock', 'pagetitle', 'assessments', 'rescue', 'weak', 'material', 'pace', 'keyterms', 'reminder', 'errorlog', 'contrast', 'studyseries', 'logo', 'today']
mkdirSync('node_modules/.tmp/tests', { recursive: true })
let failed = 0
for (const t of tests) {
  const out = `node_modules/.tmp/tests/${t}.test.mjs`
  await build({ entryPoints: [`tests/unit/${t}.test.ts`], bundle: true, platform: 'node', format: 'esm', outfile: out, external: ['@electric-sql/pglite', '*?raw'], jsx: 'automatic', loader: { '.png': 'dataurl', '.css': 'empty' }, define: { 'import.meta.env': '{}' }, logLevel: 'warning' })
  const r = spawnSync(process.execPath, [out], { encoding: 'utf8' })
  const last = (r.stdout.trim().split('\n').pop() ?? '').trim()
  console.log(`${r.status === 0 ? 'pass' : 'FAIL'}  ${t}${r.status === 0 ? '' : `\n${r.stdout}${r.stderr}`}  ${r.status === 0 ? last : ''}`)
  if (r.status !== 0) failed++
}
const hw = spawnSync(process.execPath, ['tests/unit/homework.test.mjs'], { encoding: 'utf8' })
console.log(`${hw.status === 0 ? 'pass' : 'FAIL'}  homework${hw.status === 0 ? '  ALL PASSED' : `\n${hw.stdout}${hw.stderr}`}`)
if (hw.status !== 0) failed++
const gr = spawnSync(process.execPath, ['tests/unit/group.test.mjs'], { encoding: 'utf8' })
console.log(`${gr.status === 0 ? 'pass' : 'FAIL'}  group${gr.status === 0 ? '  ALL PASSED' : `\n${gr.stdout}${gr.stderr}`}`)
if (gr.status !== 0) failed++
const vf = spawnSync(process.execPath, ['tests/unit/verify.test.mjs'], { encoding: 'utf8' })
console.log(`${vf.status === 0 ? 'pass' : 'FAIL'}  verify${vf.status === 0 ? '  ALL PASSED' : `\n${vf.stdout}${vf.stderr}`}`)
if (vf.status !== 0) failed++
const rls = spawnSync(process.execPath, ['tests/unit/rls.test.mjs'], { encoding: 'utf8' })
console.log(`${rls.status === 0 ? 'pass' : 'FAIL'}  rls${rls.status === 0 ? '' : `\n${rls.stdout}${rls.stderr}`}`)
if (rls.status !== 0) failed++
process.exit(failed ? 1 : 0)
