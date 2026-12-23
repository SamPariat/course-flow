-- CourseFlow: check the privacy rules on the live project.
-- Paste the whole file into Supabase → SQL Editor and run it. Every row should say OK.
-- It only reads: the one temporary table it makes disappears with the session, and no data is changed.

drop table if exists pg_temp.cf_verify;
create temporary table cf_verify (n int, id text, check_name text, passed boolean, detail text);

do $verify$
declare
  bad text;
  member_email text;
  owner_id uuid;
  t record;
  c bigint;
  seen_other bigint := 0;
  seen_removed bigint := 0;
  leaked text := '';
  -- The group features (migrations/001_group.sql) are read by everyone on the list and written by the owner,
  -- so they have their own rule (check 9) instead of "only your own rows".
  shared text[] := array['announcements', 'shared_courses', 'assignments', 'assignment_keys', 'assignment_results'];
begin
  select string_agg(cl.relname, ', ' order by cl.relname) into bad
  from pg_class cl join pg_namespace ns on ns.oid = cl.relnamespace
  where ns.nspname = 'public' and cl.relkind in ('r', 'p') and not cl.relrowsecurity;
  insert into cf_verify values (1, 'rls', 'Row level security is on for every table', bad is null, coalesce('off on: ' || bad, ''));

  select string_agg(cl.relname, ', ' order by cl.relname) into bad
  from pg_class cl join pg_namespace ns on ns.oid = cl.relnamespace
  where ns.nspname = 'public' and cl.relkind in ('r', 'p', 'v', 'm')
    and has_table_privilege('anon', cl.oid, 'select, insert, update, delete');
  insert into cf_verify values (2, 'anon', 'Signed-out visitors can reach no table or view', bad is null, coalesce('open to anon: ' || bad, ''));

  select string_agg(p.tablename || ' "' || p.policyname || '"', ', ' order by p.tablename) into bad
  from pg_policies p
  where p.schemaname = 'public' and not (p.tablename = any (shared))
    and (p.roles && array['public', 'anon']::name[]
      or (p.cmd in ('SELECT', 'UPDATE', 'DELETE', 'ALL') and (coalesce(p.qual, '') not like '%user_id%' or coalesce(p.qual, '') not like '%is_member%'))
      -- what is written must belong to the writer; for an update, USING above already requires membership
      or (p.cmd in ('INSERT', 'UPDATE', 'ALL') and coalesce(p.with_check, p.qual, '') not like '%user_id%')
      or (p.cmd in ('INSERT', 'ALL') and coalesce(p.with_check, p.qual, '') not like '%is_member%'));
  insert into cf_verify values (3, 'policies', 'Every policy checks the owner and the allow-list', bad is null, coalesce('check these policies: ' || bad, ''));

  insert into cf_verify values (4, 'allow-list', 'Users cannot read or change the allow-list',
    not has_table_privilege('authenticated', 'public.allowed_emails', 'select, insert, update, delete'), '');

  select count(*) into c from pg_trigger
  where tgrelid = 'auth.users'::regclass and tgname = 'semester_garden_guard_new_user' and tgenabled <> 'D';
  insert into cf_verify values (5, 'guard', 'New accounts are refused for e-mails not on the list', c = 1,
    case when c = 1 then '' else 'the sign-up guard is missing: run schema.sql again' end);

  select string_agg(cl.relname, ', ') into bad
  from pg_class cl join pg_namespace ns on ns.oid = cl.relnamespace
  where ns.nspname = 'public' and cl.relkind = 'v'
    and not coalesce(cl.reloptions, '{}') && array['security_invoker=true', 'security_invoker=on'];
  insert into cf_verify values (6, 'views', 'Views use the reader''s permissions', bad is null, coalesce('fix: ' || bad, ''));

  select string_agg(u.email, ', ') into bad from auth.users u
  where not exists (select 1 from public.allowed_emails a where a.email = lower(coalesce(u.email, '')));
  insert into cf_verify values (7, 'accounts', 'Every account is on the allow-list', bad is null, coalesce('not listed (they see no data): ' || bad, ''));

  -- Try it: act as a second listed account, then as a removed account asking for the owner's own rows.
  -- (an address that is on the list but is not the owner, who may see test results)
  select a.email into member_email from public.allowed_emails a order by coalesce(to_jsonb(a) ->> 'role', '') = 'owner' limit 1;
  select s.user_id into owner_id from public.subjects s group by s.user_id order by count(*) desc limit 1;
  for t in
    select cl.relname from pg_class cl join pg_namespace ns on ns.oid = cl.relnamespace
    where ns.nspname = 'public' and cl.relkind in ('r', 'p')
      and has_table_privilege('authenticated', cl.oid, 'select')
      and not (cl.relname = any (shared))
      and exists (select 1 from pg_attribute a where a.attrelid = cl.oid and a.attname = 'user_id' and not a.attisdropped)
  loop
    perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', true);
    perform set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-000000000001', 'email', member_email)::text, true);
    execute 'set local role authenticated';
    execute format('select count(*) from public.%I', t.relname) into c;
    execute 'reset role';
    seen_other := seen_other + c;
    if c > 0 then leaked := leaked || t.relname || ' '; end if;

    perform set_config('request.jwt.claim.sub', coalesce(owner_id::text, ''), true);
    perform set_config('request.jwt.claims', json_build_object('sub', owner_id, 'email', 'removed@invalid.example')::text, true);
    execute 'set local role authenticated';
    execute format('select count(*) from public.%I', t.relname) into c;
    execute 'reset role';
    seen_removed := seen_removed + c;
    if c > 0 then leaked := leaked || t.relname || ' '; end if;
  end loop;
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
  insert into cf_verify values (8, 'other-account', 'Another account, or a removed one, sees none of your rows',
    seen_other = 0 and seen_removed = 0,
    case when seen_other = 0 and seen_removed = 0 then case when owner_id is null then 'no saved data yet, so this proves little: sync first' else '' end
         else 'rows visible in: ' || leaked end);

  select string_agg(p.tablename || ' "' || p.policyname || '"', ', ' order by p.tablename) into bad
  from pg_policies p
  where p.schemaname = 'public' and p.tablename = any (shared)
    and (p.roles && array['public', 'anon']::name[]
      or p.cmd = 'ALL'
      -- only the owner writes
      or (p.cmd = 'INSERT' and coalesce(p.with_check, '') not like '%is_owner%')
      or (p.cmd in ('UPDATE', 'DELETE') and coalesce(p.qual, '') not like '%is_owner%')
      -- answers are the owner's alone; a result is its writer's and the owner's; the rest is for the list
      or (p.cmd = 'SELECT' and p.tablename = 'assignment_keys' and coalesce(p.qual, '') not like '%is_owner%')
      or (p.cmd = 'SELECT' and p.tablename = 'assignment_results' and (coalesce(p.qual, '') not like '%user_id%' or coalesce(p.qual, '') not like '%is_owner%'))
      or (p.cmd = 'SELECT' and p.tablename not in ('assignment_keys', 'assignment_results') and coalesce(p.qual, '') not like '%is_member%'));
  if to_regclass('public.assignment_results') is not null
     and has_table_privilege('authenticated', 'public.assignment_results', 'insert, update') then
    bad := concat_ws(', ', bad, 'assignment_results can be written directly');
  end if;
  insert into cf_verify values (9, 'group', 'Shared material is written only by the owner, and test answers stay hidden', bad is null, coalesce('check: ' || bad, ''));
end
$verify$;

select id, check_name, case when passed then 'OK' else 'PROBLEM' end as result, detail from cf_verify order by n;
