-- cspell:words execrows
-- name: ListCourses :many
select id, name, colour, visibility, subject_id from courseflow.catalog_courses order by position;

-- name: ListFlags :many
select name, enabled, updated_at from courseflow.feature_flags order by name;

-- name: ListFlagOverrides :many
select flag_name, user_id, enabled from courseflow.flag_overrides;

-- name: SetFlag :exec
insert into courseflow.feature_flags (name, enabled, updated_at)
values (@name, @enabled, @updated_at)
on conflict (name) do update set enabled = excluded.enabled, updated_at = excluded.updated_at;

-- name: AddFlag :exec
insert into courseflow.feature_flags (name, enabled, updated_at)
values (@name, @enabled, @updated_at)
on conflict (name) do nothing;

-- name: TouchFlag :exec
update courseflow.feature_flags set updated_at = @updated_at where name = @name;

-- name: LockFlag :exec
-- Whoever changes a flag or its exceptions takes the flag's row first.
select name from courseflow.feature_flags where name = @name for no key update;

-- name: SetFlagOverride :exec
insert into courseflow.flag_overrides (flag_name, user_id, enabled)
values (@flag_name, @user_id, @enabled)
on conflict (flag_name, user_id) do update set enabled = excluded.enabled;

-- name: RemoveFlagOverride :execrows
delete from courseflow.flag_overrides where flag_name = @flag_name and user_id = @user_id;

-- name: AddAudit :exec
insert into courseflow.audit_log (actor_id, action, target, details)
values (@actor_id, @action, @target, @details);

-- name: FindSessionOfPerson :one
-- Ask after the person is taken: signing somebody out takes them too, so the answer then holds.
select id from courseflow.login_sessions where id = @session_id and user_id = @person_id;
