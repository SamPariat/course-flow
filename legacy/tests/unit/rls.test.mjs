// Applies supabase/schema.sql to a real PostgreSQL (PGlite) with Supabase's auth helpers stubbed,
// then checks the privacy rules: own rows only, allow-list required, no anonymous access, sign-up guard.
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'

let fails = 0
const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m) } else console.log('ok  ', m) }
const db = new PGlite()

await db.exec(`
  create role anon nologin; create role authenticated nologin; create role supabase_auth_admin nologin;
  create schema auth;
  grant usage on schema auth to anon, authenticated;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  grant execute on function auth.uid(), auth.jwt() to anon, authenticated;
  grant usage on schema public to anon, authenticated;
`)
const sql = readFileSync(new URL('../../supabase/schema.sql', import.meta.url), 'utf8')
await db.exec(sql)
ok(true, 'schema applies cleanly')
await db.exec(sql)
ok(true, 'schema can be run a second time')

const ME = '11111111-1111-1111-1111-111111111111', FRIEND = '22222222-2222-2222-2222-222222222222', STRANGER = '33333333-3333-3333-3333-333333333333'
await db.exec(`insert into public.allowed_emails (email) values ('me@example.com'), ('friend@example.com')`)
await db.exec(`insert into auth.users (id, email) values ('${ME}', 'me@example.com'), ('${FRIEND}', 'Friend@Example.com')`)
let refused = ''
try { await db.exec(`insert into auth.users (id, email) values ('${STRANGER}', 'stranger@example.com')`) } catch (e) { refused = e.message }
ok(refused.includes('not allowed'), `an e-mail not on the allow-list cannot get an account (${refused})`)
ok((await db.query('select count(*)::int as n from public.profiles')).rows[0].n === 2, 'profiles created for the two members')

async function as(uid, email, fn) {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${uid}', false); select set_config('request.jwt.claims', '${JSON.stringify({ sub: uid, email })}', false);`)
  try { return await fn() } finally { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false); select set_config('request.jwt.claims', '', false);`) }
}
const err = async (p) => { try { await p; return '' } catch (e) { return e.message } }

// Me: write a subject, a plan and a task.
await as(ME, 'me@example.com', async () => {
  await db.exec(`insert into public.subjects (id, name, slot, sort_order) values ('os', 'Operating Systems', 1, 1)`)
  await db.exec(`insert into public.study_plans (id, position, name, status, scope, original_start, original_end, current_start, current_end) values ('p1', 0, 'Mine', 'active', '{}', '2026-12-01', '2026-12-30', '2026-12-01', '2026-12-30')`)
  await db.exec(`insert into public.scheduled_tasks (id, position, plan_id, title, kind, task_date, original_date, estimate_min, done_min, status) values ('k1', 0, 'p1', 'Read', 'reading', '2026-12-01', '2026-12-01', 60, 0, 'pending')`)
  const r = await db.query('select user_id from public.subjects')
  ok(r.rows.length === 1 && r.rows[0].user_id === ME, 'user_id defaults to the signed-in user')
})

// Friend: cannot see, change or delete my rows, and cannot write rows as me.
await as(FRIEND, 'friend@example.com', async () => {
  ok((await db.query('select * from public.subjects')).rows.length === 0, "a friend sees none of my subjects")
  ok((await db.query('select * from public.scheduled_tasks')).rows.length === 0, "a friend sees none of my tasks")
  const u = await db.query(`update public.study_plans set name = 'hacked' where id = 'p1'`)
  ok((u.affectedRows ?? 0) === 0, 'a friend cannot update my plan')
  const d = await db.query(`delete from public.scheduled_tasks where id = 'k1'`)
  ok((d.affectedRows ?? 0) === 0, 'a friend cannot delete my task')
  const e = await err(db.exec(`insert into public.subjects (user_id, id, name, slot, sort_order) values ('${ME}', 'x', 'Planted', 0, 0)`))
  ok(e.includes('row-level security'), `a friend cannot insert rows as me (${e.slice(0, 60)})`)
  await db.exec(`insert into public.subjects (id, name, slot, sort_order) values ('os', 'Friend OS', 2, 1)`)
  ok((await db.query('select name from public.subjects')).rows[0].name === 'Friend OS', 'a friend has their own subject with the same id')
})
await as(ME, 'me@example.com', async () => {
  const r = await db.query(`select name from public.study_plans where id = 'p1'`)
  ok(r.rows[0].name === 'Mine', 'my plan is unchanged')
  ok((await db.query('select * from public.subjects')).rows.length === 1, 'I still see only my subject')
  // Constraints and cascades.
  const bad = await err(db.exec(`insert into public.scheduled_tasks (id, position, plan_id, title, kind, task_date, original_date, estimate_min, done_min, status) values ('k2', 1, 'p1', 'X', 'reading', '2026-12-01', '2026-12-01', 60, 0, 'finished')`))
  ok(bad.includes('check constraint'), 'an unknown task status is refused')
  const orphan = await err(db.exec(`insert into public.scheduled_tasks (id, position, plan_id, title, kind, task_date, original_date, estimate_min, done_min, status) values ('k3', 1, 'nope', 'X', 'reading', '2026-12-01', '2026-12-01', 60, 0, 'pending')`))
  ok(orphan.includes('foreign key'), 'a task for a plan that does not exist is refused')
  await db.exec(`insert into public.rescheduled_activities (id, task_id, seq, from_date, to_date) values ('k1:0', 'k1', 0, '2026-12-01', '2026-12-02')`)
  await db.exec(`delete from public.study_plans where id = 'p1'`)
  ok((await db.query('select count(*)::int as n from public.scheduled_tasks')).rows[0].n === 0 && (await db.query('select count(*)::int as n from public.rescheduled_activities')).rows[0].n === 0, "deleting a plan deletes its tasks and their moves")
})

// Removed from the allow-list: no access, even to their own rows.
await db.exec(`delete from public.allowed_emails where email = 'friend@example.com'`)
await as(FRIEND, 'friend@example.com', async () => {
  ok((await db.query('select * from public.subjects')).rows.length === 0, 'off the allow-list: own rows hidden')
  const e = await err(db.exec(`insert into public.subjects (id, name, slot, sort_order) values ('cn', 'CN', 3, 2)`))
  ok(e.includes('row-level security'), 'off the allow-list: cannot write')
})

// Anonymous requests: no table access at all; the allow-list is closed to everyone but the owner.
await db.exec(`set role anon`)
ok((await err(db.query('select * from public.subjects'))).includes('permission denied'), 'anonymous: permission denied on data tables')
await db.exec('reset role')
await as(ME, 'me@example.com', async () => {
  ok((await err(db.query('select * from public.allowed_emails'))).includes('permission denied'), 'members cannot read the allow-list')
  ok((await db.query('select * from public.playlists')).rows.length === 0 && (await db.query('select * from public.plan_milestones')).rows.length === 0, 'views run with the caller’s rights')
})

console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED')
process.exit(fails ? 1 : 0)
