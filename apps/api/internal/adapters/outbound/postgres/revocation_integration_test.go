//go:build integration

// cspell:words tparallel paralleltest datname contextcheck

package postgres_test

import (
	"context"
	"fmt"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/feature"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// liveSessions counts the sessions a test made itself, not the browser everybody has from the start.
const liveSessions = `select count(*) from courseflow.login_sessions
	where token_hash <> sha256(convert_to('browser ' || user_id::text, 'UTF8'))`

// personalInvite saves an invite for an address that is open by the database's clock.
//
//nolint:gocritic // Tests pass people by value, as the port does.
func (db *world) personalInvite(t *testing.T, owner identity.Person, mail string) uuid.UUID {
	t.Helper()

	invite := db.invite(identity.InvitePersonal)
	invite.Email, invite.Label = address(t, mail), ""
	invite.CreatedAt, invite.ExpiresAt = time.Now(), time.Now().Add(time.Hour)

	require.NoError(t, db.as(t, owner, func(ctx context.Context, store ports.AppStore) error {
		return store.SaveInvite(ctx, invite, hashOf("invite "+mail+invite.ID.String()))
	}))

	return invite.ID
}

func (db *world) revoked(t *testing.T, invite uuid.UUID) bool {
	t.Helper()

	return db.count(t, "select count(*) from courseflow.invites where id = $1 and revoked_at is not null",
		invite.String()) == 1
}

func TestEndingAndRemovingRevokeInvitesForTheAddress(t *testing.T) {
	t.Parallel()

	db := newWorld(t)
	owner := db.owner(t, "owner@example.com")

	for name, test := range map[string]struct {
		mail   string
		byThem bool
		leave  func(ctx context.Context, store ports.AppStore, id uuid.UUID) error
	}{
		"they sign out everywhere": {mail: "a@example.com", byThem: true, leave: endSessions},
		"the owner signs them out": {mail: "b@example.com", byThem: false, leave: endSessions},
		"they delete themselves":   {mail: "c@example.com", byThem: true, leave: removePerson},
		"the owner removes them":   {mail: "d@example.com", byThem: false, leave: removePerson},
	} {
		person, other := db.student(t, test.mail), "other-"+test.mail
		theirs, somebodyElses := db.personalInvite(t, owner, test.mail), db.personalInvite(t, owner, other)

		by := owner
		if test.byThem {
			by = person
		}

		require.NoError(t, db.as(t, by, func(ctx context.Context, store ports.AppStore) error {
			return test.leave(ctx, store, person.ID)
		}), name)

		assert.True(t, db.revoked(t, theirs), name)
		assert.False(t, db.revoked(t, somebodyElses), name)
	}
}

// signInLink saves a link that one owner makes for somebody.
//
//nolint:gocritic // Tests pass people by value, as the port does.
func (db *world) signInLink(t *testing.T, by, about identity.Person) uuid.UUID {
	t.Helper()

	// Open by the database's clock: only an open link is revoked.
	link := db.invite(identity.InviteSignIn)
	link.PersonID = &about.ID
	link.CreatedAt, link.ExpiresAt = time.Now(), time.Now().Add(time.Hour)

	require.NoError(t, db.as(t, by, func(ctx context.Context, store ports.AppStore) error {
		return store.SaveInvite(ctx, link, hashOf(link.ID.String()))
	}))

	return link.ID
}

func TestLeavingRevokesTheSignInLinksAnOwnerMade(t *testing.T) {
	t.Parallel()

	db := newWorld(t)
	stays := db.owner(t, "stays@example.com")

	for name, leave := range map[string]func(context.Context, ports.AppStore, uuid.UUID) error{
		"signed-out": endSessions, "suspended": suspend, "removed": removePerson,
	} {
		leaves := db.owner(t, name+"@example.com")
		made := db.signInLink(t, leaves, db.student(t, "a-"+name+"@example.com"))
		others := db.signInLink(t, stays, db.student(t, "b-"+name+"@example.com"))
		invite := db.personalInvite(t, leaves, "c-"+name+"@example.com")

		require.NoError(t, db.as(t, stays, func(ctx context.Context, store ports.AppStore) error {
			return leave(ctx, store, leaves.ID)
		}), name)

		assert.True(t, db.revoked(t, made), name)
		assert.False(t, db.revoked(t, others), name)
		// The owner sees invites in Admin and can revoke them there. A whole class may be waiting on them.
		assert.False(t, db.revoked(t, invite), name)
	}
}

func TestOwnersWithLinksForEachOtherSignOutAtOnce(t *testing.T) {
	t.Parallel()

	db := newWorld(t)

	for round := range 30 {
		first := db.owner(t, fmt.Sprintf("first-%d@example.com", round))
		second := db.owner(t, fmt.Sprintf("second-%d@example.com", round))
		links := []uuid.UUID{db.signInLink(t, first, second), db.signInLink(t, second, first)}

		left := make([]<-chan error, 0, 2)
		for _, person := range []identity.Person{first, second} {
			left = append(left, inBackground(func() error {
				return db.as(t, person, func(ctx context.Context, store ports.AppStore) error {
					return store.EndSessions(ctx, person.ID)
				})
			}))
		}

		for _, done := range left {
			require.NoError(t, <-done, "round %d", round)
		}

		for _, link := range links {
			assert.True(t, db.revoked(t, link))
		}
	}
}

func endSessions(ctx context.Context, store ports.AppStore, id uuid.UUID) error {
	return store.EndSessions(ctx, id)
}

func removePerson(ctx context.Context, store ports.AppStore, id uuid.UUID) error {
	return store.RemovePerson(ctx, id)
}

func suspend(ctx context.Context, store ports.AppStore, id uuid.UUID) error {
	if err := store.SetStatus(ctx, id, identity.StatusSuspended); err != nil {
		return err
	}

	return store.EndSessions(ctx, id)
}

//nolint:tparallel // The subtests share one connection.
func TestAStudentMayOnlyRevokeOpenInvitesForTheirOwnAddress(t *testing.T) {
	t.Parallel()

	db := newWorld(t)
	owner := db.owner(t, "owner@example.com")
	student := db.student(t, "student@example.com")
	own := db.personalInvite(t, owner, "student@example.com")
	other := db.personalInvite(t, owner, "other@example.com")

	const revoke = "update courseflow.invites set revoked_at = now() where id = $1"

	changed := func(tx pgx.Tx, sql string, id uuid.UUID) int64 {
		tag, err := tx.Exec(t.Context(), sql, id.String())
		require.NoError(t, err)

		return tag.RowsAffected()
	}

	t.Run("their own, and nobody else's", func(t *testing.T) {
		asStudent(t, db, student.ID, func(tx pgx.Tx) {
			assert.Zero(t, changed(tx, revoke, other))
			assert.Equal(t, int64(1), changed(tx, revoke, own))
			assert.Zero(t, changed(tx, "update courseflow.invites set revoked_at = null where id = $1", own),
				"a revoked one stays revoked")
		})
	})

	//nolint:paralleltest // The subtests share one connection.
	for name, sql := range map[string]string{
		"nothing but revoked_at": "update courseflow.invites set uses = 0 where email = 'student@example.com'",
		"not by taking it back":  "update courseflow.invites set revoked_at = null where email = 'student@example.com'",
		"no new invite": `insert into courseflow.invites (id, kind, token_hash, email, max_uses, expires_at)
			values (gen_random_uuid(), 'personal', sha256('x'), 'student@example.com', 1, now())`,
	} {
		t.Run(name, func(t *testing.T) {
			asStudent(t, db, student.ID, func(tx pgx.Tx) {
				assert.False(t, attempt(t.Context(), t, tx, sql))
			})
		})
	}
}

// waits reports once another transaction stands in line for a lock.
func (db *world) waits(t *testing.T) {
	t.Helper()

	require.Eventually(t, func() bool {
		return db.count(t, `select count(*) from pg_stat_activity
			where datname = current_database() and wait_event_type = 'Lock'`) > 0
	}, 10*time.Second, 10*time.Millisecond, "nobody waits")
}

func (db *world) session(person uuid.UUID) identity.Session {
	return identity.Session{
		ID: uuid.New(), PersonID: person, CreatedAt: db.now, LastUsedAt: db.now, ExpiresAt: db.now.Add(time.Hour),
	}
}

type (
	finding func(ctx context.Context, store ports.AuthStore, person *identity.Person) error
	leaving func(ctx context.Context, store ports.AppStore, id uuid.UUID) error
)

const firstOwner = "as the first owner"

func findings() map[string]finding {
	return map[string]finding{
		"by id": func(ctx context.Context, store ports.AuthStore, person *identity.Person) error {
			_, err := store.FindAccount(ctx, person.ID)

			return err
		},
		"by address": func(ctx context.Context, store ports.AuthStore, person *identity.Person) error {
			_, err := store.FindAccountByEmail(ctx, person.Email)

			return err
		},
		firstOwner: func(ctx context.Context, store ports.AuthStore, _ *identity.Person) error {
			_, err := store.FindFirstOwner(ctx)

			return err
		},
	}
}

func TestSigningInHoldsThePersonUntilItIsDone(t *testing.T) {
	t.Parallel()

	leavings := map[string]leaving{"signed out": endSessions, "suspended": suspend, "removed": removePerson}

	for findName, found := range findings() {
		for leaveName, leave := range leavings {
			t.Run(findName+", "+leaveName, func(t *testing.T) {
				t.Parallel()
				signInWhileLeaving(t, findName, found, leave)
			})
		}
	}
}

// signInWhileLeaving finds a person, has an owner put them out while that transaction is open, and then saves the
// session.
//
//nolint:contextcheck // The helpers use the test's context.
func signInWhileLeaving(t *testing.T, findName string, found finding, leave leaving) {
	t.Helper()

	db := newWorld(t)
	owner := db.owner(t, "owner@example.com")
	person := db.student(t, "person@example.com")

	if findName == firstOwner {
		// Another owner does it to the first.
		person, owner = owner, db.owner(t, "second@example.com")
		db.exec(t, "update courseflow.users set created_at = created_at + interval '1 day' where id = $1",
			owner.ID.String())
	}

	var left <-chan error

	require.NoError(t, db.run(t, func(ctx context.Context, store ports.AuthStore) error {
		if err := found(ctx, store, &person); err != nil {
			return err
		}

		left = inBackground(func() error {
			return db.as(t, owner, func(ctx context.Context, store ports.AppStore) error {
				return leave(ctx, store, person.ID)
			})
		})

		db.waits(t)

		return store.SaveSession(ctx, db.session(person.ID), hashOf("cookie"))
	}))
	require.NoError(t, <-left)
	assert.Zero(t, db.count(t, liveSessions))
}

// Renewing and redeeming touch another row too. Each takes the person first, as signing somebody out does, so the two
// cannot each wait for what the other holds.
func TestThePersonIsTakenBeforeTheirSessionOrCode(t *testing.T) {
	t.Parallel()

	t.Run("renewing a session", func(t *testing.T) {
		t.Parallel()
		takenFirst(t, "delete from courseflow.login_sessions where user_id = $1",
			func(ctx context.Context, store ports.AuthStore, session identity.Session) error {
				return store.RenewSession(ctx, session.ID, session.LastUsedAt, session.ExpiresAt)
			})
	})

	t.Run("redeeming a device code", func(t *testing.T) {
		t.Parallel()
		takenFirst(t, "delete from courseflow.device_links where user_id = $1",
			func(ctx context.Context, store ports.AuthStore, session identity.Session) error {
				_, err := store.UseDeviceLink(ctx, hashOf("code"), session.CreatedAt)

				return err
			})
	})
}

// takenFirst starts the work while somebody else holds the person, who then deletes the row the work is about.
func takenFirst(
	t *testing.T, gone string,
	work func(ctx context.Context, store ports.AuthStore, session identity.Session) error,
) {
	t.Helper()

	db := newWorld(t)
	person := db.student(t, "person@example.com")
	session := db.session(person.ID)

	require.NoError(t, db.run(t, func(ctx context.Context, store ports.AuthStore) error {
		return store.SaveSession(ctx, session, hashOf("cookie"))
	}))
	require.NoError(t, db.as(t, person, func(ctx context.Context, store ports.AppStore) error {
		link := identity.DeviceLink{ID: uuid.New(), PersonID: person.ID, ExpiresAt: db.now.Add(time.Minute)}

		return store.SaveDeviceLink(ctx, link, hashOf("code"))
	}))

	signingOut := db.hold(t, person.ID)
	done := inBackground(func() error {
		return db.run(t, func(ctx context.Context, store ports.AuthStore) error {
			return work(ctx, store, session)
		})
	})

	// The admin connection is inside the holding transaction, so another one does the looking.
	other := *db
	other.admin = db.another(t)
	other.waits(t)

	_, err := signingOut.Exec(t.Context(), gone, person.ID.String())
	require.NoError(t, err, "it holds nothing that signing out needs")
	require.NoError(t, signingOut.Commit(t.Context()))
	require.ErrorIs(t, <-done, ports.ErrNotFound)
}

// hold takes a person as signing somebody out does, until the transaction is committed.
func (db *world) hold(t *testing.T, person uuid.UUID) pgx.Tx {
	t.Helper()

	tx, err := db.admin.Begin(t.Context())
	require.NoError(t, err)

	_, err = tx.Exec(t.Context(), "select 1 from courseflow.users where id = $1 for no key update", person.String())
	require.NoError(t, err)

	return tx
}

func (db *world) another(t *testing.T) *pgx.Conn {
	t.Helper()

	connection, err := pgx.ConnectConfig(t.Context(), db.admin.Config().Copy())
	require.NoError(t, err)
	t.Cleanup(func() { assert.NoError(t, connection.Close(context.WithoutCancel(t.Context()))) })

	return connection
}

// A request that passed the session check, and then waited while its browser was signed out, makes no way back in.
func TestNothingIsMadeForABrowserThatWasSignedOutMeanwhile(t *testing.T) {
	t.Parallel()

	for name, way := range waysBackIn() {
		t.Run(name, func(t *testing.T) {
			t.Parallel()

			db := newWorld(t)
			owner := db.owner(t, "owner@example.com")
			person := db.student(t, "person@example.com")
			by, work := way(db, owner, person)

			signingOut := db.hold(t, by.ID)
			done := inBackground(func() error { return db.as(t, by, work) })

			// The admin connection is inside the holding transaction, so another one does the looking.
			other := *db
			other.admin = db.another(t)
			other.waits(t)

			_, err := signingOut.Exec(t.Context(), "delete from courseflow.login_sessions where user_id = $1",
				by.ID.String())
			require.NoError(t, err)
			require.NoError(t, signingOut.Commit(t.Context()))
			require.ErrorIs(t, <-done, ports.ErrNotFound)
			assert.Zero(t, db.count(t, "select count(*) from courseflow.device_links"))
			assert.Zero(t, db.count(t, "select count(*) from courseflow.invites"))
		})
	}
}

// wayBackIn says who makes something that lets somebody in, and how.
type wayBackIn func(db *world, owner, person identity.Person) (
	identity.Person, func(ctx context.Context, store ports.AppStore) error,
)

func waysBackIn() map[string]wayBackIn {
	type describe func(invite *identity.Invite, owner, person identity.Person)

	invite := func(kind identity.InviteKind, about describe) wayBackIn {
		return func(db *world, owner, person identity.Person) (
			identity.Person, func(ctx context.Context, store ports.AppStore) error,
		) {
			made := db.invite(kind)
			about(&made, owner, person)

			return owner, func(ctx context.Context, store ports.AppStore) error {
				return store.SaveInvite(ctx, made, hashOf("link"))
			}
		}
	}

	return map[string]wayBackIn{
		"a device code": func(db *world, _, person identity.Person) (
			identity.Person, func(ctx context.Context, store ports.AppStore) error,
		) {
			return person, func(ctx context.Context, store ports.AppStore) error {
				link := identity.DeviceLink{ID: uuid.New(), PersonID: person.ID, ExpiresAt: db.now}

				return store.SaveDeviceLink(ctx, link, hashOf("code"))
			}
		},
		"a sign-in link for somebody else": invite(identity.InviteSignIn,
			func(made *identity.Invite, _, person identity.Person) { made.PersonID = &person.ID }),
		"a sign-in link for oneself": invite(identity.InviteSignIn,
			func(made *identity.Invite, owner, _ identity.Person) { made.PersonID = &owner.ID }),
		"a personal invite": invite(identity.InvitePersonal,
			func(made *identity.Invite, owner, _ identity.Person) { made.Email, made.Label = owner.Email, "" }),
		"a class link": invite(identity.InviteClass, func(*identity.Invite, identity.Person, identity.Person) {}),
	}
}

// Two owners who make a sign-in link for each other at once take their two rows in the same order.
func TestOwnersMakingLinksForEachOtherTakeTurns(t *testing.T) {
	t.Parallel()

	db := newWorld(t)
	first := db.owner(t, "first@example.com")
	second := db.owner(t, "second@example.com")

	for round := range 30 {
		made := make([]<-chan error, 0, 2)

		for by, about := range map[*identity.Person]*identity.Person{&first: &second, &second: &first} {
			link := db.invite(identity.InviteSignIn)
			link.PersonID = &about.ID

			made = append(made, inBackground(func() error {
				return db.as(t, *by, func(ctx context.Context, store ports.AppStore) error {
					return store.SaveInvite(ctx, link, hashOf(link.ID.String()))
				})
			}))
		}

		for _, done := range made {
			require.NoError(t, <-done, "round %d", round)
		}
	}
}

// Setting and removing an exception both take the flag's row first, so one waits for the other.
func TestRemovingAnExceptionTakesTheFlagFirst(t *testing.T) {
	t.Parallel()

	db := newWorld(t)
	owner := db.owner(t, "owner@example.com")
	person := db.student(t, "person@example.com")

	require.NoError(t, db.as(t, owner, func(ctx context.Context, store ports.AppStore) error {
		require.NoError(t, store.SetFlag(ctx, feature.MockTests, true, db.now))

		return store.SetFlagException(ctx, feature.MockTests, person.ID, false, db.now)
	}))

	// What setting an exception does, in its two steps, with the removal arriving between them.
	setting, err := db.admin.Begin(t.Context())
	require.NoError(t, err)
	_, err = setting.Exec(t.Context(), "update courseflow.feature_flags set updated_at = now()")
	require.NoError(t, err)

	done := inBackground(func() error {
		return db.as(t, owner, func(ctx context.Context, store ports.AppStore) error {
			return store.RemoveFlagException(ctx, feature.MockTests, person.ID, db.now)
		})
	})
	other := *db
	other.admin = db.another(t)
	other.waits(t)

	_, err = setting.Exec(t.Context(), "update courseflow.flag_overrides set enabled = true")
	require.NoError(t, err)
	require.NoError(t, setting.Commit(t.Context()))
	require.NoError(t, <-done)
	assert.Zero(t, db.count(t, "select count(*) from courseflow.flag_overrides"))
}

func TestRemovingNoExceptionLeavesTheFlagAlone(t *testing.T) {
	t.Parallel()

	db := newWorld(t)
	owner := db.owner(t, "owner@example.com")

	require.NoError(t, db.as(t, owner, func(ctx context.Context, store ports.AppStore) error {
		require.NoError(t, store.SetFlag(ctx, feature.MockTests, true, db.now))

		return store.RemoveFlagException(ctx, feature.MockTests, owner.ID, db.now.Add(time.Hour))
	}))
	assert.Equal(t, 1, db.count(t, "select count(*) from courseflow.feature_flags where updated_at < now()"))
}

// Ending one session takes the person too, so that nothing is being made for that browser while it goes.
func TestEndingOneSessionWaitsForThePerson(t *testing.T) {
	t.Parallel()

	db := newWorld(t)
	person := db.student(t, "person@example.com")
	holding := db.hold(t, person.ID)
	done := inBackground(func() error {
		return db.run(t, func(ctx context.Context, store ports.AuthStore) error {
			return store.EndSession(ctx, hashOf("browser "+person.ID.String()))
		})
	})
	other := *db
	other.admin = db.another(t)
	other.waits(t)

	require.NoError(t, holding.Commit(t.Context()))
	require.NoError(t, <-done)
	assert.Zero(t, db.count(t, "select count(*) from courseflow.login_sessions"))
	require.NoError(t, db.run(t, func(ctx context.Context, store ports.AuthStore) error {
		return store.EndSession(ctx, hashOf("no such session"))
	}))
}

func TestLookingForASession(t *testing.T) {
	t.Parallel()

	db := newWorld(t)
	person := db.student(t, "person@example.com")
	other := db.student(t, "other@example.com")

	require.NoError(t, db.run(t, func(ctx context.Context, store ports.AuthStore) error {
		require.NoError(t, store.RequireSession(ctx, person.ID, browserOf(person.ID)))
		require.ErrorIs(t, store.RequireSession(ctx, person.ID, browserOf(other.ID)), ports.ErrNotFound)

		return nil
	}))
	require.NoError(t, db.as(t, person, func(ctx context.Context, store ports.AppStore) error {
		return store.EndSessions(ctx, person.ID)
	}))
	require.ErrorIs(t, db.run(t, func(ctx context.Context, store ports.AuthStore) error {
		return store.RequireSession(ctx, person.ID, browserOf(person.ID))
	}), ports.ErrNotFound)
}

func inBackground(work func() error) <-chan error {
	done := make(chan error, 1)

	go func() { done <- work() }()

	return done
}

func TestRenewingASessionThatEnded(t *testing.T) {
	t.Parallel()

	db := newWorld(t)
	person := db.student(t, "person@example.com")
	// Signing in noted the person, so forget that to see whether renewing writes it.
	_, err := db.admin.Exec(t.Context(), "update courseflow.users set last_seen_at = null")
	require.NoError(t, err)

	require.ErrorIs(t, db.run(t, func(ctx context.Context, store ports.AuthStore) error {
		return store.RenewSession(ctx, db.session(person.ID).ID, db.now, db.now.Add(time.Hour))
	}), ports.ErrNotFound)
	assert.Zero(t, db.count(t, "select count(*) from courseflow.users where last_seen_at is not null"))
}
