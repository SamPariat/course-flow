-- cspell:words execrows hashtextextended
-- The material of courses, and each person's progress with it.

-- name: ListMaterial :many
select id, course_id, kind, title, url, published, version, updated_at, deleted_at from courseflow.material
where course_id = @course_id and deleted_at is null
order by position, id;

-- name: ListDeletedMaterial :many
select id, course_id, kind, title, url, published, version, updated_at, deleted_at from courseflow.material
where course_id = @course_id and deleted_at >= @deleted_after::timestamptz
order by deleted_at desc, id;

-- name: FindMaterial :one
select id, course_id, kind, title, url, markdown, published, version, updated_at, deleted_at
from courseflow.material where id = @id;

-- name: HoldMaterial :exec
select pg_advisory_xact_lock(hashtextextended('courseflow.material:' || @course_id::text, 0));

-- name: ListMaterialIDs :many
select id from courseflow.material where course_id = @course_id and deleted_at is null order by position, id;

-- name: AddMaterial :exec
insert into courseflow.material (id, course_id, kind, title, url, markdown, published, version, updated_at,
  deleted_at, position)
values (@id, @course_id, @kind, @title, @url, @markdown, @published, @version, @updated_at, @deleted_at,
  case when @deleted_at::timestamptz is null then (
    select coalesce(max(m.position), 0) + 1 from courseflow.material m where m.course_id = @course_id
  ) end);

-- name: SaveMaterial :execrows
update courseflow.material as changed
set kind = @kind, title = @title, url = @url, markdown = @markdown, published = @published, version = @version,
  updated_at = @updated_at, deleted_at = @deleted_at,
  position = case when @deleted_at::timestamptz is null then coalesce(changed.position, (
    select coalesce(max(m.position), 0) + 1 from courseflow.material m where m.course_id = changed.course_id
  )) end
where changed.id = @id;

-- name: OrderMaterial :execrows
update courseflow.material set position = array_position(@ids::uuid[], id)
where course_id = @course_id and deleted_at is null and id = any(@ids::uuid[]);

-- name: PurgeMaterial :exec
delete from courseflow.material where course_id = @course_id and deleted_at < @deleted_before::timestamptz;

-- name: ListLibrary :many
select m.id, m.course_id, m.kind, m.title, m.url, m.published, m.version, m.updated_at,
  c.name as course_name, c.colour, c.visibility, c.subject_id,
  coalesce(p.status, 'not_started')::text as status
from courseflow.material m
join courseflow.catalog_courses c on c.id = m.course_id
left join courseflow.material_progress p on p.material_id = m.id and p.user_id = courseflow.uid()
where m.published and m.deleted_at is null
order by c.position, m.position, m.id;

-- name: FindInLibrary :one
select m.id, m.course_id, m.kind, m.title, m.url, m.markdown, m.published, m.version, m.updated_at,
  c.name as course_name, c.colour, c.visibility, c.subject_id,
  coalesce(p.status, 'not_started')::text as status
from courseflow.material m
join courseflow.catalog_courses c on c.id = m.course_id
left join courseflow.material_progress p on p.material_id = m.id and p.user_id = courseflow.uid()
where m.id = @id and m.published and m.deleted_at is null;

-- name: SetMaterialStatus :execrows
insert into courseflow.material_progress (user_id, material_id, status, updated_at)
select courseflow.uid(), m.id, @status::text, @updated_at::timestamptz
from courseflow.material m
join courseflow.catalog_courses c on c.id = m.course_id
where m.id = @id and m.published and m.deleted_at is null
on conflict (user_id, material_id) do update set status = excluded.status, updated_at = excluded.updated_at;
