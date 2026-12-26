-- cspell:words execrows hashtextextended jsonb recordset
-- The syllabus of each subject. Writing is in sets: a syllabus has thousands of rows.

-- name: HoldSyllabus :exec
select pg_advisory_xact_lock(hashtextextended('courseflow.syllabus:' || @subject_id::text, 0));

-- name: ReadSyllabus :one
-- All in one statement, so that a change being saved meanwhile is seen whole or not at all.
select s.subject_id, s.version, s.removed_at, s.kind, s.label, s.file_name, s.code, s.raw_text, s.readings,
  s.imported_at, s.updated_at, s.edited,
  coalesce((
    select jsonb_agg(to_jsonb(u) order by u.position, u.id) from courseflow.units u where u.subject_id = s.subject_id
  ), '[]')::jsonb as units,
  coalesce((
    select jsonb_agg(to_jsonb(t) order by t.position, t.id) from courseflow.topics t
    where t.subject_id = s.subject_id and t.removed_at is null
  ), '[]')::jsonb as topics,
  coalesce((
    select jsonb_agg(to_jsonb(p) order by p.position, p.id) from courseflow.subtopics p
    join courseflow.topics t on t.subject_id = p.subject_id and t.id = p.topic_id
    where p.subject_id = s.subject_id and t.removed_at is null
  ), '[]')::jsonb as subtopics
from courseflow.syllabuses s
where s.subject_id = @subject_id;

-- name: ReadRemovedTopics :one
-- The ones removed last, and no more than asked for. Those merged into another are not among them.
with gone as (
  select t.* from courseflow.topics t
  where t.subject_id = @subject_id and t.removed_at is not null and t.merged_into is null
  order by t.removed_at desc, t.position, t.id
  limit @most
)
select
  coalesce((
    select jsonb_agg(to_jsonb(g) order by g.removed_at desc, g.position, g.id) from gone g
  ), '[]')::jsonb as topics,
  coalesce((
    select jsonb_agg(to_jsonb(p) order by p.position, p.id) from gone g
    join courseflow.subtopics p on p.subject_id = g.subject_id and p.topic_id = g.id
  ), '[]')::jsonb as subtopics;

-- name: TakenTopics :many
select id::text from courseflow.taken_topics(@ids::text[]) as id;

-- name: SaveSyllabusHead :exec
insert into courseflow.syllabuses (subject_id, version, removed_at, kind, label, file_name, code, raw_text, readings,
  imported_at, updated_at, edited)
values (@subject_id, @version, null, @kind, @label, @file_name, @code, @raw_text, @readings::text[], @imported_at,
  @updated_at, @edited)
on conflict (subject_id) do update set version = excluded.version, removed_at = null, kind = excluded.kind,
  label = excluded.label, file_name = excluded.file_name, code = excluded.code, raw_text = excluded.raw_text,
  readings = excluded.readings, imported_at = excluded.imported_at, updated_at = excluded.updated_at,
  edited = excluded.edited;

-- name: SaveUnits :exec
insert into courseflow.units (subject_id, id, position, label, title, hours, flags)
select @subject_id::text, r.id, r.position, r.label, r.title, r.hours, r.flags
from jsonb_populate_recordset(null::courseflow.units, @units::jsonb) r
on conflict (subject_id, id) do update set position = excluded.position, label = excluded.label,
  title = excluded.title, hours = excluded.hours, flags = excluded.flags;

-- name: SaveTopics :exec
-- One that is back loses the mark, and what it was merged into.
insert into courseflow.topics (subject_id, id, unit_id, position, number, title, group_name, added_by_hand, flags)
select @subject_id::text, r.id, r.unit_id, r.position, r.number, r.title, r.group_name, r.added_by_hand, r.flags
from jsonb_populate_recordset(null::courseflow.topics, @topics::jsonb) r
on conflict (subject_id, id) do update set unit_id = excluded.unit_id, position = excluded.position,
  number = excluded.number, title = excluded.title, group_name = excluded.group_name,
  added_by_hand = excluded.added_by_hand, flags = excluded.flags, removed_at = null, merged_into = null;

-- name: MarkTopicsRemoved :exec
update courseflow.topics set removed_at = @removed_at::timestamptz
where subject_id = @subject_id and removed_at is null and id <> all(@kept::text[]);

-- name: DeleteUnits :exec
delete from courseflow.units where subject_id = @subject_id and id <> all(@kept::text[]);

-- name: SaveSubtopics :exec
insert into courseflow.subtopics (subject_id, id, topic_id, position, title, flags)
select @subject_id::text, r.id, r.topic_id, r.position, r.title, r.flags
from jsonb_populate_recordset(null::courseflow.subtopics, @subtopics::jsonb) r
on conflict (subject_id, id) do update set topic_id = excluded.topic_id, position = excluded.position,
  title = excluded.title, flags = excluded.flags;

-- name: DeleteSubtopics :exec
-- Of the topics that are in the syllabus. A removed topic keeps its lines.
delete from courseflow.subtopics
where subject_id = @subject_id and topic_id = any(@topics::text[]) and id <> all(@kept::text[]);

-- name: RemoveSyllabusHead :execrows
update courseflow.syllabuses
set removed_at = @removed_at::timestamptz, updated_at = @removed_at::timestamptz, label = '', file_name = '',
  code = '', raw_text = '', readings = '{}', edited = false
where subject_id = @subject_id and removed_at is null;

-- name: MarkMergedTopics :exec
update courseflow.topics set merged_into = @into_topics::jsonb ->> id
where subject_id = @subject_id and removed_at is not null and @into_topics::jsonb ? id;

-- name: SaveMergeRecord :exec
insert into courseflow.syllabus_merges (subject_id, version, before, into_topics)
values (@subject_id, @version, @before, @into_topics)
on conflict (subject_id) do update
set version = excluded.version, before = excluded.before, into_topics = excluded.into_topics;

-- name: FindMerge :one
select version, before, into_topics from courseflow.syllabus_merges where subject_id = @subject_id;

-- name: ForgetMerge :exec
delete from courseflow.syllabus_merges where subject_id = @subject_id;
