/**
 * Generates the Supabase (PostgreSQL) schema from the table list in tables.ts: one table per record type, owned by
 * the signed-in user, protected by Row Level Security, readable and writable only by members on the allow-list.
 * Run `npm run schema` to write supabase/schema.sql.
 */
import { TABLES, type Col, type TableSpec } from './tables'

const SQL_TYPE: Record<Col['type'], string> = {
  text: 'text', int: 'integer', float: 'double precision', bool: 'boolean', date: 'date', ts: 'timestamptz', json: 'jsonb',
}

/** Value checks the app always meets; the database refuses anything else. */
const CHECKS: Record<string, string[]> = {
  subjects: ["slot between 0 and 7"],
  resources: ["type in ('video','playlist','book','reading','pdf','questions','revision','custom')", "status in ('not-started','in-progress','completed')", 'duration_min is null or duration_min >= 0'],
  playlist_videos: ['seconds is null or seconds >= 0'],
  workload_estimates: ['minutes >= 0'],
  topic_progress: ["status in ('not-started','in-progress','completed')"],
  item_progress: ['done_min >= 0'],
  activity_pace: ["kind in ('reading','lecture','practice','revision','custom')", 'factor > 0'],
  study_plans: ["status in ('draft','active','paused','completed','archived')", 'current_end >= current_start', 'original_end >= original_start'],
  user_availability: ['jsonb_typeof(weekday_min) = \'array\' and jsonb_array_length(weekday_min) = 7'],
  calendar_entries: ['minutes >= 0'],
  break_records: ['end_date >= start_date', "mode in ('extend','buffer','compensate')"],
  scheduled_tasks: ["status in ('pending','partial','done','skipped')", "kind in ('reading','lecture','practice','revision','custom')", 'estimate_min >= 0', 'done_min >= 0'],
  study_sessions: ['minutes >= 0', "source in ('timer','manual')"],
  lecture_positions: ['position_sec is null or position_sec >= 0'],
  lecture_notes: ['at_sec >= 0'],
  lecture_bookmarks: ['at_sec >= 0'],
  recall_checkpoints: ['at_sec >= 0', "last_result is null or last_result in ('recalled','missed')"],
  calibration_suggestions: ["status in ('open','applied','dismissed')"],
  weekly_reviews: ['week_end >= week_start'],
}

/** One of each per user. */
const UNIQUE: Record<string, string[]> = {
  plan_versions: ['plan_id, n'],
  weekly_reviews: ['plan_id, week_start'],
  calendar_entries: ['plan_id, entry_date'],
}

const INDEXES: Record<string, string[]> = {
  units: ['subject_id'], topics: ['unit_id'], playlist_videos: ['resource_id'], workload_estimates: ['topic_id'],
  user_availability: [], calendar_entries: ['plan_id'], plan_versions: ['plan_id'], pause_history: ['plan_id'], break_records: ['plan_id'],
  scheduled_tasks: ['plan_id', 'task_date'], rescheduled_activities: ['task_id'], study_sessions: ['session_date'], weekly_reviews: ['plan_id'],
  calibration_suggestions: ['review_id'], missed_day_records: ['plan_id'], completion_history: ['happened_at'],
}

function tableSql(t: TableSpec): string {
  const lines = [
    '  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade',
    ...t.cols.map((c) => `  ${c.name} ${SQL_TYPE[c.type]}${c.notNull ? ' not null' : ''}`),
    '  synced_at timestamptz not null default now()',
    `  primary key (user_id${t.key ? `, ${t.key}` : ''})`,
  ]
  if (t.parent) lines.push(`  foreign key (user_id, ${t.parent.col}) references public.${t.parent.table} (user_id, ${t.parent.refCol}) on delete cascade`)
  for (const u of UNIQUE[t.table] ?? []) lines.push(`  unique (user_id, ${u})`)
  for (const ch of CHECKS[t.table] ?? []) lines.push(`  check (${ch})`)
  const out = [`create table if not exists public.${t.table} (\n${lines.join(',\n')}\n);`, `comment on table public.${t.table} is '${t.comment.replace(/'/g, "''")}';`]
  // Columns added in later versions reach tables made by an earlier run of this script.
  for (const c of t.cols.filter((x) => !x.notNull)) out.push(`alter table public.${t.table} add column if not exists ${c.name} ${SQL_TYPE[c.type]};`)
  for (const col of INDEXES[t.table] ?? []) out.push(`create index if not exists ${t.table}_${col}_idx on public.${t.table} (user_id, ${col});`)
  out.push(
    `alter table public.${t.table} enable row level security;`,
    `drop trigger if exists ${t.table}_synced_at on public.${t.table};`,
    `create trigger ${t.table}_synced_at before update on public.${t.table} for each row execute function public.touch_synced_at();`,
    ...(['select', 'insert', 'update', 'delete'] as const).flatMap((op) => {
      const own = '(user_id = (select auth.uid()) and (select public.is_member()))'
      const clause = op === 'insert' ? `with check ${own}` : op === 'update' ? `using ${own} with check ${own}` : `using ${own}`
      return [`drop policy if exists "${t.table}: ${op} own" on public.${t.table};`, `create policy "${t.table}: ${op} own" on public.${t.table} for ${op} to authenticated ${clause};`]
    }),
    `revoke all on public.${t.table} from anon, public;`,
    `grant select, insert, update, delete on public.${t.table} to authenticated;`,
  )
  return out.join('\n')
}

export function schemaSql(): string {
  const head = `-- CourseFlow database schema (Supabase / PostgreSQL), generated from src/sync/tables.ts by \`npm run schema\`.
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
`
  const body = TABLES.map(tableSql).join('\n\n')
  const views = `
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
`
  return `${head}\n${body}\n${views}`
}
