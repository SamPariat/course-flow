-- cspell:words execrows hashtextextended narg
-- The queries of somebody who is not signed in yet, run as courseflow_auth.

-- name: FindSession :one
select s.id, s.user_id, s.created_at, s.last_used_at, s.expires_at, u.role
from courseflow.login_sessions s
join courseflow.users u on u.id = s.user_id
where s.token_hash = @token_hash and s.expires_at > @now and u.status = 'active';

-- name: ListMemberships :many
select course_id from courseflow.course_members where user_id = @user_id;

-- name: ListEditorships :many
select course_id, material, tests, grades from courseflow.course_editors where user_id = @user_id;

-- name: NotePersonSeen :exec
-- Signing in is being here. Run it before the session is saved: the person, then their sessions.
update courseflow.users set last_seen_at = @seen_at::timestamptz where id = @id;

-- name: RemoveSessionsInTheWay :exec
-- Those that have run out, and the one the browser had.
delete from courseflow.login_sessions
where user_id = @user_id and (expires_at <= @now or token_hash = @replaced);

-- name: KeepLatestSessions :execrows
-- Ends all but the @kept used last.
delete from courseflow.login_sessions where id in (
  select s.id from courseflow.login_sessions s where s.user_id = @user_id
  order by s.last_used_at desc, s.created_at desc, s.id desc offset @kept::int
);

-- name: SaveSession :exec
insert into courseflow.login_sessions (id, user_id, token_hash, created_at, last_used_at, expires_at)
values (@id, @user_id, @token_hash, @created_at, @last_used_at, @expires_at);

-- name: NoteSessionPerson :one
-- Takes the person before their session is touched: in that order, as signing somebody out does.
update courseflow.users u set last_seen_at = @used_at::timestamptz
from courseflow.login_sessions s
where s.id = @id and u.id = s.user_id
returning u.id;

-- name: RenewSession :execrows
update courseflow.login_sessions set last_used_at = @used_at, expires_at = @expires_at
where id = @id;

-- name: LockPersonOfSession :one
-- Takes the person before one of their sessions ends: whatever is being made for that browser finishes first, and
-- what comes after finds no session.
select u.id from courseflow.users u
join courseflow.login_sessions s on s.user_id = u.id
where s.token_hash = @token_hash
for no key update of u;

-- name: EndSession :exec
delete from courseflow.login_sessions where token_hash = @token_hash;

-- name: FindInviteByHash :one
select i.id, i.kind, i.email, i.display_name, i.label, i.person_id, i.uses, i.max_uses, i.created_at, i.expires_at,
  i.revoked_at,
  array(
    select ic.course_id from courseflow.invite_courses ic where ic.invite_id = i.id order by ic.course_id
  )::text[] as course_ids
from courseflow.invites i
where i.token_hash = @token_hash;

-- name: UseInvite :execrows
-- One statement: many who take the last use at once wait for each other, and each then sees what is left.
update courseflow.invites set uses = uses + 1
where id = @id and uses < max_uses and revoked_at is null and expires_at > @now;

-- name: LockPersonOfDeviceLink :one
-- Takes the person before their code is spent: in that order, as signing somebody out does.
select u.id from courseflow.users u
join courseflow.device_links d on d.user_id = u.id
where d.code_hash = @code_hash and d.expires_at > @now
for no key update of u;

-- name: UseDeviceLink :one
delete from courseflow.device_links where code_hash = @code_hash and expires_at > @now
returning user_id;

-- name: FindAccount :one
select u.id, u.email, u.display_name, u.role, u.status, u.time_zone, u.day_ends_hour, u.email_confirmed,
  u.created_at, u.last_seen_at,
  array(
    select m.course_id from courseflow.course_members m where m.user_id = u.id order by m.course_id
  )::text[] as course_ids
from courseflow.users u
where u.id = @id;

-- Each of these three takes the person until the transaction ends, and FindAccount then reads them as they are.

-- name: LockAccount :one
select id from courseflow.users where id = @id for no key update;

-- name: LockAccountByEmail :one
select id from courseflow.users where email = @email for no key update;

-- name: LockFirstOwner :one
select id from courseflow.users where role = 'owner' order by created_at, id limit 1 for no key update;

-- name: CreatePerson :exec
insert into courseflow.users
  (id, email, display_name, role, status, time_zone, day_ends_hour, email_confirmed, created_at)
values
  (@id, @email, @display_name, @role, @status, @time_zone, @day_ends_hour, @email_confirmed, @created_at);

-- name: FindPassword :one
select hash from courseflow.passwords where user_id = @user_id;

-- name: SavePassword :exec
insert into courseflow.passwords (user_id, hash, updated_at)
values (@user_id, @hash, @updated_at)
on conflict (user_id) do update set hash = excluded.hash, updated_at = excluded.updated_at;

-- name: ConfirmEmail :execrows
update courseflow.users set email_confirmed = true, display_name = @display_name where id = @id;

-- name: GiveCourses :exec
insert into courseflow.course_members (user_id, course_id)
select @user_id::uuid, unnest(@course_ids::text[])
on conflict do nothing;

-- name: FindFlag :one
select name, enabled, updated_at from courseflow.feature_flags where name = @name;

-- name: LockCaller :exec
select pg_advisory_xact_lock(hashtextextended('courseflow.caller:' || encode(@caller_hash::bytea, 'hex'), 0));

-- name: RemoveWrongCode :exec
delete from courseflow.wrong_codes where id = (
  select w.id from courseflow.wrong_codes w where w.caller_hash = @caller_hash
  order by w.id desc limit 1
);

-- name: CountWrongCodes :one
select count(*) as tries, coalesce(min(at), @since)::timestamptz as oldest,
  coalesce(max(at), @since)::timestamptz as newest
from courseflow.wrong_codes where caller_hash = @caller_hash and at > @since;

-- name: RemoveOldWrongCodes :exec
delete from courseflow.wrong_codes where at <= @since;

-- name: AddWrongCode :exec
insert into courseflow.wrong_codes (caller_hash, at) values (@caller_hash, @at);
