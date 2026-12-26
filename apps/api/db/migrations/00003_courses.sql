-- cspell:words Saket NPTEL plpgsql stmts
-- Subjects, the one syllabus of each, the material of courses and each person's progress with it.
--
-- Row level security is forced on what the owner of the tables has no reason to read. It is not forced on the subjects and
-- syllabuses, which the next migration seeds, and the functions that see every course read the two tables of who has a
-- course through a policy for the owner alone.
--
-- Ids of units, topics and subtopics are unique inside their subject, so every key and reference has the subject in it.
-- A topic is never deleted: part B hangs what students wrote on (subject_id, id).

-- What the SQL linter is told not to ask for here: goose runs this file in one transaction, and the tables that are new are
-- empty. The one that is not holds eleven rows, so checking or indexing them holds nobody up.
-- squawk-ignore-file prefer-robust-stmts, require-concurrent-index-creation, prefer-bigint-over-int, prefer-bigint-over-smallint
-- squawk-ignore-file adding-foreign-key-constraint, constraint-missing-not-valid, adding-not-nullable-field

-- +goose Up
set local lock_timeout = '2s';
set local statement_timeout = '30s';

-- ------------------------------------------------------------------ subjects

create table courseflow.subjects (
  id    text primary key check (id ~ '^[a-z0-9_]{1,40}$'),
  -- The order they were made in.
  made  integer generated always as identity unique,
  name  text not null check (char_length(name) between 1 and 80),
  short text not null check (char_length(short) between 1 and 10),
  slot  smallint not null check (slot between 0 and 7)
);
create unique index subjects_short on courseflow.subjects (lower(short));

-- From data/catalog/subjects.json. A test keeps the two the same.
insert into courseflow.subjects (id, name, short, slot) values
  ('daa', 'Design and Analysis of Algorithms', 'DAA', 0),
  ('os', 'Operating Systems', 'OS', 1),
  ('adc', 'Analog and Digital Communication', 'ADC', 2),
  ('se', 'Software Engineering', 'SE', 3),
  ('cn', 'Computer Networks', 'CN', 4);

alter table courseflow.catalog_courses add column subject_id text references courseflow.subjects (id);

-- From the subjectKey of data/catalog/courses.json. A test keeps the two the same.
update courseflow.catalog_courses c set subject_id = s.subject_id
from (values
  ('se_nptel', 'se'), ('cn_full', 'cn'), ('os_full', 'os'), ('adc_ef', 'adc'), ('ab_dsa_algo', 'daa'), ('adc', 'adc'),
  ('os_gate', 'os'), ('os_yt', 'os'), ('cn_yt', 'cn'), ('striver', 'daa'), ('ab_yt_only', 'daa')
) as s (course_id, subject_id)
where c.id = s.course_id;

alter table courseflow.catalog_courses alter column subject_id set not null;
create index catalog_courses_subject on courseflow.catalog_courses (subject_id);

-- ------------------------------------------------------------------ syllabuses

-- The row stays when the syllabus is removed, so that the version goes on.
create table courseflow.syllabuses (
  subject_id  text primary key references courseflow.subjects (id) on delete cascade,
  version     integer not null check (version >= 1),
  removed_at  timestamptz,
  kind        text not null check (kind in ('received', 'pasted', 'file', 'json', 'manual')),
  label       text not null default '',
  file_name   text not null default '',
  code        text not null default '',
  raw_text    text not null default '',
  readings    text[] not null default '{}',
  imported_at timestamptz not null,
  updated_at  timestamptz not null,
  edited      boolean not null default false
);

create table courseflow.units (
  subject_id text not null references courseflow.syllabuses (subject_id) on delete cascade,
  id         text not null check (char_length(id) between 1 and 100),
  position   integer not null check (position >= 1),
  label      text not null,
  title      text not null default '',
  hours      text not null default '',
  flags      jsonb not null default '[]' check (jsonb_typeof(flags) = 'array'),
  primary key (subject_id, id)
);

-- A topic that is not in the syllabus any more has removed_at, and no unit once that is gone too.
create table courseflow.topics (
  subject_id    text not null references courseflow.syllabuses (subject_id) on delete cascade,
  id            text not null check (char_length(id) between 1 and 100),
  unit_id       text,
  position      integer not null check (position >= 1),
  number        text not null default '',
  title         text not null,
  group_name    text not null default '',
  added_by_hand boolean not null default false,
  flags         jsonb not null default '[]' check (jsonb_typeof(flags) = 'array'),
  removed_at    timestamptz,
  merged_into   text,
  primary key (subject_id, id),
  foreign key (subject_id, unit_id) references courseflow.units (subject_id, id) on delete set null (unit_id),
  foreign key (subject_id, merged_into) references courseflow.topics (subject_id, id),
  check (removed_at is not null or unit_id is not null),
  check (merged_into is null or removed_at is not null)
);
create index topics_unit on courseflow.topics (subject_id, unit_id);
create index topics_merged on courseflow.topics (subject_id, merged_into);
-- Those removed last are read without going through every one that ever was.
create index topics_removed on courseflow.topics (subject_id, removed_at desc, position, id)
  where removed_at is not null and merged_into is null;
-- Whether an id is taken is asked across subjects.
create index topics_id on courseflow.topics (id);

create table courseflow.subtopics (
  subject_id text not null,
  id         text not null check (char_length(id) between 1 and 100),
  topic_id   text not null,
  position   integer not null check (position >= 1),
  title      text not null,
  flags      jsonb not null default '[]' check (jsonb_typeof(flags) = 'array'),
  primary key (subject_id, id),
  foreign key (subject_id, topic_id) references courseflow.topics (subject_id, id) on delete cascade
);
create index subtopics_topic on courseflow.subtopics (subject_id, topic_id);

-- The last merging of repeated topics, with what it takes to undo it.
create table courseflow.syllabus_merges (
  subject_id  text primary key references courseflow.syllabuses (subject_id) on delete cascade,
  version     integer not null check (version >= 1),
  before      jsonb not null check (jsonb_typeof(before) = 'object'),
  into_topics jsonb not null check (jsonb_typeof(into_topics) = 'object')
);

-- ------------------------------------------------------------------ material

create table courseflow.material (
  id         uuid primary key default gen_random_uuid(),
  course_id  text not null references courseflow.catalog_courses (id) on delete cascade,
  kind       text not null check (kind in ('note', 'pdf', 'slides', 'image', 'page')),
  title      text not null check (char_length(title) between 1 and 200),
  url        text not null default '' check (url = '' or (url like 'https://%' and char_length(url) <= 2000)),
  markdown   text not null default '' check (char_length(markdown) <= 100000),
  published  boolean not null default false,
  version    integer not null check (version >= 1),
  -- Deleted material has no place in the order.
  position   integer check (position >= 1),
  updated_at timestamptz not null,
  deleted_at timestamptz,
  check ((kind = 'note' and url = '') or (kind <> 'note' and url <> '' and markdown = '')),
  check ((position is null) = (deleted_at is not null))
);
create index material_course on courseflow.material (course_id, position);

create table courseflow.material_progress (
  user_id     uuid not null references courseflow.users (id) on delete cascade,
  material_id uuid not null references courseflow.material (id) on delete cascade,
  status      text not null check (status in ('not_started', 'in_progress', 'completed')),
  updated_at  timestamptz not null,
  primary key (user_id, material_id)
);
create index material_progress_material on courseflow.material_progress (material_id);

-- ------------------------------------------------------------------ what sees every course
-- A person cannot see every course of a subject, so asking "in all of them" as that person would give a wrong yes. These
-- run as the owner of the tables and answer for courseflow.uid() alone.

create policy definer_reads on courseflow.course_members for select to current_user using (true);
create policy definer_reads on courseflow.course_editors for select to current_user using (true);

create function courseflow.is_active() returns boolean language sql stable security definer set search_path = '' as
$$
  select exists (select 1 from courseflow.users where id = courseflow.uid() and status = 'active')
$$;

-- Those of which the person may see a course, and all of them to an owner.
create function courseflow.readable_subjects() returns setof text language sql stable security definer
set search_path = '' as
$$
  select s.id from courseflow.subjects s
  where courseflow.is_owner() or (
    courseflow.is_active() and exists (
      select 1 from courseflow.catalog_courses c
      where c.subject_id = s.id and (
        c.visibility = 'everyone'
        or exists (
          select 1 from courseflow.course_members m where m.user_id = courseflow.uid() and m.course_id = c.id
        )
        or exists (
          select 1 from courseflow.course_editors e
          where e.user_id = courseflow.uid() and e.course_id = c.id and (e.material or e.tests or e.grades)
        )
      )
    )
  )
$$;

-- The owner, and whoever holds the material switch in every course of the subject. A subject without a course is the
-- owner's alone.
create function courseflow.editable_subjects() returns setof text language sql stable security definer
set search_path = '' as
$$
  select s.id from courseflow.subjects s
  where courseflow.is_owner() or (
    courseflow.is_active()
    and exists (select 1 from courseflow.catalog_courses c where c.subject_id = s.id)
    and not exists (
      select 1 from courseflow.catalog_courses c
      where c.subject_id = s.id and not exists (
        select 1 from courseflow.course_editors e
        where e.user_id = courseflow.uid() and e.course_id = c.id and e.material
      )
    )
  )
$$;

-- Where the person may write material.
create function courseflow.material_courses() returns setof text language sql stable security definer
set search_path = '' as
$$
  select c.id from courseflow.catalog_courses c
  where courseflow.is_owner() or (
    courseflow.is_active() and exists (
      select 1 from courseflow.course_editors e
      where e.user_id = courseflow.uid() and e.course_id = c.id and e.material
    )
  )
$$;

-- Every course of the subjects the person may read, also those they may not see: whether they may edit a syllabus
-- depends on all of them.
create function courseflow.subject_courses() returns setof courseflow.catalog_courses language sql stable
security definer set search_path = '' as
$$
  select c.* from courseflow.catalog_courses c
  where c.subject_id in (select courseflow.readable_subjects())
$$;

-- Which of these ids a topic of any subject has or once had: such an id never goes to another topic. It answers whoever
-- changes a syllabus, and with the ids alone.
create function courseflow.taken_topics(asked text[]) returns setof text language sql stable security definer
set search_path = '' as
$$
  select distinct t.id from courseflow.topics t
  where t.id = any(asked) and exists (select 1 from courseflow.editable_subjects())
$$;

revoke all on all functions in schema courseflow from public;
grant execute on function courseflow.is_active(), courseflow.readable_subjects(), courseflow.editable_subjects(),
  courseflow.material_courses(), courseflow.subject_courses(), courseflow.taken_topics(text[]) to courseflow_app;

-- ------------------------------------------------------------------ row level security

alter table courseflow.subjects enable row level security;
alter table courseflow.syllabuses enable row level security;
alter table courseflow.units enable row level security;
alter table courseflow.topics enable row level security;
alter table courseflow.subtopics enable row level security;
alter table courseflow.syllabus_merges enable row level security, force row level security;
alter table courseflow.material enable row level security, force row level security;
alter table courseflow.material_progress enable row level security, force row level security;

-- ---- courses and who has them: the owner writes

grant insert (id, position, name, colour, visibility, subject_id) on courseflow.catalog_courses to courseflow_app;
grant update (name, colour, visibility, subject_id) on courseflow.catalog_courses to courseflow_app;
create policy owner_adds on courseflow.catalog_courses for insert to courseflow_app
  with check ((select courseflow.is_owner()));
create policy owner_changes on courseflow.catalog_courses for update to courseflow_app
  using ((select courseflow.is_owner())) with check ((select courseflow.is_owner()));

grant insert (user_id, course_id), delete on courseflow.course_members to courseflow_app;
create policy owner_gives on courseflow.course_members for insert to courseflow_app
  with check ((select courseflow.is_owner()));
create policy owner_takes on courseflow.course_members for delete to courseflow_app
  using ((select courseflow.is_owner()));

grant insert (user_id, course_id, material, tests, grades), delete on courseflow.course_editors to courseflow_app;
grant update (material, tests, grades) on courseflow.course_editors to courseflow_app;
create policy owner_adds on courseflow.course_editors for insert to courseflow_app
  with check ((select courseflow.is_owner()));
create policy owner_changes on courseflow.course_editors for update to courseflow_app
  using ((select courseflow.is_owner())) with check ((select courseflow.is_owner()));
create policy owner_removes on courseflow.course_editors for delete to courseflow_app
  using ((select courseflow.is_owner()));

-- ---- subjects

grant select, insert (id, name, short, slot) on courseflow.subjects to courseflow_app;
grant update (name, short, slot) on courseflow.subjects to courseflow_app;
create policy read_visible on courseflow.subjects for select to courseflow_app
  using (id in (select courseflow.readable_subjects()));
create policy owner_adds on courseflow.subjects for insert to courseflow_app
  with check ((select courseflow.is_owner()));
create policy owner_changes on courseflow.subjects for update to courseflow_app
  using ((select courseflow.is_owner())) with check ((select courseflow.is_owner()));

-- ---- syllabuses: whoever reads the subject reads, whoever may edit all of it writes
-- The subject of a row cannot be changed: nothing is granted to do it with.

grant select, insert on courseflow.syllabuses to courseflow_app;
grant update (version, removed_at, kind, label, file_name, code, raw_text, readings, imported_at, updated_at, edited)
  on courseflow.syllabuses to courseflow_app;
create policy read_visible on courseflow.syllabuses for select to courseflow_app
  using (subject_id in (select courseflow.readable_subjects()));
create policy editor_adds on courseflow.syllabuses for insert to courseflow_app
  with check (subject_id in (select courseflow.editable_subjects()));
create policy editor_changes on courseflow.syllabuses for update to courseflow_app
  using (subject_id in (select courseflow.editable_subjects()))
  with check (subject_id in (select courseflow.editable_subjects()));

grant select, insert, delete on courseflow.units to courseflow_app;
grant update (position, label, title, hours, flags) on courseflow.units to courseflow_app;
create policy read_visible on courseflow.units for select to courseflow_app
  using (subject_id in (select courseflow.readable_subjects()));
create policy editor_adds on courseflow.units for insert to courseflow_app
  with check (subject_id in (select courseflow.editable_subjects()));
create policy editor_changes on courseflow.units for update to courseflow_app
  using (subject_id in (select courseflow.editable_subjects()))
  with check (subject_id in (select courseflow.editable_subjects()));
create policy editor_removes on courseflow.units for delete to courseflow_app
  using (subject_id in (select courseflow.editable_subjects()));

-- No delete: a topic is only ever marked.
grant select, insert on courseflow.topics to courseflow_app;
grant update (unit_id, position, number, title, group_name, added_by_hand, flags, removed_at, merged_into)
  on courseflow.topics to courseflow_app;
create policy read_visible on courseflow.topics for select to courseflow_app
  using (subject_id in (select courseflow.readable_subjects()));
create policy editor_adds on courseflow.topics for insert to courseflow_app
  with check (subject_id in (select courseflow.editable_subjects()));
create policy editor_changes on courseflow.topics for update to courseflow_app
  using (subject_id in (select courseflow.editable_subjects()))
  with check (subject_id in (select courseflow.editable_subjects()));

grant select, insert, delete on courseflow.subtopics to courseflow_app;
grant update (topic_id, position, title, flags) on courseflow.subtopics to courseflow_app;
create policy read_visible on courseflow.subtopics for select to courseflow_app
  using (subject_id in (select courseflow.readable_subjects()));
create policy editor_adds on courseflow.subtopics for insert to courseflow_app
  with check (subject_id in (select courseflow.editable_subjects()));
create policy editor_changes on courseflow.subtopics for update to courseflow_app
  using (subject_id in (select courseflow.editable_subjects()))
  with check (subject_id in (select courseflow.editable_subjects()));
create policy editor_removes on courseflow.subtopics for delete to courseflow_app
  using (subject_id in (select courseflow.editable_subjects()));

grant select, insert, delete on courseflow.syllabus_merges to courseflow_app;
grant update (version, before, into_topics) on courseflow.syllabus_merges to courseflow_app;
create policy editor_only on courseflow.syllabus_merges to courseflow_app
  using (subject_id in (select courseflow.editable_subjects()))
  with check (subject_id in (select courseflow.editable_subjects()));

-- ---- material

grant select, delete on courseflow.material to courseflow_app;
grant insert (id, course_id, kind, title, url, markdown, published, version, position, updated_at, deleted_at)
  on courseflow.material to courseflow_app;
-- Not the course: material never moves to another one.
grant update (kind, title, url, markdown, published, version, position, updated_at, deleted_at)
  on courseflow.material to courseflow_app;
-- The catalogue has its own row level security, so the courses in it are those the person may see.
create policy read_published on courseflow.material for select to courseflow_app
  using (
    course_id in (select courseflow.material_courses())
    or (
      (select courseflow.is_active()) and published and deleted_at is null
      and course_id in (select c.id from courseflow.catalog_courses c)
    )
  );
create policy editor_adds on courseflow.material for insert to courseflow_app
  with check (course_id in (select courseflow.material_courses()));
create policy editor_changes on courseflow.material for update to courseflow_app
  using (course_id in (select courseflow.material_courses()))
  with check (course_id in (select courseflow.material_courses()));
-- Only what was deleted can be purged.
create policy editor_purges on courseflow.material for delete to courseflow_app
  using (deleted_at is not null and course_id in (select courseflow.material_courses()));

grant select, insert on courseflow.material_progress to courseflow_app;
grant update (status, updated_at) on courseflow.material_progress to courseflow_app;
create policy read_own on courseflow.material_progress for select to courseflow_app
  using (user_id = (select courseflow.uid()));
create policy add_own on courseflow.material_progress for insert to courseflow_app
  with check (
    user_id = (select courseflow.uid()) and (select courseflow.is_active())
    and material_id in (
      select m.id from courseflow.material m
      where m.published and m.deleted_at is null and m.course_id in (select c.id from courseflow.catalog_courses c)
    )
  );
create policy change_own on courseflow.material_progress for update to courseflow_app
  using (user_id = (select courseflow.uid()))
  with check (
    user_id = (select courseflow.uid()) and (select courseflow.is_active())
    and material_id in (
      select m.id from courseflow.material m
      where m.published and m.deleted_at is null and m.course_id in (select c.id from courseflow.catalog_courses c)
    )
  );

-- ---- audit: an editor records what they did with material and syllabuses, and nothing else

-- The target is something that they may change: a syllabus by its subject, material by its id, deleted material too.
-- The lists are read once for a statement, and the material by its key. It takes no lock that stops anybody.
create policy editors_add on courseflow.audit_log for insert to courseflow_app
  with check (
    actor_id = (select courseflow.uid())
    and case
      when action like 'syllabus.%' then target in (select courseflow.editable_subjects())
      when action like 'material.%' and pg_input_is_valid(target, 'uuid') then exists (
        select 1 from courseflow.material m
        where m.id = target::uuid and m.course_id in (select courseflow.material_courses())
      )
      else false
    end
  );

-- +goose Down
-- Only for local use: production never migrates down.
drop policy editors_add on courseflow.audit_log;
drop policy owner_adds on courseflow.catalog_courses;
drop policy owner_changes on courseflow.catalog_courses;
drop policy owner_gives on courseflow.course_members;
drop policy owner_takes on courseflow.course_members;
drop policy definer_reads on courseflow.course_members;
drop policy owner_adds on courseflow.course_editors;
drop policy owner_changes on courseflow.course_editors;
drop policy owner_removes on courseflow.course_editors;
drop policy definer_reads on courseflow.course_editors;
revoke insert, update on courseflow.catalog_courses from courseflow_app;
revoke insert, delete on courseflow.course_members from courseflow_app;
revoke insert, update, delete on courseflow.course_editors from courseflow_app;
-- squawk-ignore ban-drop-function
drop function courseflow.subject_courses();
-- squawk-ignore ban-drop-table
drop table courseflow.material_progress, courseflow.material, courseflow.syllabus_merges, courseflow.subtopics,
  courseflow.topics, courseflow.units, courseflow.syllabuses;
-- squawk-ignore ban-drop-column
alter table courseflow.catalog_courses drop column subject_id;
-- squawk-ignore ban-drop-table
drop table courseflow.subjects cascade;
-- squawk-ignore ban-drop-function
drop function courseflow.readable_subjects(), courseflow.editable_subjects(), courseflow.material_courses(),
  courseflow.is_active(), courseflow.taken_topics(text[]);
