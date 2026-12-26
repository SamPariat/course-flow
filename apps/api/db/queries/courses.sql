-- cspell:words execrows hashtextextended narg
-- Courses, subjects and who has a course. Row level security limits every one of them.

-- name: FindCourse :one
select id, name, colour, visibility, subject_id from courseflow.catalog_courses where id = @id;

-- name: ListSubjects :many
-- Each with all its courses, also those the person may not see.
with every as materialized (select * from courseflow.subject_courses())
select s.id, s.name, s.short, s.slot,
  coalesce((select jsonb_agg(to_jsonb(c) order by c.position) from every c where c.subject_id = s.id), '[]')::jsonb
    as courses
from courseflow.subjects s
where @id::text = '' or s.id = @id
order by s.made;

-- name: HoldCatalogue :exec
select pg_advisory_xact_lock(hashtextextended('courseflow.catalogue', 0));

-- name: ListCourseIDs :many
select id from courseflow.catalog_courses order by id;

-- name: ListSubjectIDs :many
select id from courseflow.subjects order by id;

-- name: AddSubject :exec
insert into courseflow.subjects (id, name, short, slot) values (@id, @name, @short, @slot);

-- name: SaveSubject :execrows
update courseflow.subjects set name = @name, short = @short, slot = @slot where id = @id;

-- name: AddCourse :exec
insert into courseflow.catalog_courses (id, position, name, colour, visibility, subject_id)
select @id, coalesce(max(position), 0) + 1, @name, @colour, @visibility, @subject_id from courseflow.catalog_courses;

-- name: SaveCourse :execrows
update courseflow.catalog_courses set name = @name, colour = @colour, visibility = @visibility, subject_id = @subject_id
where id = @id;

-- name: CountCourseStudents :one
select count(*) from courseflow.course_members m
join courseflow.users u on u.id = m.user_id
where m.course_id = @course_id and (@pattern::text = '' or u.display_name ilike @pattern or u.email ilike @pattern);

-- name: ListCourseStudents :many
select u.id, u.email, u.display_name, u.role, u.status, u.time_zone, u.day_ends_hour, u.email_confirmed,
  u.created_at, u.last_seen_at,
  array(
    select held.course_id from courseflow.course_members held
    join courseflow.catalog_courses c on c.id = held.course_id
    where held.user_id = u.id
    order by c.position
  )::text[] as course_ids
from courseflow.course_members m
join courseflow.users u on u.id = m.user_id
where m.course_id = @course_id
  and (@pattern::text = '' or u.display_name ilike @pattern or u.email ilike @pattern)
  and (
    sqlc.narg('after_joined')::timestamptz is null
    or (u.created_at, u.id) < (sqlc.narg('after_joined')::timestamptz, sqlc.narg('after_id')::uuid)
  )
order by u.created_at desc, u.id desc
limit @page_size;

-- name: ListCourseEditors :many
select u.id, u.email, u.display_name, u.role, u.status, u.time_zone, u.day_ends_hour, u.email_confirmed,
  u.created_at, u.last_seen_at,
  array(
    select held.course_id from courseflow.course_members held
    join courseflow.catalog_courses c on c.id = held.course_id
    where held.user_id = u.id
    order by c.position
  )::text[] as course_ids,
  e.material, e.tests, e.grades
from courseflow.course_editors e
join courseflow.users u on u.id = e.user_id
where e.course_id = @course_id
order by u.display_name, u.id;

-- name: LockPeople :many
select id from courseflow.users where id = any(@ids::uuid[]) order by id for no key update;

-- name: GiveCourse :many
insert into courseflow.course_members (user_id, course_id)
select unnest(@user_ids::uuid[]), @course_id::text
on conflict do nothing
returning user_id;

-- name: TakeCourse :execrows
delete from courseflow.course_members where course_id = @course_id and user_id = @user_id;

-- name: SetCourseEditor :exec
insert into courseflow.course_editors (user_id, course_id, material, tests, grades)
values (@user_id, @course_id, @material, @tests, @grades)
on conflict (user_id, course_id) do update
set material = excluded.material, tests = excluded.tests, grades = excluded.grades;

-- name: RemoveCourseEditor :exec
delete from courseflow.course_editors where course_id = @course_id and user_id = @user_id;
