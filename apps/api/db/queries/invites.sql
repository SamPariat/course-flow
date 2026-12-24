-- cspell:words hashtextextended narg
-- name: LockInvitee :exec
-- Held until the transaction ends, so two invites made at once for one person cannot both stay open.
select pg_advisory_xact_lock(hashtextextended('courseflow.invitee:' || @invitee::text, 0));

-- name: HoldOpenPersonalInvites :exec
-- In the order in which all who touch several invites take them.
select id from courseflow.invites
where kind = 'personal' and email = any(@emails::text[]) and revoked_at is null and uses < max_uses
order by created_at, id
for no key update;

-- name: RevokeOpenPersonalInvites :exec
update courseflow.invites set revoked_at = @now
where kind = 'personal' and email = @email::text and revoked_at is null and uses < max_uses and expires_at > @now;

-- name: RevokeOpenSignInLinks :exec
update courseflow.invites set revoked_at = @now
where kind = 'sign_in' and person_id = @person_id::uuid and revoked_at is null and uses < max_uses
  and expires_at > @now;

-- name: SaveInvite :exec
insert into courseflow.invites
  (id, kind, token_hash, email, display_name, label, person_id, max_uses, created_at, expires_at, revoked_at,
   created_by)
values
  (@id, @kind, @token_hash, sqlc.narg('email'), sqlc.narg('display_name'), sqlc.narg('label'),
   sqlc.narg('person_id'), @max_uses, @created_at, @expires_at, sqlc.narg('revoked_at'), courseflow.uid());

-- name: SaveInviteCourses :exec
insert into courseflow.invite_courses (invite_id, course_id)
select @invite_id::uuid, unnest(@course_ids::text[])
on conflict do nothing;

-- name: ListInvites :many
-- Every open one, then the newest of the others. An open link that was cut off could not be revoked.
select i.id, i.kind, i.email, i.display_name, i.label, i.person_id, i.uses, i.max_uses, i.created_at, i.expires_at,
  i.revoked_at,
  array(
    select ic.course_id from courseflow.invite_courses ic
    join courseflow.catalog_courses c on c.id = ic.course_id
    where ic.invite_id = i.id
    order by c.position
  )::text[] as course_ids
from courseflow.invites i
where i.kind <> 'sign_in' and (
  (i.revoked_at is null and i.uses < i.max_uses and i.expires_at > @now::timestamptz)
  or i.id in (
    select closed.id from courseflow.invites closed
    where closed.kind <> 'sign_in'
      and not (closed.revoked_at is null and closed.uses < closed.max_uses and closed.expires_at > @now::timestamptz)
    order by closed.created_at desc, closed.id desc
    limit @most_closed
  )
)
order by (i.revoked_at is null and i.uses < i.max_uses and i.expires_at > @now::timestamptz) desc,
  i.created_at desc, i.id desc;

-- name: RevokeInvite :one
update courseflow.invites set revoked_at = coalesce(revoked_at, @now::timestamptz)
where id = @id
returning id, kind, email, display_name, label, person_id, uses, max_uses, created_at, expires_at, revoked_at,
  array(
    select ic.course_id from courseflow.invite_courses ic where ic.invite_id = invites.id order by ic.course_id
  )::text[] as course_ids;
