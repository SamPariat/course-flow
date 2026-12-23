// supabase/migrations/001_group.sql: owner and student roles, members, announcements, shared courses, assigned tests
// and account deletion. Every rule is checked in the database, on real PostgreSQL (PGlite).
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'

let fails = 0
const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m) } else console.log('ok  ', m) }
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
const db = new PGlite()
await db.exec(`
  create role anon nologin; create role authenticated nologin;
  create schema auth; grant usage on schema auth to anon, authenticated;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  grant execute on function auth.uid(), auth.jwt() to anon, authenticated; grant usage on schema public to anon, authenticated;
  -- Supabase grants everything new in public to these roles by default: the migration has to take it back.
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant execute on functions to anon, authenticated;
`)
await db.exec(read('../../supabase/schema.sql'))
const ME = '11111111-1111-1111-1111-111111111111', A = '22222222-2222-2222-2222-222222222222', B = '33333333-3333-3333-3333-333333333333'
await db.exec(`insert into public.allowed_emails (email) values ('me@example.com'), ('a@example.com'), ('b@example.com');
  insert into auth.users (id, email) values ('${ME}', 'me@example.com'), ('${A}', 'a@example.com'), ('${B}', 'b@example.com');
  insert into public.subjects (user_id, id, name, slot, sort_order) values ('${A}', 'os', 'A private subject', 1, 1);`)
const up = read('../../supabase/migrations/001_group.sql')
await db.exec(up)
await db.exec(up)
ok(true, 'the migration applies, and can be run twice')
await db.exec(`update public.allowed_emails set role = 'owner' where email = 'me@example.com'`)

async function as(uid, email, fn) {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${uid}', false); select set_config('request.jwt.claims', '${JSON.stringify({ sub: uid, email })}', false);`)
  try { return await fn() } finally { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false); select set_config('request.jwt.claims', '', false);`) }
}
const owner = (fn) => as(ME, 'me@example.com', fn)
const studentA = (fn) => as(A, 'a@example.com', fn)
const studentB = (fn) => as(B, 'b@example.com', fn)
const err = async (q, params) => { try { await db.query(q, params); return '' } catch (e) { return e.message } }
const rows = async (q, params) => (await db.query(q, params)).rows
const denied = (e) => /permission denied|row-level security|Only the owner|not allowed/.test(e)

// Roles
await owner(async () => ok((await rows('select public.my_role() as r'))[0].r === 'owner', 'the owner is the owner'))
await studentA(async () => ok((await rows('select public.my_role() as r'))[0].r === 'student', 'everyone else is a student'))

// Members
await studentA(async () => {
  ok(denied(await err('select * from public.list_members()')), 'a student cannot list members')
  ok(denied(await err(`select public.add_member('x@example.com', '')`)), 'a student cannot invite')
  ok(denied(await err(`select public.remove_member('b@example.com')`)), 'a student cannot remove anyone')
  ok(denied(await err('select * from public.allowed_emails')), 'the allow-list itself stays unreadable')
  ok(denied(await err(`update public.allowed_emails set role = 'owner'`)), 'a student cannot promote themselves')
})
await owner(async () => {
  await db.query(`select public.add_member('  New@Example.com ', 'lab partner')`)
  const m = await rows('select * from public.list_members()')
  const n = m.find((x) => x.email === 'new@example.com')
  ok(m.length === 4 && n && n.role === 'student' && n.joined === false && m.find((x) => x.email === 'a@example.com').joined === true, 'the owner invites (lower-cased, always a student) and sees who has joined')
  ok((await err(`select public.add_member('not-an-address', '')`)).includes('e-mail'), 'a malformed address is refused')
  await db.query(`select public.remove_member('new@example.com')`)
  ok((await rows('select * from public.list_members()')).length === 3, 'and removes')
  ok((await err(`select public.remove_member('me@example.com')`)).includes('owner'), 'the owner cannot be removed from the app')
})

// Announcements and shared courses: everyone on the list reads, only the owner writes
await owner(async () => {
  await db.query(`insert into public.announcements (title, body) values ('Mid-sems', 'Start on the 3rd')`)
  await db.query(`insert into public.shared_courses (title, payload) values ('OS', '{"subject":{"name":"OS"}}')`)
})
await studentA(async () => {
  ok((await rows('select title from public.announcements'))[0]?.title === 'Mid-sems', 'students read announcements')
  ok((await rows('select title from public.shared_courses')).length === 1, 'and shared courses')
  ok(denied(await err(`insert into public.announcements (title) values ('fake')`)), 'but cannot post')
  ok(denied(await err(`insert into public.shared_courses (title, payload) values ('x', '{}')`)), 'or publish')
  ok(((await db.query(`update public.announcements set title = 'hacked'`)).affectedRows ?? 0) === 0, 'or change')
  ok(((await db.query(`delete from public.shared_courses`)).affectedRows ?? 0) === 0, 'or delete')
})
await owner(async () => {
  ok((await err(`insert into public.announcements (title) values ('')`)) !== '', 'an empty title is refused')
  ok((await err(`insert into public.shared_courses (title, payload) values ('big', jsonb_build_object('x', repeat('y', 600000)))`)) !== '', 'an oversized course is refused')
})

// Assigned tests: questions are visible, answers never, grading happens in the database
const Q = JSON.stringify([{ text: '2+2?', options: ['3', '4'] }, { text: 'FIFO is a…', options: ['queue', 'stack', 'tree'] }])
let test
await studentA(async () => ok(denied(await err('select public.create_assignment($1, null, $2::jsonb, $3::jsonb)', ['x', Q, '[1,0]'])), 'a student cannot set a test'))
await owner(async () => {
  test = (await rows('select public.create_assignment($1, $2, $3::jsonb, $4::jsonb) as id', ['Quiz 1', '2027-01-10', Q, '[1,0]']))[0].id
  ok(!!test, 'the owner sets a test')
  ok((await err('select public.create_assignment($1, null, $2::jsonb, $3::jsonb)', ['bad', Q, '[5,0]'])) !== '', 'an answer outside the options is refused')
  ok((await err('select public.create_assignment($1, null, $2::jsonb, $3::jsonb)', ['bad', Q, '[1]'])) !== '', 'every question needs an answer')
})
await studentA(async () => {
  ok((await rows('select title from public.assignments')).length === 1, 'a student sees the test')
  ok((await rows('select * from public.assignment_keys').catch(() => [])).length === 0, 'but not its answers')
  ok(denied(await err(`insert into public.assignment_results (assignment_id, user_id, answers, score, total) values ('${test}', '${A}', '[1,0]', 2, 2)`)), 'and cannot write a score directly')
  const r = (await rows('select public.submit_assignment($1, $2::jsonb) as r', [test, '[1,2]']))[0].r
  ok(r.score === 1 && r.total === 2, 'the database marks it')
  ok((await err('select public.submit_assignment($1, $2::jsonb)', [test, '[1,0]'])).includes('already'), 'one attempt only')
  ok(((await db.query('update public.assignment_results set score = 2').catch(() => ({ affectedRows: 0 }))).affectedRows ?? 0) === 0, 'a score cannot be edited')
})
await studentB(async () => {
  ok((await rows('select * from public.assignment_results')).length === 0, "a student sees no one else's result")
  ok((await err('select public.submit_assignment($1, $2::jsonb)', [test, '[1]'])) !== '', 'a short answer sheet is refused')
  ok((await rows('select * from public.subjects')).length === 0, "still sees no one else's private data")
})
await owner(async () => {
  const r = await rows('select * from public.assignment_results')
  ok(r.length === 1 && r[0].score === 1 && r[0].email === 'a@example.com', 'the owner sees submitted results, and whose')
  ok((await rows('select * from public.subjects')).length === 0, "but not a student's private data")
  await db.query('update public.assignments set closed = true where id = $1', [test])
})
await studentB(async () => ok((await err('select public.submit_assignment($1, $2::jsonb)', [test, '[1,0]'])).includes('closed'), 'a closed test takes no more answers'))

// A removed account gets nothing
await as(B, 'gone@example.com', async () => {
  ok((await rows('select * from public.announcements')).length === 0 && (await rows('select * from public.assignments')).length === 0, 'someone off the list sees nothing shared')
  ok((await err('select public.submit_assignment($1, $2::jsonb)', [test, '[1,0]'])) !== '', 'and submits nothing')
})

// Signed out
await db.exec('set role anon')
ok(denied(await err('select * from public.announcements')) && denied(await err('select public.my_role()')) && denied(await err('select public.delete_my_account()')), 'signed-out visitors reach nothing')
await db.exec('reset role')

// The owner's check script stays all OK with the group features installed
const verify = read('../../supabase/verify.sql')
const check = async () => { const r = await db.exec(verify); return r[r.length - 1].rows.filter((x) => x.result !== 'OK').map((x) => x.id) }
ok((await check()).length === 0, `verify.sql passes (${await check()})`)
await db.exec(`create policy "oops" on public.assignment_keys for select to authenticated using ((select public.is_member()))`)
ok((await check()).includes('group'), 'and notices if students could read test answers')
await db.exec('drop policy "oops" on public.assignment_keys')
await db.exec(`create policy "oops" on public.announcements for insert to authenticated with check ((select public.is_member()))`)
ok((await check()).includes('group'), 'or post announcements')
await db.exec('drop policy "oops" on public.announcements')

// Deleting an account takes its data with it and nothing else
await owner(async () => ok((await err('select public.delete_my_account()')).includes('owner'), 'the only owner cannot delete the account while others depend on it'))
await studentA(async () => db.query('select public.delete_my_account()'))
const n = async (t) => (await rows(`select count(*)::int as n from ${t}`))[0].n
ok(await n('auth.users') === 2 && await n('public.subjects') === 0 && await n('public.assignment_results') === 0, 'a deleted account takes its data and results')
ok((await rows(`select * from public.allowed_emails where email = 'a@example.com'`)).length === 0, 'and its place on the list')
ok(await n('public.announcements') === 1, 'shared material stays')

// Undo
await db.exec(read('../../supabase/migrations/001_group_down.sql'))
const left = await rows(`select tablename from pg_tables where schemaname = 'public' and tablename in ('announcements','shared_courses','assignments','assignment_keys','assignment_results')`)
ok(left.length === 0 && await n('public.profiles') === 2 && await n('public.allowed_emails') === 2, 'the down migration removes only what it added')
ok((await check()).length === 0, 'and the database checks OK afterwards')

console.log(fails ? `${fails} FAILED` : 'ALL PASSED')
process.exit(fails ? 1 : 0)
