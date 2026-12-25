-- cspell:words Funda NPTEL Rajib Saket errcode hashtextextended plpgsql regclass rolname stmts
-- People, the ways they get in, the shared courses, the switches and the audit log, with who may reach which row.
--
-- The API connects as the user that owns these tables, then takes one of two roles for each transaction:
--   courseflow_app   somebody signed in. Who it is stands in the setting app.user_id.
--   courseflow_auth  somebody signing in. It reaches only what signing in needs.
-- Every table has row level security. It is forced where the owner has no reason to read: forcing `users` would blind the
-- functions below that have to read it, and forcing the catalogue or the switches would stop later migrations seeding them.

-- What the SQL linter is told not to ask for here: goose runs this file in one transaction, and every table is new and
-- empty, so no index can hold anybody up. The small numbers are bounded by their own checks.
-- squawk-ignore-file prefer-robust-stmts, require-concurrent-index-creation, prefer-bigint-over-int, prefer-bigint-over-smallint

-- +goose Up
set local lock_timeout = '2s';
set local statement_timeout = '30s';

-- Roles belong to the whole server, so another database on it may already have made them.
-- +goose StatementBegin
do $$
begin
  if not exists (select 1 from pg_catalog.pg_roles where rolname = 'courseflow_app') then
    create role courseflow_app nologin;
  end if;
  if not exists (select 1 from pg_catalog.pg_roles where rolname = 'courseflow_auth') then
    create role courseflow_auth nologin;
  end if;
exception
  when duplicate_object or unique_violation then null;
end
$$;
-- +goose StatementEnd

-- "set local role" needs the SET option, which a role's creator does not have on its own since PostgreSQL 16. Granting
-- only when it is missing matters: a grant, even of what is there, holds the role for the whole server until this file
-- is committed, and another database that is being migrated would wait for it and give up.
-- +goose StatementBegin
do $$
begin
  if not pg_has_role(current_user, 'courseflow_app', 'set') then
    grant courseflow_app to current_user with inherit false, set true;
  end if;
  if not pg_has_role(current_user, 'courseflow_auth', 'set') then
    grant courseflow_auth to current_user with inherit false, set true;
  end if;
end
$$;
-- +goose StatementEnd

grant usage on schema courseflow to courseflow_app, courseflow_auth;

-- The history of migrations is in this schema too. Only its owner uses it.
-- +goose StatementBegin
do $$
begin
  if to_regclass('courseflow.goose_db_version') is not null then
    alter table courseflow.goose_db_version enable row level security;
  end if;
end
$$;
-- +goose StatementEnd

create function courseflow.uid() returns uuid language sql stable as
$$ select nullif(current_setting('app.user_id', true), '')::uuid $$;

-- ------------------------------------------------------------------ people

create table courseflow.users (
  id               uuid primary key default gen_random_uuid(),
  email            text not null unique check (email = lower(email) and char_length(email) between 3 and 254),
  display_name     text not null check (char_length(display_name) <= 200),
  role             text not null default 'student' check (role in ('owner', 'student')),
  status           text not null default 'active' check (status in ('active', 'suspended')),
  time_zone        text not null default 'Asia/Kolkata' check (char_length(time_zone) between 1 and 64),
  day_ends_hour    smallint not null default 4 check (day_ends_hour between 0 and 6),
  -- False for somebody who typed the address themselves after opening a class link.
  email_confirmed  boolean not null,
  created_at       timestamptz not null default now(),
  last_seen_at     timestamptz
);
create index users_newest on courseflow.users (created_at desc, id desc);

-- Security definer, so that policies on `users` can ask without going round in a circle.
create function courseflow.is_owner() returns boolean language sql stable security definer set search_path = '' as
$$
  select exists (
    select 1 from courseflow.users
    where id = courseflow.uid() and role = 'owner' and status = 'active'
  )
$$;

-- There is always an owner who can sign in. Two owners who remove each other at once take turns at the lock, and the
-- second then finds nobody left.
-- +goose StatementBegin
create function courseflow.keep_an_owner() returns trigger language plpgsql security definer set search_path = '' as
$$
begin
  if old.role = 'owner' and old.status = 'active' then
    if tg_op = 'UPDATE' then
      if new.role = 'owner' and new.status = 'active' then
        return new;
      end if;
    end if;

    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('courseflow.owners', 0));

    if not exists (
      select 1 from courseflow.users where role = 'owner' and status = 'active' and id <> old.id
    ) then
      raise exception 'the last owner stays' using errcode = 'restrict_violation';
    end if;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;

  return new;
end
$$;
-- +goose StatementEnd

create trigger keep_an_owner before update of role, status or delete on courseflow.users
  for each row execute function courseflow.keep_an_owner();

-- Signing in may make the first owner and no other, also when two try at once.
-- +goose StatementBegin
create function courseflow.only_a_first_owner() returns trigger language plpgsql set search_path = '' as
$$
begin
  if current_user = 'courseflow_auth' then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('courseflow.owners', 0));

    if exists (select 1 from courseflow.users where role = 'owner') then
      raise exception 'there is an owner already' using errcode = 'unique_violation';
    end if;
  end if;

  return new;
end
$$;
-- +goose StatementEnd

create trigger only_a_first_owner before insert on courseflow.users
  for each row when (new.role = 'owner') execute function courseflow.only_a_first_owner();

-- ------------------------------------------------------------------ courses

create table courseflow.catalog_courses (
  id         text primary key check (id ~ '^[a-z0-9_]{1,40}$'),
  position   integer not null unique check (position >= 1),
  name       text not null check (char_length(name) between 1 and 200),
  colour     text not null check (colour ~ '^#[0-9A-Fa-f]{6}$'),
  visibility text not null default 'everyone' check (visibility in ('everyone', 'assigned'))
);

-- From data/catalog/courses.json. A test keeps the two the same.
insert into courseflow.catalog_courses (id, position, name, colour) values
  ('se_nptel', 1, 'Software Engineering (NPTEL · Prof. Rajib Mall)', '#d28e05'),
  ('cn_full', 2, 'Computer Networks (Neso Full - 8 Ch)', '#e24d8b'),
  ('os_full', 3, 'Operating System (Neso Full - 12 Ch)', '#e76624'),
  ('adc_ef', 4, 'Analog & Digital Comm (Engineering Funda)', '#00a888'),
  ('ab_dsa_algo', 5, 'DAA — Abdul Bari C++ DSA → Algorithms', '#338ced'),
  ('adc', 6, 'Analog & Digital Communication (Saket Sir)', '#00a888'),
  ('os_gate', 7, 'Operating System (GATE 2022)', '#e76624'),
  ('os_yt', 8, 'Operating System (YouTube Free)', '#e76624'),
  ('cn_yt', 9, 'Computer Networks (YouTube Free)', '#e24d8b'),
  ('striver', 10, 'DAA — Striver''s A2Z-DSA Playlist', '#338ced'),
  ('ab_yt_only', 11, 'DAA — Abdul Bari Algorithms Only (YT)', '#338ced');

create table courseflow.course_members (
  user_id    uuid not null references courseflow.users (id) on delete cascade,
  course_id  text not null references courseflow.catalog_courses (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, course_id)
);
create index course_members_course on courseflow.course_members (course_id);

create table courseflow.course_editors (
  user_id   uuid not null references courseflow.users (id) on delete cascade,
  course_id text not null references courseflow.catalog_courses (id) on delete cascade,
  material  boolean not null default false,
  tests     boolean not null default false,
  grades    boolean not null default false,
  primary key (user_id, course_id)
);
create index course_editors_course on courseflow.course_editors (course_id);

-- ------------------------------------------------------------------ getting in

-- Apart from the person, so that no role that reads people can read these. One each, and it goes with the person. The
-- check is there so that nothing but an argon2id hash can be written, whatever the API does.
create table courseflow.passwords (
  user_id    uuid primary key references courseflow.users (id) on delete cascade,
  hash       text not null check (hash like '$argon2id$%' and char_length(hash) <= 256),
  updated_at timestamptz not null
);

create table courseflow.invites (
  id           uuid primary key default gen_random_uuid(),
  kind         text not null check (kind in ('personal', 'class', 'sign_in')),
  token_hash   bytea not null unique check (octet_length(token_hash) = 32),
  email        text check (email = lower(email) and char_length(email) between 3 and 254),
  display_name text check (char_length(display_name) <= 200),
  label        text check (char_length(label) <= 80),
  person_id    uuid references courseflow.users (id) on delete cascade,
  uses         integer not null default 0,
  max_uses     integer not null check (max_uses between 1 and 500),
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null,
  revoked_at   timestamptz,
  created_by   uuid references courseflow.users (id) on delete set null,
  check (uses between 0 and max_uses),
  check (kind <> 'personal' or email is not null),
  check (kind <> 'sign_in' or person_id is not null)
);
create index invites_email on courseflow.invites (email) where email is not null;
create index invites_person on courseflow.invites (person_id) where person_id is not null;
create index invites_newest on courseflow.invites (created_at desc);
create index invites_creator on courseflow.invites (created_by) where created_by is not null;

create table courseflow.invite_courses (
  invite_id uuid not null references courseflow.invites (id) on delete cascade,
  course_id text not null references courseflow.catalog_courses (id) on delete cascade,
  primary key (invite_id, course_id)
);

create table courseflow.login_sessions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references courseflow.users (id) on delete cascade,
  token_hash   bytea not null unique check (octet_length(token_hash) = 32),
  created_at   timestamptz not null default now(),
  last_used_at timestamptz not null default now(),
  expires_at   timestamptz not null
);
create index login_sessions_user on courseflow.login_sessions (user_id);

create table courseflow.device_links (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references courseflow.users (id) on delete cascade,
  code_hash  bytea not null unique check (octet_length(code_hash) = 32),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index device_links_user on courseflow.device_links (user_id);

-- Whom a try counts for, a caller or an address or both, is kept as a hash: the count needs to tell them apart, not to
-- know them.
create table courseflow.wrong_codes (
  id          bigint generated always as identity primary key,
  caller_hash bytea not null check (octet_length(caller_hash) = 32),
  at          timestamptz not null
);
create index wrong_codes_caller on courseflow.wrong_codes (caller_hash, at);
create index wrong_codes_age on courseflow.wrong_codes (at);

-- ------------------------------------------------------------------ switches

-- A row appears when somebody first changes a flag. Until then the API's own default counts.
create table courseflow.feature_flags (
  name       text primary key check (name ~ '^[a-z_]{1,40}$'),
  enabled    boolean not null,
  updated_at timestamptz not null
);

create table courseflow.flag_overrides (
  flag_name text not null references courseflow.feature_flags (name) on delete cascade,
  user_id   uuid not null references courseflow.users (id) on delete cascade,
  enabled   boolean not null,
  primary key (flag_name, user_id)
);
create index flag_overrides_user on courseflow.flag_overrides (user_id);

-- ------------------------------------------------------------------ audit

-- Ids only, and no foreign keys: an entry outlives the person and the thing it is about.
create table courseflow.audit_log (
  id       bigint generated always as identity primary key,
  at       timestamptz not null default now(),
  actor_id uuid not null,
  action   text not null check (char_length(action) between 1 and 64),
  target   text not null check (char_length(target) <= 64),
  details  jsonb not null default '{}' check (jsonb_typeof(details) = 'object')
);

-- +goose StatementBegin
create function courseflow.refuse_change() returns trigger language plpgsql set search_path = '' as
$$
begin
  raise exception 'the audit log can only be added to' using errcode = 'insufficient_privilege';
end
$$;
-- +goose StatementEnd

create trigger only_add before update or delete on courseflow.audit_log
  for each row execute function courseflow.refuse_change();
create trigger never_empty before truncate on courseflow.audit_log
  for each statement execute function courseflow.refuse_change();

-- ------------------------------------------------------------------ functions

revoke all on all functions in schema courseflow from public;
grant execute on function courseflow.uid(), courseflow.is_owner() to courseflow_app;

-- ------------------------------------------------------------------ row level security

alter table courseflow.users enable row level security;
alter table courseflow.catalog_courses enable row level security;
alter table courseflow.feature_flags enable row level security;
alter table courseflow.course_members enable row level security, force row level security;
alter table courseflow.course_editors enable row level security, force row level security;
alter table courseflow.invites enable row level security, force row level security;
alter table courseflow.invite_courses enable row level security, force row level security;
alter table courseflow.login_sessions enable row level security, force row level security;
alter table courseflow.device_links enable row level security, force row level security;
alter table courseflow.passwords enable row level security, force row level security;
alter table courseflow.wrong_codes enable row level security, force row level security;
alter table courseflow.flag_overrides enable row level security, force row level security;
alter table courseflow.audit_log enable row level security, force row level security;

-- ------------------------------------------------------------------ somebody signed in

grant select (id, email, display_name, role, status, time_zone, day_ends_hour, email_confirmed, created_at,
  last_seen_at) on courseflow.users to courseflow_app;
grant update (display_name, time_zone, day_ends_hour, status) on courseflow.users to courseflow_app;
grant delete on courseflow.users to courseflow_app;

create policy read_self on courseflow.users for select to courseflow_app
  using (id = (select courseflow.uid()) or (select courseflow.is_owner()));
-- Somebody who was suspended cannot lift it themselves.
create policy change_self on courseflow.users for update to courseflow_app
  using ((id = (select courseflow.uid()) and status = 'active') or (select courseflow.is_owner()))
  with check ((id = (select courseflow.uid()) and status = 'active') or (select courseflow.is_owner()));
-- A suspended account is kept: deleted, it could be made again, and the suspension would be gone.
create policy remove_self on courseflow.users for delete to courseflow_app
  using ((id = (select courseflow.uid()) and status = 'active') or (select courseflow.is_owner()));

grant select on courseflow.catalog_courses to courseflow_app;
create policy read_visible on courseflow.catalog_courses for select to courseflow_app
  using (
    visibility = 'everyone'
    or (select courseflow.is_owner())
    or id in (select m.course_id from courseflow.course_members m where m.user_id = (select courseflow.uid()))
    or id in (
      select e.course_id from courseflow.course_editors e
      where e.user_id = (select courseflow.uid()) and (e.material or e.tests or e.grades)
    )
  );

grant select on courseflow.course_members, courseflow.course_editors to courseflow_app;
create policy read_own on courseflow.course_members for select to courseflow_app
  using (user_id = (select courseflow.uid()) or (select courseflow.is_owner()));
create policy read_own on courseflow.course_editors for select to courseflow_app
  using (user_id = (select courseflow.uid()) or (select courseflow.is_owner()));

grant select (id, kind, email, display_name, label, person_id, uses, max_uses, created_at, expires_at, revoked_at,
  created_by) on courseflow.invites to courseflow_app;
grant insert (id, kind, token_hash, email, display_name, label, person_id, max_uses, created_at, expires_at,
  revoked_at, created_by) on courseflow.invites to courseflow_app;
grant update (revoked_at) on courseflow.invites to courseflow_app;
-- Signing out everywhere, and leaving, revoke a student's own ways back in: the sign-in links made for them, and the
-- personal invites for their address when it is confirmed: somebody who only typed it after a class link may not be its
-- holder. Those are all they reach, and revoking is all they can do to them.
create policy owner_reads on courseflow.invites for select to courseflow_app
  using (
    (select courseflow.is_owner())
    or (kind = 'sign_in' and person_id = (select courseflow.uid()))
    or (kind = 'personal' and email = (
      select u.email from courseflow.users u where u.id = (select courseflow.uid()) and u.email_confirmed
    ))
  );
create policy owner_adds on courseflow.invites for insert to courseflow_app
  with check ((select courseflow.is_owner()));
create policy owner_revokes on courseflow.invites for update to courseflow_app
  using (
    (select courseflow.is_owner())
    or (kind = 'sign_in' and person_id = (select courseflow.uid()))
    or (
      kind = 'personal' and revoked_at is null and uses < max_uses
      and email = (
      select u.email from courseflow.users u where u.id = (select courseflow.uid()) and u.email_confirmed
    )
    )
  )
  with check (
    (select courseflow.is_owner())
    or (
      revoked_at is not null
      and (
        (kind = 'sign_in' and person_id = (select courseflow.uid()))
        or (kind = 'personal' and email = (
      select u.email from courseflow.users u where u.id = (select courseflow.uid()) and u.email_confirmed
    ))
      )
    )
  );

grant select, insert on courseflow.invite_courses to courseflow_app;
create policy owner_only on courseflow.invite_courses to courseflow_app
  using ((select courseflow.is_owner())) with check ((select courseflow.is_owner()));

grant select (id, user_id), delete on courseflow.login_sessions to courseflow_app;
create policy read_own on courseflow.login_sessions for select to courseflow_app
  using (user_id = (select courseflow.uid()) or (select courseflow.is_owner()));
create policy end_own on courseflow.login_sessions for delete to courseflow_app
  using (user_id = (select courseflow.uid()) or (select courseflow.is_owner()));

grant select (id, user_id), delete on courseflow.device_links to courseflow_app;
grant insert (id, user_id, code_hash, expires_at) on courseflow.device_links to courseflow_app;
create policy read_own on courseflow.device_links for select to courseflow_app
  using (user_id = (select courseflow.uid()) or (select courseflow.is_owner()));
create policy add_own on courseflow.device_links for insert to courseflow_app
  with check (user_id = (select courseflow.uid()) and exists (
    select 1 from courseflow.users u where u.id = user_id and u.status = 'active'
  ));
create policy end_own on courseflow.device_links for delete to courseflow_app
  using (user_id = (select courseflow.uid()) or (select courseflow.is_owner()));

grant select, insert on courseflow.feature_flags to courseflow_app;
grant update (enabled, updated_at) on courseflow.feature_flags to courseflow_app;
create policy read_all on courseflow.feature_flags for select to courseflow_app using (true);
create policy owner_adds on courseflow.feature_flags for insert to courseflow_app
  with check ((select courseflow.is_owner()));
create policy owner_changes on courseflow.feature_flags for update to courseflow_app
  using ((select courseflow.is_owner())) with check ((select courseflow.is_owner()));

grant select, insert, delete on courseflow.flag_overrides to courseflow_app;
grant update (enabled) on courseflow.flag_overrides to courseflow_app;
create policy read_own on courseflow.flag_overrides for select to courseflow_app
  using (user_id = (select courseflow.uid()) or (select courseflow.is_owner()));
create policy owner_adds on courseflow.flag_overrides for insert to courseflow_app
  with check ((select courseflow.is_owner()));
create policy owner_changes on courseflow.flag_overrides for update to courseflow_app
  using ((select courseflow.is_owner())) with check ((select courseflow.is_owner()));
create policy owner_removes on courseflow.flag_overrides for delete to courseflow_app
  using ((select courseflow.is_owner()));

-- Only an owner's actions are audited here, under their own name. Nobody can read it through the API yet.
grant insert (actor_id, action, target, details) on courseflow.audit_log to courseflow_app;
create policy add_own on courseflow.audit_log for insert to courseflow_app
  with check (actor_id = (select courseflow.uid()) and (select courseflow.is_owner()));

-- ------------------------------------------------------------------ somebody signing in
-- The grants are the limit here: there is no person yet whose rows could be told apart.

grant select on courseflow.users to courseflow_auth;
grant insert (id, email, display_name, role, status, time_zone, day_ends_hour, email_confirmed, created_at)
  on courseflow.users to courseflow_auth;
grant update (display_name, email_confirmed, last_seen_at) on courseflow.users to courseflow_auth;
create policy signing_in on courseflow.users to courseflow_auth using (true) with check (true);

grant select on courseflow.invites, courseflow.invite_courses to courseflow_auth;
-- Revoking is for a new password, which ends every other way in.
grant update (uses, revoked_at) on courseflow.invites to courseflow_auth;
create policy signing_in on courseflow.invites to courseflow_auth using (true) with check (true);
create policy signing_in on courseflow.invite_courses to courseflow_auth using (true);

grant select, insert, delete on courseflow.login_sessions to courseflow_auth;
grant update (last_used_at, expires_at) on courseflow.login_sessions to courseflow_auth;
create policy signing_in on courseflow.login_sessions to courseflow_auth using (true) with check (true);

grant select, delete on courseflow.device_links to courseflow_auth;
create policy signing_in on courseflow.device_links to courseflow_auth using (true);

grant select, insert on courseflow.passwords to courseflow_auth;
grant update (hash, updated_at) on courseflow.passwords to courseflow_auth;
create policy signing_in on courseflow.passwords to courseflow_auth using (true) with check (true);

grant select, insert, delete on courseflow.wrong_codes to courseflow_auth;
create policy signing_in on courseflow.wrong_codes to courseflow_auth using (true) with check (true);

grant select, insert on courseflow.course_members to courseflow_auth;
create policy signing_in on courseflow.course_members to courseflow_auth using (true) with check (true);
grant select on courseflow.course_editors to courseflow_auth;
create policy signing_in on courseflow.course_editors to courseflow_auth using (true);

grant select on courseflow.feature_flags to courseflow_auth;
create policy signing_in on courseflow.feature_flags for select to courseflow_auth using (true);

grant insert (actor_id, action, target, details) on courseflow.audit_log to courseflow_auth;
create policy signing_in on courseflow.audit_log for insert to courseflow_auth with check (true);

-- +goose Down
-- Only for local use: production never migrates down. The two roles stay, as other databases may use them.
-- squawk-ignore ban-drop-table
drop table if exists courseflow.audit_log, courseflow.flag_overrides, courseflow.feature_flags,
  courseflow.wrong_codes, courseflow.passwords, courseflow.device_links, courseflow.login_sessions,
  courseflow.invite_courses, courseflow.invites, courseflow.course_editors, courseflow.course_members,
  courseflow.catalog_courses, courseflow.users cascade;
-- squawk-ignore ban-drop-function
drop function if exists courseflow.refuse_change(), courseflow.only_a_first_owner(), courseflow.keep_an_owner(),
  courseflow.is_owner(), courseflow.uid();
