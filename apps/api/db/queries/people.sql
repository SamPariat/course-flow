-- cspell:words execrows hashtextextended narg
-- The queries of somebody signed in. Row level security limits every one of them.

-- name: FindPerson :one
select u.id, u.email, u.display_name, u.role, u.status, u.time_zone, u.day_ends_hour, u.email_confirmed,
  u.created_at, u.last_seen_at,
  array(
    select m.course_id from courseflow.course_members m
    join courseflow.catalog_courses c on c.id = m.course_id
    where m.user_id = u.id
    order by c.position
  )::text[] as course_ids
from courseflow.users u
where u.id = @id;

-- name: FindPeople :many
select u.id, u.email, u.display_name, u.role, u.status, u.time_zone, u.day_ends_hour, u.email_confirmed,
  u.created_at, u.last_seen_at,
  array(
    select m.course_id from courseflow.course_members m
    join courseflow.catalog_courses c on c.id = m.course_id
    where m.user_id = u.id
    order by c.position
  )::text[] as course_ids
from courseflow.users u
where u.id = any(@ids::uuid[]);

-- name: CountPeople :one
select count(*) from courseflow.users u
where @pattern::text = '' or u.display_name ilike @pattern or u.email ilike @pattern;

-- name: ListPeople :many
select u.id, u.email, u.display_name, u.role, u.status, u.time_zone, u.day_ends_hour, u.email_confirmed,
  u.created_at, u.last_seen_at,
  array(
    select m.course_id from courseflow.course_members m
    join courseflow.catalog_courses c on c.id = m.course_id
    where m.user_id = u.id
    order by c.position
  )::text[] as course_ids
from courseflow.users u
where (@pattern::text = '' or u.display_name ilike @pattern or u.email ilike @pattern)
  and (
    sqlc.narg('after_joined')::timestamptz is null
    or (u.created_at, u.id) < (sqlc.narg('after_joined')::timestamptz, sqlc.narg('after_id')::uuid)
  )
order by u.created_at desc, u.id desc
limit @page_size;

-- name: JoinedEmails :many
select email from courseflow.users where email = any(@emails::text[]);

-- name: UpdateProfile :execrows
update courseflow.users set
  display_name = coalesce(sqlc.narg('display_name'), display_name),
  time_zone = coalesce(sqlc.narg('time_zone'), time_zone),
  day_ends_hour = coalesce(sqlc.narg('day_ends_hour'), day_ends_hour)
where id = @id;

-- name: SetStatus :execrows
update courseflow.users set status = @status where id = @id;

-- name: RemovePerson :execrows
delete from courseflow.users where id = @id;

-- name: LockPerson :exec
-- Held until the transaction ends. Signing in takes the same lock, so whoever is signing in at this moment either
-- finishes first, and is then signed out too, or finds what this transaction leaves. "No key" leaves alone those who
-- only add a row that names the person.
select id from courseflow.users where id = @id for no key update;

-- name: HoldOwners :exec
-- The lock that keep_an_owner takes. The first in the order: see the store.
select pg_advisory_xact_lock(hashtextextended('courseflow.owners', 0));

-- name: HoldInvitesOfPerson :exec
-- Every invite that ending or removing the person can touch, the rows that "on delete" reaches included.
select i.id from courseflow.invites i
where i.person_id = @person_id::uuid or i.created_by = @person_id::uuid
  or (i.kind = 'personal' and i.email = (select u.email from courseflow.users u where u.id = @person_id::uuid))
order by i.created_at, i.id
for update;

-- name: RevokePersonalInvitesOfPerson :exec
-- What somebody does to their own account reaches the invites sent to their address only when it is confirmed: anybody
-- can type an address after a class link, and the invite is for whoever holds it.
update courseflow.invites set revoked_at = @now::timestamptz
where kind = 'personal' and revoked_at is null and uses < max_uses and expires_at > @now::timestamptz
  and email = (
    select u.email from courseflow.users u
    where u.id = @person_id and (u.email_confirmed or not @own_doing::boolean)
  );

-- name: EndSessionsOfPerson :exec
delete from courseflow.login_sessions where user_id = @person_id;

-- name: EndOtherSessionsOfPerson :exec
-- All but one. The nil id is nobody's, so then all of them.
delete from courseflow.login_sessions where user_id = @person_id and id <> @kept::uuid;

-- name: EndDeviceLinksOfPerson :exec
delete from courseflow.device_links where user_id = @person_id;

-- name: RevokeSignInLinks :exec
-- Those made for the person, and those the person made: Admin does not list them, so nobody would notice one that was
-- made with a stolen session. HoldInvitesOfPerson has taken them.
update courseflow.invites set revoked_at = @now::timestamptz
where kind = 'sign_in' and revoked_at is null and uses < max_uses and expires_at > @now::timestamptz
  and (person_id = @person_id::uuid or created_by = @person_id::uuid);

-- name: SaveDeviceLink :exec
insert into courseflow.device_links (id, user_id, code_hash, expires_at)
values (@id, @user_id, @code_hash, @expires_at);
