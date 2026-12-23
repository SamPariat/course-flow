// supabase/verify.sql is what the owner runs on the live project: it must pass on a correct database and
// report a PROBLEM for each way the privacy rules can be broken.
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
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
await db.exec(read('../../supabase/schema.sql'))
const ME = '11111111-1111-1111-1111-111111111111'
await db.exec(`insert into public.allowed_emails (email) values ('me@example.com');
  insert into auth.users (id, email) values ('${ME}', 'me@example.com');
  insert into public.subjects (user_id, id, name, slot, sort_order) values ('${ME}', 'os', 'Operating Systems', 1, 1);`)

const verify = read('../../supabase/verify.sql')
async function problems() {
  const results = await db.exec(verify)
  const rows = results[results.length - 1].rows
  return { rows, bad: rows.filter((r) => r.result !== 'OK').map((r) => r.id) }
}
const expect = async (label, ids) => {
  const { rows, bad } = await problems()
  ok(JSON.stringify(bad) === JSON.stringify(ids), `${label}: ${bad.length ? rows.filter((r) => r.result !== 'OK').map((r) => `${r.id} (${r.detail})`).join('; ') : 'all OK'}`)
}

await expect('a correct database', [])
await db.exec('alter table public.subjects disable row level security')
await expect('row level security switched off', ['rls', 'other-account'])
await db.exec('alter table public.subjects enable row level security')
await db.exec('create policy "oops" on public.subjects for select to authenticated using (true)')
await expect('a policy that lets everyone read', ['policies', 'other-account'])
await db.exec('drop policy "oops" on public.subjects')
await db.exec('grant select on public.subjects to anon')
await expect('signed-out visitors granted a table', ['anon'])
await db.exec('revoke select on public.subjects from anon')
await db.exec('grant select on public.allowed_emails to authenticated')
await expect('users can read the allow-list', ['allow-list'])
await db.exec('revoke select on public.allowed_emails from authenticated')
await db.exec('drop trigger semester_garden_guard_new_user on auth.users')
await db.exec(`insert into auth.users (id, email) values ('99999999-9999-9999-9999-999999999999', 'who@example.com')`)
await expect('sign-up guard removed and an unlisted account exists', ['guard', 'accounts'])

console.log(fails ? `${fails} FAILED` : 'ALL PASSED')
process.exit(fails ? 1 : 0)
