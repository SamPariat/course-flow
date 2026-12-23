-- CourseFlow migration 001: owner and student roles, members, announcements, shared courses, assigned tests and
-- account deletion. Run it once in the Supabase SQL editor, after schema.sql. It can be run again safely.
--
-- It only adds: one column on allowed_emails (role, default 'student'), five new tables and a few functions. No
-- existing table is dropped or rewritten, and nobody's private study data becomes visible to anyone else.
-- To undo it, run 001_group_down.sql (that deletes what was put in the five new tables).
--
-- Then make yourself the owner (your own lower-case e-mail):
--   update public.allowed_emails set role = 'owner' where email = 'you@example.com';

begin;

alter table public.allowed_emails add column if not exists role text not null default 'student';
alter table public.allowed_emails drop constraint if exists allowed_emails_role_check;
alter table public.allowed_emails add constraint allowed_emails_role_check check (role in ('owner', 'student'));

create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.allowed_emails a where a.email = lower(coalesce(auth.jwt() ->> 'email', '')) and a.role = 'owner');
$$;

create or replace function public.my_role() returns text
language sql stable security definer set search_path = ''
as $$
  select a.role from public.allowed_emails a where a.email = lower(coalesce(auth.jwt() ->> 'email', ''));
$$;

-- Members. The allow-list keeps no policies: the owner reaches it only through these functions.
create or replace function public.list_members()
returns table (email text, role text, note text, added_at timestamptz, joined boolean)
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_owner() then raise exception 'Only the owner can do this.' using errcode = '42501'; end if;
  return query
    select a.email, a.role, a.note, a.added_at, exists (select 1 from auth.users u where lower(u.email) = a.email)
    from public.allowed_emails a order by a.added_at, a.email;
end;
$$;

create or replace function public.add_member(p_email text, p_note text default null) returns void
language plpgsql security definer set search_path = ''
as $$
declare e text := lower(trim(p_email));
begin
  if not public.is_owner() then raise exception 'Only the owner can do this.' using errcode = '42501'; end if;
  if e !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' or length(e) > 254 then raise exception 'That is not an e-mail address.'; end if;
  insert into public.allowed_emails (email, note) values (e, left(p_note, 200))
  on conflict (email) do update set note = excluded.note;
end;
$$;

create or replace function public.remove_member(p_email text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_owner() then raise exception 'Only the owner can do this.' using errcode = '42501'; end if;
  if exists (select 1 from public.allowed_emails a where a.email = lower(trim(p_email)) and a.role = 'owner') then
    raise exception 'The owner cannot be removed here.';
  end if;
  delete from public.allowed_emails a where a.email = lower(trim(p_email));
end;
$$;

-- Deleting your own account. Every table refers to auth.users with "on delete cascade", so your data goes with it.
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = ''
as $$
declare e text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  if auth.uid() is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if public.is_owner()
     and not exists (select 1 from public.allowed_emails a where a.role = 'owner' and a.email <> e)
     and exists (select 1 from public.allowed_emails a where a.email <> e) then
    raise exception 'You are the only owner and others still use this app. Make someone else owner first, or remove them.';
  end if;
  delete from auth.users u where u.id = auth.uid();
  delete from public.allowed_emails a where a.email = e;
end;
$$;

-- Shared material: everyone on the allow-list reads it, only the owner writes it.
create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 200),
  body text not null default '' check (char_length(body) <= 5000),
  created_at timestamptz not null default now()
);
create table if not exists public.shared_courses (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 200),
  payload jsonb not null check (octet_length(payload::text) <= 500000),
  created_at timestamptz not null default now()
);
create table if not exists public.assignments (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 200),
  due_date date,
  questions jsonb not null check (octet_length(questions::text) <= 200000),
  closed boolean not null default false,
  created_at timestamptz not null default now()
);
-- The answers are kept apart so that reading a test can never reveal them.
create table if not exists public.assignment_keys (
  assignment_id uuid primary key references public.assignments (id) on delete cascade,
  answers jsonb not null
);
create table if not exists public.assignment_results (
  assignment_id uuid not null references public.assignments (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  email text,
  answers jsonb not null,
  score integer not null,
  total integer not null,
  submitted_at timestamptz not null default now(),
  primary key (assignment_id, user_id)
);
create index if not exists assignment_results_user on public.assignment_results (user_id);

do $$
declare t text;
begin
  foreach t in array array['announcements', 'shared_courses', 'assignments', 'assignment_keys', 'assignment_results'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated, public', t);
  end loop;
  foreach t in array array['announcements', 'shared_courses', 'assignments'] loop
    execute format('drop policy if exists "group: members read" on public.%I', t);
    execute format('create policy "group: members read" on public.%I for select to authenticated using ((select public.is_member()))', t);
    execute format('drop policy if exists "group: owner adds" on public.%I', t);
    execute format('create policy "group: owner adds" on public.%I for insert to authenticated with check ((select public.is_owner()))', t);
    execute format('drop policy if exists "group: owner changes" on public.%I', t);
    execute format('create policy "group: owner changes" on public.%I for update to authenticated using ((select public.is_owner())) with check ((select public.is_owner()))', t);
    execute format('drop policy if exists "group: owner removes" on public.%I', t);
    execute format('create policy "group: owner removes" on public.%I for delete to authenticated using ((select public.is_owner()))', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

drop policy if exists "group: owner reads keys" on public.assignment_keys;
create policy "group: owner reads keys" on public.assignment_keys for select to authenticated using ((select public.is_owner()));
grant select on public.assignment_keys to authenticated;

-- A result is written only by submit_assignment below. The owner may delete one to allow another attempt.
drop policy if exists "group: own or owner reads results" on public.assignment_results;
create policy "group: own or owner reads results" on public.assignment_results for select to authenticated
  using ((user_id = (select auth.uid()) and (select public.is_member())) or (select public.is_owner()));
drop policy if exists "group: owner removes results" on public.assignment_results;
create policy "group: owner removes results" on public.assignment_results for delete to authenticated using ((select public.is_owner()));
grant select, delete on public.assignment_results to authenticated;

-- questions: [{ "text": "…", "options": ["…", "…"] }]; answers: [index of the right option, one per question].
create or replace function public.create_assignment(p_title text, p_due date, p_questions jsonb, p_answers jsonb) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  new_id uuid;
  n integer;
  i integer;
  q jsonb;
  a jsonb;
begin
  if not public.is_owner() then raise exception 'Only the owner can do this.' using errcode = '42501'; end if;
  if jsonb_typeof(p_questions) <> 'array' or jsonb_typeof(p_answers) <> 'array' then raise exception 'A test needs questions and answers.'; end if;
  n := jsonb_array_length(p_questions);
  if n < 1 or n > 100 or jsonb_array_length(p_answers) <> n then raise exception 'A test needs 1 to 100 questions, each with an answer.'; end if;
  for i in 0 .. n - 1 loop
    q := p_questions -> i;
    a := p_answers -> i;
    if coalesce(q ->> 'text', '') = '' or coalesce(jsonb_typeof(q -> 'options'), '') <> 'array' or jsonb_array_length(q -> 'options') not between 2 and 8 then
      raise exception 'Question % needs its text and 2 to 8 options.', i + 1;
    end if;
    if jsonb_typeof(a) <> 'number' or (a #>> '{}') !~ '^[0-7]$' or (a #>> '{}')::integer >= jsonb_array_length(q -> 'options') then
      raise exception 'Question % has no right option marked.', i + 1;
    end if;
  end loop;
  insert into public.assignments (title, due_date, questions) values (p_title, p_due, p_questions) returning id into new_id;
  insert into public.assignment_keys (assignment_id, answers) values (new_id, p_answers);
  return new_id;
end;
$$;

-- One attempt, marked here so that neither the answers nor the score pass through the browser.
create or replace function public.submit_assignment(p_id uuid, p_answers jsonb) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  keys jsonb;
  is_closed boolean;
  n integer;
  right_count integer := 0;
  i integer;
begin
  if auth.uid() is null or not public.is_member() then raise exception 'You are not allowed to take this test.' using errcode = '42501'; end if;
  select a.closed, k.answers into is_closed, keys from public.assignments a join public.assignment_keys k on k.assignment_id = a.id where a.id = p_id;
  if keys is null then raise exception 'That test no longer exists.'; end if;
  if is_closed then raise exception 'This test is closed.'; end if;
  n := jsonb_array_length(keys);
  if jsonb_typeof(p_answers) <> 'array' or jsonb_array_length(p_answers) <> n then raise exception 'Answer sheet does not match the test.'; end if;
  for i in 0 .. n - 1 loop
    if p_answers -> i = keys -> i then right_count := right_count + 1; end if;
  end loop;
  begin
    insert into public.assignment_results (assignment_id, user_id, email, answers, score, total)
    values (p_id, auth.uid(), lower(auth.jwt() ->> 'email'), p_answers, right_count, n);
  exception when unique_violation then
    raise exception 'You have already submitted this test.';
  end;
  return jsonb_build_object('score', right_count, 'total', n);
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.is_owner()', 'public.my_role()', 'public.list_members()', 'public.add_member(text, text)', 'public.remove_member(text)',
    'public.delete_my_account()', 'public.create_assignment(text, date, jsonb, jsonb)', 'public.submit_assignment(uuid, jsonb)']
  loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

commit;
