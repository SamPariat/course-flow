-- CourseFlow database schema (Supabase / PostgreSQL), generated from src/sync/tables.ts by `npm run schema`.
-- Run it once in the Supabase SQL editor of a new project. It is safe to read: it only creates tables, policies,
-- two helper functions, a sign-up guard and two read-only views.
--
-- Privacy model
--  * Every record belongs to one user (user_id) and Row Level Security lets a signed-in user read and change only
--    their own records, and only while their e-mail is on public.allowed_emails (the allow-list).
--  * Nobody can create an account for an e-mail that is not on the allow-list (the trigger on auth.users refuses it),
--    and anonymous requests get no table access at all. Turn off public sign-ups in the dashboard as well.
--  * The allow-list itself has no policies: only you, in the SQL editor or dashboard, can read or change it.

begin;

-- Allow-list: the owner and the friends who may use the app.
create table if not exists public.allowed_emails (
  email text primary key check (email = lower(email)),
  note text,
  added_at timestamptz not null default now()
);
comment on table public.allowed_emails is 'Who may sign in. Add a row (lower-case e-mail) before creating or inviting the user.';
alter table public.allowed_emails enable row level security;
revoke all on public.allowed_emails from anon, authenticated, public;

-- Is the signed-in user on the allow-list?
create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.allowed_emails a where a.email = lower(coalesce(auth.jwt() ->> 'email', '')));
$$;
revoke all on function public.is_member() from public, anon;
grant execute on function public.is_member() to authenticated;

-- Refuse accounts for e-mails that are not on the allow-list, whatever the dashboard sign-up setting.
create or replace function public.guard_new_user() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.allowed_emails a where a.email = lower(coalesce(new.email, ''))) then
    raise exception 'This e-mail address is not allowed to use CourseFlow.' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists semester_garden_guard_new_user on auth.users;
create trigger semester_garden_guard_new_user before insert on auth.users for each row execute function public.guard_new_user();

-- When a row was last written, for diagnosing sync.
create or replace function public.touch_synced_at() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.synced_at := now();
  return new;
end;
$$;

-- Users.
create table if not exists public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text,
  display_name text,
  created_at timestamptz not null default now()
);
comment on table public.profiles is 'One row per user of the app.';
alter table public.profiles enable row level security;
drop policy if exists "profiles: select own" on public.profiles;
drop policy if exists "profiles: update own" on public.profiles;
create policy "profiles: select own" on public.profiles for select to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
create policy "profiles: update own" on public.profiles for update to authenticated using (user_id = (select auth.uid()) and (select public.is_member())) with check (user_id = (select auth.uid()));
revoke all on public.profiles from anon, public;
grant select, update (display_name) on public.profiles to authenticated;

create or replace function public.create_profile() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (user_id, email) values (new.id, new.email) on conflict (user_id) do nothing;
  return new;
end;
$$;
drop trigger if exists semester_garden_create_profile on auth.users;
create trigger semester_garden_create_profile after insert on auth.users for each row execute function public.create_profile();

create table if not exists public.subjects (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  name text not null,
  short text,
  slot integer,
  sort_order double precision,
  created_at timestamptz,
  builtin boolean,
  synced_at timestamptz not null default now(),
  primary key (user_id, id),
  check (slot between 0 and 7)
);
comment on table public.subjects is 'Subjects (courses), with their colour slot and order.';
alter table public.subjects add column if not exists short text;
alter table public.subjects add column if not exists slot integer;
alter table public.subjects add column if not exists sort_order double precision;
alter table public.subjects add column if not exists created_at timestamptz;
alter table public.subjects add column if not exists builtin boolean;
alter table public.subjects enable row level security;
drop trigger if exists subjects_synced_at on public.subjects;
create trigger subjects_synced_at before update on public.subjects for each row execute function public.touch_synced_at();
drop policy if exists "subjects: select own" on public.subjects;
create policy "subjects: select own" on public.subjects for select to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "subjects: insert own" on public.subjects;
create policy "subjects: insert own" on public.subjects for insert to authenticated with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "subjects: update own" on public.subjects;
create policy "subjects: update own" on public.subjects for update to authenticated using (user_id = (select auth.uid()) and (select public.is_member())) with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "subjects: delete own" on public.subjects;
create policy "subjects: delete own" on public.subjects for delete to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
revoke all on public.subjects from anon, public;
grant select, insert, update, delete on public.subjects to authenticated;

create table if not exists public.syllabi (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  subject_id text not null,
  source jsonb,
  meta jsonb,
  updated_at timestamptz,
  edited_after_import boolean,
  synced_at timestamptz not null default now(),
  primary key (user_id, subject_id),
  foreign key (user_id, subject_id) references public.subjects (user_id, id) on delete cascade
);
comment on table public.syllabi is 'A subject''s syllabus: where it came from and when it changed.';
alter table public.syllabi add column if not exists source jsonb;
alter table public.syllabi add column if not exists meta jsonb;
alter table public.syllabi add column if not exists updated_at timestamptz;
alter table public.syllabi add column if not exists edited_after_import boolean;
alter table public.syllabi enable row level security;
drop trigger if exists syllabi_synced_at on public.syllabi;
create trigger syllabi_synced_at before update on public.syllabi for each row execute function public.touch_synced_at();
drop policy if exists "syllabi: select own" on public.syllabi;
create policy "syllabi: select own" on public.syllabi for select to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "syllabi: insert own" on public.syllabi;
create policy "syllabi: insert own" on public.syllabi for insert to authenticated with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "syllabi: update own" on public.syllabi;
create policy "syllabi: update own" on public.syllabi for update to authenticated using (user_id = (select auth.uid()) and (select public.is_member())) with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "syllabi: delete own" on public.syllabi;
create policy "syllabi: delete own" on public.syllabi for delete to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
revoke all on public.syllabi from anon, public;
grant select, insert, update, delete on public.syllabi to authenticated;

create table if not exists public.units (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  subject_id text not null,
  position integer not null,
  label text,
  title text,
  hours text,
  origin text,
  source jsonb,
  flags jsonb,
  synced_at timestamptz not null default now(),
  primary key (user_id, id),
  foreign key (user_id, subject_id) references public.syllabi (user_id, subject_id) on delete cascade
);
comment on table public.units is 'Units of a syllabus, in order.';
alter table public.units add column if not exists label text;
alter table public.units add column if not exists title text;
alter table public.units add column if not exists hours text;
alter table public.units add column if not exists origin text;
alter table public.units add column if not exists source jsonb;
alter table public.units add column if not exists flags jsonb;
create index if not exists units_subject_id_idx on public.units (user_id, subject_id);
alter table public.units enable row level security;
drop trigger if exists units_synced_at on public.units;
create trigger units_synced_at before update on public.units for each row execute function public.touch_synced_at();
drop policy if exists "units: select own" on public.units;
create policy "units: select own" on public.units for select to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "units: insert own" on public.units;
create policy "units: insert own" on public.units for insert to authenticated with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "units: update own" on public.units;
create policy "units: update own" on public.units for update to authenticated using (user_id = (select auth.uid()) and (select public.is_member())) with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "units: delete own" on public.units;
create policy "units: delete own" on public.units for delete to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
revoke all on public.units from anon, public;
grant select, insert, update, delete on public.units to authenticated;

create table if not exists public.topics (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  unit_id text not null,
  subject_id text not null,
  position integer not null,
  number text,
  title text not null,
  group_name text,
  origin text,
  source jsonb,
  flags jsonb,
  subtopics jsonb,
  synced_at timestamptz not null default now(),
  primary key (user_id, id),
  foreign key (user_id, unit_id) references public.units (user_id, id) on delete cascade
);
comment on table public.topics is 'Topics of a unit, in order, with their subtopics.';
alter table public.topics add column if not exists number text;
alter table public.topics add column if not exists group_name text;
alter table public.topics add column if not exists origin text;
alter table public.topics add column if not exists source jsonb;
alter table public.topics add column if not exists flags jsonb;
alter table public.topics add column if not exists subtopics jsonb;
create index if not exists topics_unit_id_idx on public.topics (user_id, unit_id);
alter table public.topics enable row level security;
drop trigger if exists topics_synced_at on public.topics;
create trigger topics_synced_at before update on public.topics for each row execute function public.touch_synced_at();
drop policy if exists "topics: select own" on public.topics;
create policy "topics: select own" on public.topics for select to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "topics: insert own" on public.topics;
create policy "topics: insert own" on public.topics for insert to authenticated with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "topics: update own" on public.topics;
create policy "topics: update own" on public.topics for update to authenticated using (user_id = (select auth.uid()) and (select public.is_member())) with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "topics: delete own" on public.topics;
create policy "topics: delete own" on public.topics for delete to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
revoke all on public.topics from anon, public;
grant select, insert, update, delete on public.topics to authenticated;

create table if not exists public.topic_details (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  topic_id text not null,
  description text,
  priority text,
  difficulty text,
  depends_on jsonb,
  calibration_dismissed jsonb,
  synced_at timestamptz not null default now(),
  primary key (user_id, topic_id)
);
comment on table public.topic_details is 'Description, priority, difficulty and prerequisites of a topic.';
alter table public.topic_details add column if not exists description text;
alter table public.topic_details add column if not exists priority text;
alter table public.topic_details add column if not exists difficulty text;
alter table public.topic_details add column if not exists depends_on jsonb;
alter table public.topic_details add column if not exists calibration_dismissed jsonb;
alter table public.topic_details enable row level security;
drop trigger if exists topic_details_synced_at on public.topic_details;
create trigger topic_details_synced_at before update on public.topic_details for each row execute function public.touch_synced_at();
drop policy if exists "topic_details: select own" on public.topic_details;
create policy "topic_details: select own" on public.topic_details for select to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "topic_details: insert own" on public.topic_details;
create policy "topic_details: insert own" on public.topic_details for insert to authenticated with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "topic_details: update own" on public.topic_details;
create policy "topic_details: update own" on public.topic_details for update to authenticated using (user_id = (select auth.uid()) and (select public.is_member())) with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "topic_details: delete own" on public.topic_details;
create policy "topic_details: delete own" on public.topic_details for delete to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
revoke all on public.topic_details from anon, public;
grant select, insert, update, delete on public.topic_details to authenticated;

create table if not exists public.workload_estimates (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  topic_id text not null,
  seq integer not null,
  minutes double precision not null,
  reason text,
  recorded_at timestamptz,
  synced_at timestamptz not null default now(),
  primary key (user_id, id),
  check (minutes >= 0)
);
comment on table public.workload_estimates is 'Every value a topic''s reading estimate has had: the first is the original, the last is in use.';
alter table public.workload_estimates add column if not exists reason text;
alter table public.workload_estimates add column if not exists recorded_at timestamptz;
create index if not exists workload_estimates_topic_id_idx on public.workload_estimates (user_id, topic_id);
alter table public.workload_estimates enable row level security;
drop trigger if exists workload_estimates_synced_at on public.workload_estimates;
create trigger workload_estimates_synced_at before update on public.workload_estimates for each row execute function public.touch_synced_at();
drop policy if exists "workload_estimates: select own" on public.workload_estimates;
create policy "workload_estimates: select own" on public.workload_estimates for select to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "workload_estimates: insert own" on public.workload_estimates;
create policy "workload_estimates: insert own" on public.workload_estimates for insert to authenticated with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "workload_estimates: update own" on public.workload_estimates;
create policy "workload_estimates: update own" on public.workload_estimates for update to authenticated using (user_id = (select auth.uid()) and (select public.is_member())) with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "workload_estimates: delete own" on public.workload_estimates;
create policy "workload_estimates: delete own" on public.workload_estimates for delete to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
revoke all on public.workload_estimates from anon, public;
grant select, insert, update, delete on public.workload_estimates to authenticated;

create table if not exists public.resources (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  position integer not null,
  title text not null,
  type text not null,
  subject_id text not null,
  unit_id text,
  topic_id text,
  url text,
  file_ref text,
  duration_min double precision,
  duration_history jsonb,
  priority text,
  notes text,
  status text not null,
  completed_at timestamptz,
  chapter text,
  pages integer,
  questions integer,
  has_video_list boolean,
  created_at timestamptz,
  updated_at timestamptz,
  synced_at timestamptz not null default now(),
  primary key (user_id, id),
  check (type in ('video','playlist','book','reading','pdf','questions','revision','custom')),
  check (status in ('not-started','in-progress','completed')),
  check (duration_min is null or duration_min >= 0)
);
comment on table public.resources is 'Learning resources you add: lectures, playlists, books, readings, PDFs, question sets, revision and custom.';
alter table public.resources add column if not exists unit_id text;
alter table public.resources add column if not exists topic_id text;
alter table public.resources add column if not exists url text;
alter table public.resources add column if not exists file_ref text;
alter table public.resources add column if not exists duration_min double precision;
alter table public.resources add column if not exists duration_history jsonb;
alter table public.resources add column if not exists priority text;
alter table public.resources add column if not exists notes text;
alter table public.resources add column if not exists completed_at timestamptz;
alter table public.resources add column if not exists chapter text;
alter table public.resources add column if not exists pages integer;
alter table public.resources add column if not exists questions integer;
alter table public.resources add column if not exists has_video_list boolean;
alter table public.resources add column if not exists created_at timestamptz;
alter table public.resources add column if not exists updated_at timestamptz;
alter table public.resources enable row level security;
drop trigger if exists resources_synced_at on public.resources;
create trigger resources_synced_at before update on public.resources for each row execute function public.touch_synced_at();
drop policy if exists "resources: select own" on public.resources;
create policy "resources: select own" on public.resources for select to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "resources: insert own" on public.resources;
create policy "resources: insert own" on public.resources for insert to authenticated with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "resources: update own" on public.resources;
create policy "resources: update own" on public.resources for update to authenticated using (user_id = (select auth.uid()) and (select public.is_member())) with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "resources: delete own" on public.resources;
create policy "resources: delete own" on public.resources for delete to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
revoke all on public.resources from anon, public;
grant select, insert, update, delete on public.resources to authenticated;

create table if not exists public.playlist_videos (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  resource_id text not null,
  video_id text not null,
  position integer not null,
  title text,
  seconds double precision,
  done boolean,
  done_at timestamptz,
  url text,
  unit_id text,
  topic_ids jsonb,
  synced_at timestamptz not null default now(),
  primary key (user_id, id),
  foreign key (user_id, resource_id) references public.resources (user_id, id) on delete cascade,
  check (seconds is null or seconds >= 0)
);
comment on table public.playlist_videos is 'Videos of a playlist, in order, with their length and whether watched.';
alter table public.playlist_videos add column if not exists title text;
alter table public.playlist_videos add column if not exists seconds double precision;
alter table public.playlist_videos add column if not exists done boolean;
alter table public.playlist_videos add column if not exists done_at timestamptz;
alter table public.playlist_videos add column if not exists url text;
alter table public.playlist_videos add column if not exists unit_id text;
alter table public.playlist_videos add column if not exists topic_ids jsonb;
create index if not exists playlist_videos_resource_id_idx on public.playlist_videos (user_id, resource_id);
alter table public.playlist_videos enable row level security;
drop trigger if exists playlist_videos_synced_at on public.playlist_videos;
create trigger playlist_videos_synced_at before update on public.playlist_videos for each row execute function public.touch_synced_at();
drop policy if exists "playlist_videos: select own" on public.playlist_videos;
create policy "playlist_videos: select own" on public.playlist_videos for select to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "playlist_videos: insert own" on public.playlist_videos;
create policy "playlist_videos: insert own" on public.playlist_videos for insert to authenticated with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "playlist_videos: update own" on public.playlist_videos;
create policy "playlist_videos: update own" on public.playlist_videos for update to authenticated using (user_id = (select auth.uid()) and (select public.is_member())) with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "playlist_videos: delete own" on public.playlist_videos;
create policy "playlist_videos: delete own" on public.playlist_videos for delete to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
revoke all on public.playlist_videos from anon, public;
grant select, insert, update, delete on public.playlist_videos to authenticated;

create table if not exists public.topic_progress (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  topic_id text not null,
  status text not null,
  completed_at timestamptz,
  revision boolean,
  revisions jsonb,
  last_opened timestamptz,
  synced_at timestamptz not null default now(),
  primary key (user_id, topic_id),
  check (status in ('not-started','in-progress','completed'))
);
comment on table public.topic_progress is 'Completion of each topic: status, when completed, revisions.';
alter table public.topic_progress add column if not exists completed_at timestamptz;
alter table public.topic_progress add column if not exists revision boolean;
alter table public.topic_progress add column if not exists revisions jsonb;
alter table public.topic_progress add column if not exists last_opened timestamptz;
alter table public.topic_progress enable row level security;
drop trigger if exists topic_progress_synced_at on public.topic_progress;
create trigger topic_progress_synced_at before update on public.topic_progress for each row execute function public.touch_synced_at();
drop policy if exists "topic_progress: select own" on public.topic_progress;
create policy "topic_progress: select own" on public.topic_progress for select to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "topic_progress: insert own" on public.topic_progress;
create policy "topic_progress: insert own" on public.topic_progress for insert to authenticated with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "topic_progress: update own" on public.topic_progress;
create policy "topic_progress: update own" on public.topic_progress for update to authenticated using (user_id = (select auth.uid()) and (select public.is_member())) with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "topic_progress: delete own" on public.topic_progress;
create policy "topic_progress: delete own" on public.topic_progress for delete to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
revoke all on public.topic_progress from anon, public;
grant select, insert, update, delete on public.topic_progress to authenticated;

create table if not exists public.item_progress (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  item_key text not null,
  done_min double precision not null,
  updated_at timestamptz,
  synced_at timestamptz not null default now(),
  primary key (user_id, item_key),
  check (done_min >= 0)
);
comment on table public.item_progress is 'Workload completed per item (a topic''s reading, a resource, a video), in minutes of its own estimate.';
alter table public.item_progress add column if not exists updated_at timestamptz;
alter table public.item_progress enable row level security;
drop trigger if exists item_progress_synced_at on public.item_progress;
create trigger item_progress_synced_at before update on public.item_progress for each row execute function public.touch_synced_at();
drop policy if exists "item_progress: select own" on public.item_progress;
create policy "item_progress: select own" on public.item_progress for select to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "item_progress: insert own" on public.item_progress;
create policy "item_progress: insert own" on public.item_progress for insert to authenticated with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "item_progress: update own" on public.item_progress;
create policy "item_progress: update own" on public.item_progress for update to authenticated using (user_id = (select auth.uid()) and (select public.is_member())) with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "item_progress: delete own" on public.item_progress;
create policy "item_progress: delete own" on public.item_progress for delete to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
revoke all on public.item_progress from anon, public;
grant select, insert, update, delete on public.item_progress to authenticated;

create table if not exists public.topic_content (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  topic_id text not null,
  objectives jsonb,
  notes text,
  definitions jsonb,
  equations jsonb,
  diagrams jsonb,
  examples jsonb,
  solved jsonb,
  related jsonb,
  updated_at timestamptz,
  synced_at timestamptz not null default now(),
  primary key (user_id, topic_id)
);
comment on table public.topic_content is 'Study material you wrote for a topic.';
alter table public.topic_content add column if not exists objectives jsonb;
alter table public.topic_content add column if not exists notes text;
alter table public.topic_content add column if not exists definitions jsonb;
alter table public.topic_content add column if not exists equations jsonb;
alter table public.topic_content add column if not exists diagrams jsonb;
alter table public.topic_content add column if not exists examples jsonb;
alter table public.topic_content add column if not exists solved jsonb;
alter table public.topic_content add column if not exists related jsonb;
alter table public.topic_content add column if not exists updated_at timestamptz;
alter table public.topic_content enable row level security;
drop trigger if exists topic_content_synced_at on public.topic_content;
create trigger topic_content_synced_at before update on public.topic_content for each row execute function public.touch_synced_at();
drop policy if exists "topic_content: select own" on public.topic_content;
create policy "topic_content: select own" on public.topic_content for select to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "topic_content: insert own" on public.topic_content;
create policy "topic_content: insert own" on public.topic_content for insert to authenticated with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "topic_content: update own" on public.topic_content;
create policy "topic_content: update own" on public.topic_content for update to authenticated using (user_id = (select auth.uid()) and (select public.is_member())) with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "topic_content: delete own" on public.topic_content;
create policy "topic_content: delete own" on public.topic_content for delete to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
revoke all on public.topic_content from anon, public;
grant select, insert, update, delete on public.topic_content to authenticated;

create table if not exists public.topic_notes (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  topic_id text not null,
  body text,
  updated_at timestamptz,
  synced_at timestamptz not null default now(),
  primary key (user_id, topic_id)
);
comment on table public.topic_notes is 'Personal notes on a topic.';
alter table public.topic_notes add column if not exists body text;
alter table public.topic_notes add column if not exists updated_at timestamptz;
alter table public.topic_notes enable row level security;
drop trigger if exists topic_notes_synced_at on public.topic_notes;
create trigger topic_notes_synced_at before update on public.topic_notes for each row execute function public.touch_synced_at();
drop policy if exists "topic_notes: select own" on public.topic_notes;
create policy "topic_notes: select own" on public.topic_notes for select to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "topic_notes: insert own" on public.topic_notes;
create policy "topic_notes: insert own" on public.topic_notes for insert to authenticated with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "topic_notes: update own" on public.topic_notes;
create policy "topic_notes: update own" on public.topic_notes for update to authenticated using (user_id = (select auth.uid()) and (select public.is_member())) with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "topic_notes: delete own" on public.topic_notes;
create policy "topic_notes: delete own" on public.topic_notes for delete to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
revoke all on public.topic_notes from anon, public;
grant select, insert, update, delete on public.topic_notes to authenticated;

create table if not exists public.lecture_positions (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  lecture_key text not null,
  resource_id text not null,
  video_id text not null,
  position_sec integer,
  updated_at timestamptz,
  synced_at timestamptz not null default now(),
  primary key (user_id, lecture_key),
  check (position_sec is null or position_sec >= 0)
);
comment on table public.lecture_positions is 'Course Classroom: where you left off in each lecture (a video of a playlist).';
alter table public.lecture_positions add column if not exists position_sec integer;
alter table public.lecture_positions add column if not exists updated_at timestamptz;
alter table public.lecture_positions enable row level security;
drop trigger if exists lecture_positions_synced_at on public.lecture_positions;
create trigger lecture_positions_synced_at before update on public.lecture_positions for each row execute function public.touch_synced_at();
drop policy if exists "lecture_positions: select own" on public.lecture_positions;
create policy "lecture_positions: select own" on public.lecture_positions for select to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "lecture_positions: insert own" on public.lecture_positions;
create policy "lecture_positions: insert own" on public.lecture_positions for insert to authenticated with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "lecture_positions: update own" on public.lecture_positions;
create policy "lecture_positions: update own" on public.lecture_positions for update to authenticated using (user_id = (select auth.uid()) and (select public.is_member())) with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "lecture_positions: delete own" on public.lecture_positions;
create policy "lecture_positions: delete own" on public.lecture_positions for delete to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
revoke all on public.lecture_positions from anon, public;
grant select, insert, update, delete on public.lecture_positions to authenticated;

create table if not exists public.lecture_notes (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  lecture_key text not null,
  at_sec integer not null,
  body text,
  created_at timestamptz,
  synced_at timestamptz not null default now(),
  primary key (user_id, id),
  foreign key (user_id, lecture_key) references public.lecture_positions (user_id, lecture_key) on delete cascade,
  check (at_sec >= 0)
);
comment on table public.lecture_notes is 'Course Classroom: notes pinned to a moment of a lecture.';
alter table public.lecture_notes add column if not exists body text;
alter table public.lecture_notes add column if not exists created_at timestamptz;
alter table public.lecture_notes enable row level security;
drop trigger if exists lecture_notes_synced_at on public.lecture_notes;
create trigger lecture_notes_synced_at before update on public.lecture_notes for each row execute function public.touch_synced_at();
drop policy if exists "lecture_notes: select own" on public.lecture_notes;
create policy "lecture_notes: select own" on public.lecture_notes for select to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "lecture_notes: insert own" on public.lecture_notes;
create policy "lecture_notes: insert own" on public.lecture_notes for insert to authenticated with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "lecture_notes: update own" on public.lecture_notes;
create policy "lecture_notes: update own" on public.lecture_notes for update to authenticated using (user_id = (select auth.uid()) and (select public.is_member())) with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "lecture_notes: delete own" on public.lecture_notes;
create policy "lecture_notes: delete own" on public.lecture_notes for delete to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
revoke all on public.lecture_notes from anon, public;
grant select, insert, update, delete on public.lecture_notes to authenticated;

create table if not exists public.lecture_bookmarks (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  lecture_key text not null,
  at_sec integer not null,
  label text,
  created_at timestamptz,
  synced_at timestamptz not null default now(),
  primary key (user_id, id),
  foreign key (user_id, lecture_key) references public.lecture_positions (user_id, lecture_key) on delete cascade,
  check (at_sec >= 0)
);
comment on table public.lecture_bookmarks is 'Course Classroom: bookmarked moments of a lecture.';
alter table public.lecture_bookmarks add column if not exists label text;
alter table public.lecture_bookmarks add column if not exists created_at timestamptz;
alter table public.lecture_bookmarks enable row level security;
drop trigger if exists lecture_bookmarks_synced_at on public.lecture_bookmarks;
create trigger lecture_bookmarks_synced_at before update on public.lecture_bookmarks for each row execute function public.touch_synced_at();
drop policy if exists "lecture_bookmarks: select own" on public.lecture_bookmarks;
create policy "lecture_bookmarks: select own" on public.lecture_bookmarks for select to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "lecture_bookmarks: insert own" on public.lecture_bookmarks;
create policy "lecture_bookmarks: insert own" on public.lecture_bookmarks for insert to authenticated with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "lecture_bookmarks: update own" on public.lecture_bookmarks;
create policy "lecture_bookmarks: update own" on public.lecture_bookmarks for update to authenticated using (user_id = (select auth.uid()) and (select public.is_member())) with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "lecture_bookmarks: delete own" on public.lecture_bookmarks;
create policy "lecture_bookmarks: delete own" on public.lecture_bookmarks for delete to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
revoke all on public.lecture_bookmarks from anon, public;
grant select, insert, update, delete on public.lecture_bookmarks to authenticated;

create table if not exists public.recall_checkpoints (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  lecture_key text not null,
  at_sec integer not null,
  prompt text not null,
  answer text,
  last_result text,
  last_at timestamptz,
  created_at timestamptz,
  synced_at timestamptz not null default now(),
  primary key (user_id, id),
  foreign key (user_id, lecture_key) references public.lecture_positions (user_id, lecture_key) on delete cascade,
  check (at_sec >= 0),
  check (last_result is null or last_result in ('recalled','missed'))
);
comment on table public.recall_checkpoints is 'Course Classroom: questions you set yourself at a moment of a lecture.';
alter table public.recall_checkpoints add column if not exists answer text;
alter table public.recall_checkpoints add column if not exists last_result text;
alter table public.recall_checkpoints add column if not exists last_at timestamptz;
alter table public.recall_checkpoints add column if not exists created_at timestamptz;
alter table public.recall_checkpoints enable row level security;
drop trigger if exists recall_checkpoints_synced_at on public.recall_checkpoints;
create trigger recall_checkpoints_synced_at before update on public.recall_checkpoints for each row execute function public.touch_synced_at();
drop policy if exists "recall_checkpoints: select own" on public.recall_checkpoints;
create policy "recall_checkpoints: select own" on public.recall_checkpoints for select to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "recall_checkpoints: insert own" on public.recall_checkpoints;
create policy "recall_checkpoints: insert own" on public.recall_checkpoints for insert to authenticated with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "recall_checkpoints: update own" on public.recall_checkpoints;
create policy "recall_checkpoints: update own" on public.recall_checkpoints for update to authenticated using (user_id = (select auth.uid()) and (select public.is_member())) with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "recall_checkpoints: delete own" on public.recall_checkpoints;
create policy "recall_checkpoints: delete own" on public.recall_checkpoints for delete to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
revoke all on public.recall_checkpoints from anon, public;
grant select, insert, update, delete on public.recall_checkpoints to authenticated;

create table if not exists public.questions (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  position integer not null,
  subject_id text not null,
  unit_id text,
  topic_id text,
  type text,
  difficulty text,
  marks double precision,
  statement text,
  options jsonb,
  correct_option integer,
  answer text,
  tolerance_pct double precision,
  answer_unit text,
  solution text,
  source text,
  previous_year jsonb,
  created_at timestamptz,
  updated_at timestamptz,
  synced_at timestamptz not null default now(),
  primary key (user_id, id)
);
comment on table public.questions is 'Your question bank.';
alter table public.questions add column if not exists unit_id text;
alter table public.questions add column if not exists topic_id text;
alter table public.questions add column if not exists type text;
alter table public.questions add column if not exists difficulty text;
alter table public.questions add column if not exists marks double precision;
alter table public.questions add column if not exists statement text;
alter table public.questions add column if not exists options jsonb;
alter table public.questions add column if not exists correct_option integer;
alter table public.questions add column if not exists answer text;
alter table public.questions add column if not exists tolerance_pct double precision;
alter table public.questions add column if not exists answer_unit text;
alter table public.questions add column if not exists solution text;
alter table public.questions add column if not exists source text;
alter table public.questions add column if not exists previous_year jsonb;
alter table public.questions add column if not exists created_at timestamptz;
alter table public.questions add column if not exists updated_at timestamptz;
alter table public.questions enable row level security;
drop trigger if exists questions_synced_at on public.questions;
create trigger questions_synced_at before update on public.questions for each row execute function public.touch_synced_at();
drop policy if exists "questions: select own" on public.questions;
create policy "questions: select own" on public.questions for select to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "questions: insert own" on public.questions;
create policy "questions: insert own" on public.questions for insert to authenticated with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "questions: update own" on public.questions;
create policy "questions: update own" on public.questions for update to authenticated using (user_id = (select auth.uid()) and (select public.is_member())) with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "questions: delete own" on public.questions;
create policy "questions: delete own" on public.questions for delete to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
revoke all on public.questions from anon, public;
grant select, insert, update, delete on public.questions to authenticated;

create table if not exists public.question_attempts (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  position integer not null,
  question_id text not null,
  attempted_at timestamptz,
  response text,
  result text,
  mode text,
  synced_at timestamptz not null default now(),
  primary key (user_id, id)
);
comment on table public.question_attempts is 'Each attempt at a question and its result.';
alter table public.question_attempts add column if not exists attempted_at timestamptz;
alter table public.question_attempts add column if not exists response text;
alter table public.question_attempts add column if not exists result text;
alter table public.question_attempts add column if not exists mode text;
alter table public.question_attempts enable row level security;
drop trigger if exists question_attempts_synced_at on public.question_attempts;
create trigger question_attempts_synced_at before update on public.question_attempts for each row execute function public.touch_synced_at();
drop policy if exists "question_attempts: select own" on public.question_attempts;
create policy "question_attempts: select own" on public.question_attempts for select to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "question_attempts: insert own" on public.question_attempts;
create policy "question_attempts: insert own" on public.question_attempts for insert to authenticated with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "question_attempts: update own" on public.question_attempts;
create policy "question_attempts: update own" on public.question_attempts for update to authenticated using (user_id = (select auth.uid()) and (select public.is_member())) with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "question_attempts: delete own" on public.question_attempts;
create policy "question_attempts: delete own" on public.question_attempts for delete to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
revoke all on public.question_attempts from anon, public;
grant select, insert, update, delete on public.question_attempts to authenticated;

create table if not exists public.bookmarks (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  position integer not null,
  kind text not null,
  ref_id text not null,
  bookmarked_at timestamptz,
  synced_at timestamptz not null default now(),
  primary key (user_id, id)
);
comment on table public.bookmarks is 'Bookmarked topics, questions and resources.';
alter table public.bookmarks add column if not exists bookmarked_at timestamptz;
alter table public.bookmarks enable row level security;
drop trigger if exists bookmarks_synced_at on public.bookmarks;
create trigger bookmarks_synced_at before update on public.bookmarks for each row execute function public.touch_synced_at();
drop policy if exists "bookmarks: select own" on public.bookmarks;
create policy "bookmarks: select own" on public.bookmarks for select to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "bookmarks: insert own" on public.bookmarks;
create policy "bookmarks: insert own" on public.bookmarks for insert to authenticated with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "bookmarks: update own" on public.bookmarks;
create policy "bookmarks: update own" on public.bookmarks for update to authenticated using (user_id = (select auth.uid()) and (select public.is_member())) with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "bookmarks: delete own" on public.bookmarks;
create policy "bookmarks: delete own" on public.bookmarks for delete to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
revoke all on public.bookmarks from anon, public;
grant select, insert, update, delete on public.bookmarks to authenticated;

create table if not exists public.activity_pace (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null,
  factor double precision not null,
  history jsonb,
  dismissed jsonb,
  synced_at timestamptz not null default now(),
  primary key (user_id, kind),
  check (kind in ('reading','lecture','practice','revision','custom')),
  check (factor > 0)
);
comment on table public.activity_pace is 'Approved planning pace per activity type, with its history (estimates themselves are never rewritten).';
alter table public.activity_pace add column if not exists history jsonb;
alter table public.activity_pace add column if not exists dismissed jsonb;
alter table public.activity_pace enable row level security;
drop trigger if exists activity_pace_synced_at on public.activity_pace;
create trigger activity_pace_synced_at before update on public.activity_pace for each row execute function public.touch_synced_at();
drop policy if exists "activity_pace: select own" on public.activity_pace;
create policy "activity_pace: select own" on public.activity_pace for select to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "activity_pace: insert own" on public.activity_pace;
create policy "activity_pace: insert own" on public.activity_pace for insert to authenticated with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "activity_pace: update own" on public.activity_pace;
create policy "activity_pace: update own" on public.activity_pace for update to authenticated using (user_id = (select auth.uid()) and (select public.is_member())) with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "activity_pace: delete own" on public.activity_pace;
create policy "activity_pace: delete own" on public.activity_pace for delete to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
revoke all on public.activity_pace from anon, public;
grant select, insert, update, delete on public.activity_pace to authenticated;

create table if not exists public.study_plans (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  position integer not null,
  name text not null,
  status text not null,
  created_at timestamptz,
  updated_at timestamptz,
  scope jsonb not null,
  duration_days integer,
  original_start date,
  original_end date,
  actual_start date,
  current_start date,
  current_end date,
  prefs jsonb,
  version_id text,
  completed_at timestamptz,
  archived_from text,
  synced_at timestamptz not null default now(),
  primary key (user_id, id),
  check (status in ('draft','active','paused','completed','archived')),
  check (current_end >= current_start),
  check (original_end >= original_start)
);
comment on table public.study_plans is 'Study plans: scope, original and current dates, status and preferences.';
alter table public.study_plans add column if not exists created_at timestamptz;
alter table public.study_plans add column if not exists updated_at timestamptz;
alter table public.study_plans add column if not exists duration_days integer;
alter table public.study_plans add column if not exists original_start date;
alter table public.study_plans add column if not exists original_end date;
alter table public.study_plans add column if not exists actual_start date;
alter table public.study_plans add column if not exists current_start date;
alter table public.study_plans add column if not exists current_end date;
alter table public.study_plans add column if not exists prefs jsonb;
alter table public.study_plans add column if not exists version_id text;
alter table public.study_plans add column if not exists completed_at timestamptz;
alter table public.study_plans add column if not exists archived_from text;
alter table public.study_plans enable row level security;
drop trigger if exists study_plans_synced_at on public.study_plans;
create trigger study_plans_synced_at before update on public.study_plans for each row execute function public.touch_synced_at();
drop policy if exists "study_plans: select own" on public.study_plans;
create policy "study_plans: select own" on public.study_plans for select to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "study_plans: insert own" on public.study_plans;
create policy "study_plans: insert own" on public.study_plans for insert to authenticated with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "study_plans: update own" on public.study_plans;
create policy "study_plans: update own" on public.study_plans for update to authenticated using (user_id = (select auth.uid()) and (select public.is_member())) with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "study_plans: delete own" on public.study_plans;
create policy "study_plans: delete own" on public.study_plans for delete to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
revoke all on public.study_plans from anon, public;
grant select, insert, update, delete on public.study_plans to authenticated;

create table if not exists public.user_availability (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  plan_id text not null,
  weekday_min jsonb not null,
  max_daily_min double precision,
  session_min double precision,
  buffer_days integer,
  slots text,
  has_date_overrides boolean,
  synced_at timestamptz not null default now(),
  primary key (user_id, plan_id),
  foreign key (user_id, plan_id) references public.study_plans (user_id, id) on delete cascade,
  check (jsonb_typeof(weekday_min) = 'array' and jsonb_array_length(weekday_min) = 7)
);
comment on table public.user_availability is 'A plan''s study time per weekday, daily limit and session length.';
alter table public.user_availability add column if not exists max_daily_min double precision;
alter table public.user_availability add column if not exists session_min double precision;
alter table public.user_availability add column if not exists buffer_days integer;
alter table public.user_availability add column if not exists slots text;
alter table public.user_availability add column if not exists has_date_overrides boolean;
alter table public.user_availability enable row level security;
drop trigger if exists user_availability_synced_at on public.user_availability;
create trigger user_availability_synced_at before update on public.user_availability for each row execute function public.touch_synced_at();
drop policy if exists "user_availability: select own" on public.user_availability;
create policy "user_availability: select own" on public.user_availability for select to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "user_availability: insert own" on public.user_availability;
create policy "user_availability: insert own" on public.user_availability for insert to authenticated with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "user_availability: update own" on public.user_availability;
create policy "user_availability: update own" on public.user_availability for update to authenticated using (user_id = (select auth.uid()) and (select public.is_member())) with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "user_availability: delete own" on public.user_availability;
create policy "user_availability: delete own" on public.user_availability for delete to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
revoke all on public.user_availability from anon, public;
grant select, insert, update, delete on public.user_availability to authenticated;

create table if not exists public.calendar_entries (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  plan_id text not null,
  entry_date date not null,
  minutes double precision not null,
  synced_at timestamptz not null default now(),
  primary key (user_id, id),
  foreign key (user_id, plan_id) references public.study_plans (user_id, id) on delete cascade,
  unique (user_id, plan_id, entry_date),
  check (minutes >= 0)
);
comment on table public.calendar_entries is 'Different study time on particular dates of a plan.';
create index if not exists calendar_entries_plan_id_idx on public.calendar_entries (user_id, plan_id);
alter table public.calendar_entries enable row level security;
drop trigger if exists calendar_entries_synced_at on public.calendar_entries;
create trigger calendar_entries_synced_at before update on public.calendar_entries for each row execute function public.touch_synced_at();
drop policy if exists "calendar_entries: select own" on public.calendar_entries;
create policy "calendar_entries: select own" on public.calendar_entries for select to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "calendar_entries: insert own" on public.calendar_entries;
create policy "calendar_entries: insert own" on public.calendar_entries for insert to authenticated with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "calendar_entries: update own" on public.calendar_entries;
create policy "calendar_entries: update own" on public.calendar_entries for update to authenticated using (user_id = (select auth.uid()) and (select public.is_member())) with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "calendar_entries: delete own" on public.calendar_entries;
create policy "calendar_entries: delete own" on public.calendar_entries for delete to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
revoke all on public.calendar_entries from anon, public;
grant select, insert, update, delete on public.calendar_entries to authenticated;

create table if not exists public.plan_versions (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  plan_id text not null,
  n integer not null,
  created_at timestamptz,
  reason text,
  start_date date,
  end_date date,
  baseline jsonb,
  baseline_base jsonb,
  planned_by_date jsonb,
  total_min double precision,
  note text,
  synced_at timestamptz not null default now(),
  primary key (user_id, id),
  foreign key (user_id, plan_id) references public.study_plans (user_id, id) on delete cascade,
  unique (user_id, plan_id, n)
);
comment on table public.plan_versions is 'Each version of a plan (created, restarted, continued), with its schedule as first generated.';
alter table public.plan_versions add column if not exists created_at timestamptz;
alter table public.plan_versions add column if not exists reason text;
alter table public.plan_versions add column if not exists start_date date;
alter table public.plan_versions add column if not exists end_date date;
alter table public.plan_versions add column if not exists baseline jsonb;
alter table public.plan_versions add column if not exists baseline_base jsonb;
alter table public.plan_versions add column if not exists planned_by_date jsonb;
alter table public.plan_versions add column if not exists total_min double precision;
alter table public.plan_versions add column if not exists note text;
create index if not exists plan_versions_plan_id_idx on public.plan_versions (user_id, plan_id);
alter table public.plan_versions enable row level security;
drop trigger if exists plan_versions_synced_at on public.plan_versions;
create trigger plan_versions_synced_at before update on public.plan_versions for each row execute function public.touch_synced_at();
drop policy if exists "plan_versions: select own" on public.plan_versions;
create policy "plan_versions: select own" on public.plan_versions for select to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "plan_versions: insert own" on public.plan_versions;
create policy "plan_versions: insert own" on public.plan_versions for insert to authenticated with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "plan_versions: update own" on public.plan_versions;
create policy "plan_versions: update own" on public.plan_versions for update to authenticated using (user_id = (select auth.uid()) and (select public.is_member())) with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "plan_versions: delete own" on public.plan_versions;
create policy "plan_versions: delete own" on public.plan_versions for delete to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
revoke all on public.plan_versions from anon, public;
grant select, insert, update, delete on public.plan_versions to authenticated;

create table if not exists public.pause_history (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  plan_id text not null,
  position integer not null,
  start_date date not null,
  end_date date,
  reason text,
  resumed_on date,
  resume_mode text,
  synced_at timestamptz not null default now(),
  primary key (user_id, id),
  foreign key (user_id, plan_id) references public.study_plans (user_id, id) on delete cascade
);
comment on table public.pause_history is 'Pauses of a plan and how each one was resumed.';
alter table public.pause_history add column if not exists end_date date;
alter table public.pause_history add column if not exists reason text;
alter table public.pause_history add column if not exists resumed_on date;
alter table public.pause_history add column if not exists resume_mode text;
create index if not exists pause_history_plan_id_idx on public.pause_history (user_id, plan_id);
alter table public.pause_history enable row level security;
drop trigger if exists pause_history_synced_at on public.pause_history;
create trigger pause_history_synced_at before update on public.pause_history for each row execute function public.touch_synced_at();
drop policy if exists "pause_history: select own" on public.pause_history;
create policy "pause_history: select own" on public.pause_history for select to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "pause_history: insert own" on public.pause_history;
create policy "pause_history: insert own" on public.pause_history for insert to authenticated with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "pause_history: update own" on public.pause_history;
create policy "pause_history: update own" on public.pause_history for update to authenticated using (user_id = (select auth.uid()) and (select public.is_member())) with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "pause_history: delete own" on public.pause_history;
create policy "pause_history: delete own" on public.pause_history for delete to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
revoke all on public.pause_history from anon, public;
grant select, insert, update, delete on public.pause_history to authenticated;

create table if not exists public.break_records (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  plan_id text not null,
  position integer not null,
  start_date date not null,
  end_date date not null,
  label text,
  mode text,
  created_at timestamptz,
  added_days integer,
  synced_at timestamptz not null default now(),
  primary key (user_id, id),
  foreign key (user_id, plan_id) references public.study_plans (user_id, id) on delete cascade,
  check (end_date >= start_date),
  check (mode in ('extend','buffer','compensate'))
);
comment on table public.break_records is 'Planned breaks and holidays of a plan, and how each was handled.';
alter table public.break_records add column if not exists label text;
alter table public.break_records add column if not exists mode text;
alter table public.break_records add column if not exists created_at timestamptz;
alter table public.break_records add column if not exists added_days integer;
create index if not exists break_records_plan_id_idx on public.break_records (user_id, plan_id);
alter table public.break_records enable row level security;
drop trigger if exists break_records_synced_at on public.break_records;
create trigger break_records_synced_at before update on public.break_records for each row execute function public.touch_synced_at();
drop policy if exists "break_records: select own" on public.break_records;
create policy "break_records: select own" on public.break_records for select to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "break_records: insert own" on public.break_records;
create policy "break_records: insert own" on public.break_records for insert to authenticated with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "break_records: update own" on public.break_records;
create policy "break_records: update own" on public.break_records for update to authenticated using (user_id = (select auth.uid()) and (select public.is_member())) with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "break_records: delete own" on public.break_records;
create policy "break_records: delete own" on public.break_records for delete to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
revoke all on public.break_records from anon, public;
grant select, insert, update, delete on public.break_records to authenticated;

create table if not exists public.scheduled_tasks (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  position integer not null,
  plan_id text,
  version_id text,
  item_key text,
  title text not null,
  detail text,
  subject_id text,
  topic_id text,
  resource_id text,
  kind text not null,
  task_date date not null,
  original_date date not null,
  estimate_min double precision not null,
  done_min double precision not null,
  status text not null,
  completed_at timestamptz,
  part jsonb,
  scale double precision,
  pinned boolean,
  manual boolean,
  partial jsonb,
  notes text,
  created_at timestamptz,
  done_elsewhere boolean,
  synced_at timestamptz not null default now(),
  primary key (user_id, id),
  foreign key (user_id, plan_id) references public.study_plans (user_id, id) on delete cascade,
  check (status in ('pending','partial','done','skipped')),
  check (kind in ('reading','lecture','practice','revision','custom')),
  check (estimate_min >= 0),
  check (done_min >= 0)
);
comment on table public.scheduled_tasks is 'Scheduled study tasks: estimated workload and workload completed (kept apart from actual time).';
alter table public.scheduled_tasks add column if not exists plan_id text;
alter table public.scheduled_tasks add column if not exists version_id text;
alter table public.scheduled_tasks add column if not exists item_key text;
alter table public.scheduled_tasks add column if not exists detail text;
alter table public.scheduled_tasks add column if not exists subject_id text;
alter table public.scheduled_tasks add column if not exists topic_id text;
alter table public.scheduled_tasks add column if not exists resource_id text;
alter table public.scheduled_tasks add column if not exists completed_at timestamptz;
alter table public.scheduled_tasks add column if not exists part jsonb;
alter table public.scheduled_tasks add column if not exists scale double precision;
alter table public.scheduled_tasks add column if not exists pinned boolean;
alter table public.scheduled_tasks add column if not exists manual boolean;
alter table public.scheduled_tasks add column if not exists partial jsonb;
alter table public.scheduled_tasks add column if not exists notes text;
alter table public.scheduled_tasks add column if not exists created_at timestamptz;
alter table public.scheduled_tasks add column if not exists done_elsewhere boolean;
create index if not exists scheduled_tasks_plan_id_idx on public.scheduled_tasks (user_id, plan_id);
create index if not exists scheduled_tasks_task_date_idx on public.scheduled_tasks (user_id, task_date);
alter table public.scheduled_tasks enable row level security;
drop trigger if exists scheduled_tasks_synced_at on public.scheduled_tasks;
create trigger scheduled_tasks_synced_at before update on public.scheduled_tasks for each row execute function public.touch_synced_at();
drop policy if exists "scheduled_tasks: select own" on public.scheduled_tasks;
create policy "scheduled_tasks: select own" on public.scheduled_tasks for select to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "scheduled_tasks: insert own" on public.scheduled_tasks;
create policy "scheduled_tasks: insert own" on public.scheduled_tasks for insert to authenticated with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "scheduled_tasks: update own" on public.scheduled_tasks;
create policy "scheduled_tasks: update own" on public.scheduled_tasks for update to authenticated using (user_id = (select auth.uid()) and (select public.is_member())) with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "scheduled_tasks: delete own" on public.scheduled_tasks;
create policy "scheduled_tasks: delete own" on public.scheduled_tasks for delete to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
revoke all on public.scheduled_tasks from anon, public;
grant select, insert, update, delete on public.scheduled_tasks to authenticated;

create table if not exists public.rescheduled_activities (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  task_id text not null,
  seq integer not null,
  from_date date not null,
  to_date date not null,
  moved_at timestamptz,
  reason text,
  synced_at timestamptz not null default now(),
  primary key (user_id, id),
  foreign key (user_id, task_id) references public.scheduled_tasks (user_id, id) on delete cascade
);
comment on table public.rescheduled_activities is 'Every move of a scheduled task: from, to, when and why.';
alter table public.rescheduled_activities add column if not exists moved_at timestamptz;
alter table public.rescheduled_activities add column if not exists reason text;
create index if not exists rescheduled_activities_task_id_idx on public.rescheduled_activities (user_id, task_id);
alter table public.rescheduled_activities enable row level security;
drop trigger if exists rescheduled_activities_synced_at on public.rescheduled_activities;
create trigger rescheduled_activities_synced_at before update on public.rescheduled_activities for each row execute function public.touch_synced_at();
drop policy if exists "rescheduled_activities: select own" on public.rescheduled_activities;
create policy "rescheduled_activities: select own" on public.rescheduled_activities for select to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "rescheduled_activities: insert own" on public.rescheduled_activities;
create policy "rescheduled_activities: insert own" on public.rescheduled_activities for insert to authenticated with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "rescheduled_activities: update own" on public.rescheduled_activities;
create policy "rescheduled_activities: update own" on public.rescheduled_activities for update to authenticated using (user_id = (select auth.uid()) and (select public.is_member())) with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "rescheduled_activities: delete own" on public.rescheduled_activities;
create policy "rescheduled_activities: delete own" on public.rescheduled_activities for delete to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
revoke all on public.rescheduled_activities from anon, public;
grant select, insert, update, delete on public.rescheduled_activities to authenticated;

create table if not exists public.study_sessions (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  position integer not null,
  plan_id text,
  task_id text,
  subject_id text,
  topic_id text,
  label text,
  session_date date not null,
  started_at timestamptz,
  ended_at timestamptz,
  minutes double precision not null,
  source text not null,
  note text,
  created_at timestamptz,
  synced_at timestamptz not null default now(),
  primary key (user_id, id),
  check (minutes >= 0),
  check (source in ('timer','manual'))
);
comment on table public.study_sessions is 'Actual study time, from the timer or entered by hand.';
alter table public.study_sessions add column if not exists plan_id text;
alter table public.study_sessions add column if not exists task_id text;
alter table public.study_sessions add column if not exists subject_id text;
alter table public.study_sessions add column if not exists topic_id text;
alter table public.study_sessions add column if not exists label text;
alter table public.study_sessions add column if not exists started_at timestamptz;
alter table public.study_sessions add column if not exists ended_at timestamptz;
alter table public.study_sessions add column if not exists note text;
alter table public.study_sessions add column if not exists created_at timestamptz;
create index if not exists study_sessions_session_date_idx on public.study_sessions (user_id, session_date);
alter table public.study_sessions enable row level security;
drop trigger if exists study_sessions_synced_at on public.study_sessions;
create trigger study_sessions_synced_at before update on public.study_sessions for each row execute function public.touch_synced_at();
drop policy if exists "study_sessions: select own" on public.study_sessions;
create policy "study_sessions: select own" on public.study_sessions for select to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "study_sessions: insert own" on public.study_sessions;
create policy "study_sessions: insert own" on public.study_sessions for insert to authenticated with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "study_sessions: update own" on public.study_sessions;
create policy "study_sessions: update own" on public.study_sessions for update to authenticated using (user_id = (select auth.uid()) and (select public.is_member())) with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "study_sessions: delete own" on public.study_sessions;
create policy "study_sessions: delete own" on public.study_sessions for delete to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
revoke all on public.study_sessions from anon, public;
grant select, insert, update, delete on public.study_sessions to authenticated;

create table if not exists public.active_timers (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  timer_id text not null,
  plan_id text,
  task_id text,
  subject_id text,
  topic_id text,
  label text,
  started_at timestamptz,
  running_since_ms double precision,
  accumulated_ms double precision not null,
  synced_at timestamptz not null default now(),
  primary key (user_id)
);
comment on table public.active_timers is 'The study timer that is running or paused, so it carries on across refreshes and devices.';
alter table public.active_timers add column if not exists plan_id text;
alter table public.active_timers add column if not exists task_id text;
alter table public.active_timers add column if not exists subject_id text;
alter table public.active_timers add column if not exists topic_id text;
alter table public.active_timers add column if not exists label text;
alter table public.active_timers add column if not exists started_at timestamptz;
alter table public.active_timers add column if not exists running_since_ms double precision;
alter table public.active_timers enable row level security;
drop trigger if exists active_timers_synced_at on public.active_timers;
create trigger active_timers_synced_at before update on public.active_timers for each row execute function public.touch_synced_at();
drop policy if exists "active_timers: select own" on public.active_timers;
create policy "active_timers: select own" on public.active_timers for select to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "active_timers: insert own" on public.active_timers;
create policy "active_timers: insert own" on public.active_timers for insert to authenticated with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "active_timers: update own" on public.active_timers;
create policy "active_timers: update own" on public.active_timers for update to authenticated using (user_id = (select auth.uid()) and (select public.is_member())) with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "active_timers: delete own" on public.active_timers;
create policy "active_timers: delete own" on public.active_timers for delete to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
revoke all on public.active_timers from anon, public;
grant select, insert, update, delete on public.active_timers to authenticated;

create table if not exists public.weekly_reviews (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  position integer not null,
  plan_id text not null,
  week_start date not null,
  week_end date not null,
  created_at timestamptz,
  stats jsonb,
  findings jsonb,
  synced_at timestamptz not null default now(),
  primary key (user_id, id),
  foreign key (user_id, plan_id) references public.study_plans (user_id, id) on delete cascade,
  unique (user_id, plan_id, week_start),
  check (week_end >= week_start)
);
comment on table public.weekly_reviews is 'Saved weekly reviews: the figures and findings of a week.';
alter table public.weekly_reviews add column if not exists created_at timestamptz;
alter table public.weekly_reviews add column if not exists stats jsonb;
alter table public.weekly_reviews add column if not exists findings jsonb;
create index if not exists weekly_reviews_plan_id_idx on public.weekly_reviews (user_id, plan_id);
alter table public.weekly_reviews enable row level security;
drop trigger if exists weekly_reviews_synced_at on public.weekly_reviews;
create trigger weekly_reviews_synced_at before update on public.weekly_reviews for each row execute function public.touch_synced_at();
drop policy if exists "weekly_reviews: select own" on public.weekly_reviews;
create policy "weekly_reviews: select own" on public.weekly_reviews for select to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "weekly_reviews: insert own" on public.weekly_reviews;
create policy "weekly_reviews: insert own" on public.weekly_reviews for insert to authenticated with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "weekly_reviews: update own" on public.weekly_reviews;
create policy "weekly_reviews: update own" on public.weekly_reviews for update to authenticated using (user_id = (select auth.uid()) and (select public.is_member())) with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "weekly_reviews: delete own" on public.weekly_reviews;
create policy "weekly_reviews: delete own" on public.weekly_reviews for delete to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
revoke all on public.weekly_reviews from anon, public;
grant select, insert, update, delete on public.weekly_reviews to authenticated;

create table if not exists public.calibration_suggestions (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  review_id text not null,
  position integer not null,
  kind text not null,
  body text,
  data jsonb,
  status text not null,
  synced_at timestamptz not null default now(),
  primary key (user_id, id),
  foreign key (user_id, review_id) references public.weekly_reviews (user_id, id) on delete cascade,
  check (status in ('open','applied','dismissed'))
);
comment on table public.calibration_suggestions is 'Suggested changes from a weekly review (including workload calibration), and whether applied or dismissed.';
alter table public.calibration_suggestions add column if not exists body text;
alter table public.calibration_suggestions add column if not exists data jsonb;
create index if not exists calibration_suggestions_review_id_idx on public.calibration_suggestions (user_id, review_id);
alter table public.calibration_suggestions enable row level security;
drop trigger if exists calibration_suggestions_synced_at on public.calibration_suggestions;
create trigger calibration_suggestions_synced_at before update on public.calibration_suggestions for each row execute function public.touch_synced_at();
drop policy if exists "calibration_suggestions: select own" on public.calibration_suggestions;
create policy "calibration_suggestions: select own" on public.calibration_suggestions for select to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "calibration_suggestions: insert own" on public.calibration_suggestions;
create policy "calibration_suggestions: insert own" on public.calibration_suggestions for insert to authenticated with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "calibration_suggestions: update own" on public.calibration_suggestions;
create policy "calibration_suggestions: update own" on public.calibration_suggestions for update to authenticated using (user_id = (select auth.uid()) and (select public.is_member())) with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "calibration_suggestions: delete own" on public.calibration_suggestions;
create policy "calibration_suggestions: delete own" on public.calibration_suggestions for delete to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
revoke all on public.calibration_suggestions from anon, public;
grant select, insert, update, delete on public.calibration_suggestions to authenticated;

create table if not exists public.missed_day_records (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  plan_id text not null,
  missed_dates jsonb,
  tasks integer,
  minutes double precision,
  resolution text,
  created_at timestamptz,
  synced_at timestamptz not null default now(),
  primary key (user_id, id),
  foreign key (user_id, plan_id) references public.study_plans (user_id, id) on delete cascade
);
comment on table public.missed_day_records is 'Missed work and how it was handled (moved, spread, re-planned).';
alter table public.missed_day_records add column if not exists missed_dates jsonb;
alter table public.missed_day_records add column if not exists tasks integer;
alter table public.missed_day_records add column if not exists minutes double precision;
alter table public.missed_day_records add column if not exists resolution text;
alter table public.missed_day_records add column if not exists created_at timestamptz;
create index if not exists missed_day_records_plan_id_idx on public.missed_day_records (user_id, plan_id);
alter table public.missed_day_records enable row level security;
drop trigger if exists missed_day_records_synced_at on public.missed_day_records;
create trigger missed_day_records_synced_at before update on public.missed_day_records for each row execute function public.touch_synced_at();
drop policy if exists "missed_day_records: select own" on public.missed_day_records;
create policy "missed_day_records: select own" on public.missed_day_records for select to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "missed_day_records: insert own" on public.missed_day_records;
create policy "missed_day_records: insert own" on public.missed_day_records for insert to authenticated with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "missed_day_records: update own" on public.missed_day_records;
create policy "missed_day_records: update own" on public.missed_day_records for update to authenticated using (user_id = (select auth.uid()) and (select public.is_member())) with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "missed_day_records: delete own" on public.missed_day_records;
create policy "missed_day_records: delete own" on public.missed_day_records for delete to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
revoke all on public.missed_day_records from anon, public;
grant select, insert, update, delete on public.missed_day_records to authenticated;

create table if not exists public.completion_history (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  happened_at timestamptz not null,
  tie integer not null,
  type text not null,
  subject_id text,
  ref text,
  ok boolean,
  synced_at timestamptz not null default now(),
  primary key (user_id, id)
);
comment on table public.completion_history is 'History of what you did: topics studied and completed, tasks done, sessions recorded, and so on.';
alter table public.completion_history add column if not exists subject_id text;
alter table public.completion_history add column if not exists ref text;
alter table public.completion_history add column if not exists ok boolean;
create index if not exists completion_history_happened_at_idx on public.completion_history (user_id, happened_at);
alter table public.completion_history enable row level security;
drop trigger if exists completion_history_synced_at on public.completion_history;
create trigger completion_history_synced_at before update on public.completion_history for each row execute function public.touch_synced_at();
drop policy if exists "completion_history: select own" on public.completion_history;
create policy "completion_history: select own" on public.completion_history for select to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "completion_history: insert own" on public.completion_history;
create policy "completion_history: insert own" on public.completion_history for insert to authenticated with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "completion_history: update own" on public.completion_history;
create policy "completion_history: update own" on public.completion_history for update to authenticated using (user_id = (select auth.uid()) and (select public.is_member())) with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "completion_history: delete own" on public.completion_history;
create policy "completion_history: delete own" on public.completion_history for delete to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
revoke all on public.completion_history from anon, public;
grant select, insert, update, delete on public.completion_history to authenticated;

create table if not exists public.user_settings (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  prefs jsonb not null,
  synced_at timestamptz not null default now(),
  primary key (user_id)
);
comment on table public.user_settings is 'Reading preferences.';
alter table public.user_settings enable row level security;
drop trigger if exists user_settings_synced_at on public.user_settings;
create trigger user_settings_synced_at before update on public.user_settings for each row execute function public.touch_synced_at();
drop policy if exists "user_settings: select own" on public.user_settings;
create policy "user_settings: select own" on public.user_settings for select to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "user_settings: insert own" on public.user_settings;
create policy "user_settings: insert own" on public.user_settings for insert to authenticated with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "user_settings: update own" on public.user_settings;
create policy "user_settings: update own" on public.user_settings for update to authenticated using (user_id = (select auth.uid()) and (select public.is_member())) with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "user_settings: delete own" on public.user_settings;
create policy "user_settings: delete own" on public.user_settings for delete to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
revoke all on public.user_settings from anon, public;
grant select, insert, update, delete on public.user_settings to authenticated;

create table if not exists public.course_plan (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  state jsonb not null,
  synced_at timestamptz not null default now(),
  primary key (user_id)
);
comment on table public.course_plan is 'Course Planner: the saved plan, one document per user (courses, ticked lectures, dates and settings).';
alter table public.course_plan enable row level security;
drop trigger if exists course_plan_synced_at on public.course_plan;
create trigger course_plan_synced_at before update on public.course_plan for each row execute function public.touch_synced_at();
drop policy if exists "course_plan: select own" on public.course_plan;
create policy "course_plan: select own" on public.course_plan for select to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "course_plan: insert own" on public.course_plan;
create policy "course_plan: insert own" on public.course_plan for insert to authenticated with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "course_plan: update own" on public.course_plan;
create policy "course_plan: update own" on public.course_plan for update to authenticated using (user_id = (select auth.uid()) and (select public.is_member())) with check (user_id = (select auth.uid()) and (select public.is_member()));
drop policy if exists "course_plan: delete own" on public.course_plan;
create policy "course_plan: delete own" on public.course_plan for delete to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));
revoke all on public.course_plan from anon, public;
grant select, insert, update, delete on public.course_plan to authenticated;

-- Playlists are learning resources of type "playlist"; their videos are in playlist_videos.
create or replace view public.playlists with (security_invoker = true) as
  select r.user_id, r.id, r.title, r.subject_id, r.unit_id, r.topic_id, r.url, r.status, r.created_at, r.updated_at,
    (select count(*) from public.playlist_videos v where v.user_id = r.user_id and v.resource_id = r.id) as videos,
    (select coalesce(sum(v.seconds), 0) / 60.0 from public.playlist_videos v where v.user_id = r.user_id and v.resource_id = r.id) as total_minutes,
    (select coalesce(sum(v.seconds) filter (where v.done), 0) / 60.0 from public.playlist_videos v where v.user_id = r.user_id and v.resource_id = r.id) as watched_minutes
  from public.resources r where r.type = 'playlist';
comment on view public.playlists is 'Playlists with their number of videos, total and watched minutes.';

-- Milestones: workload planned and completed per month of each plan's current schedule.
create or replace view public.plan_milestones with (security_invoker = true) as
  select t.user_id, t.plan_id, date_trunc('month', t.task_date)::date as month,
    sum(t.estimate_min) as planned_min, sum(least(t.done_min, t.estimate_min)) as done_min,
    count(*) as tasks, count(*) filter (where t.status = 'done') as tasks_done
  from public.scheduled_tasks t
  join public.study_plans p on p.user_id = t.user_id and p.id = t.plan_id and p.version_id = t.version_id
  group by t.user_id, t.plan_id, date_trunc('month', t.task_date);
comment on view public.plan_milestones is 'Monthly milestones of each plan: workload planned and completed, tasks done.';

revoke all on public.playlists, public.plan_milestones from anon, public;
grant select on public.playlists, public.plan_milestones to authenticated;

commit;
