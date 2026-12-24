//go:build integration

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

	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

func (db *world) passwordOf(t *testing.T, person uuid.UUID) (identity.PasswordHash, error) {
	t.Helper()

	var found identity.PasswordHash

	err := db.run(t, func(ctx context.Context, store ports.AuthStore) error {
		var err error

		found, err = store.FindPassword(ctx, person)

		return err
	})

	return found, err
}

func TestPasswordsAreKeptReplacedAndRemovedWithThePerson(t *testing.T) {
	t.Parallel()

	db := newWorld(t)
	db.owner(t, "owner@example.com")
	person := db.student(t, "person@example.com")

	found, err := db.passwordOf(t, person.ID)
	require.NoError(t, err)
	assert.Equal(t, storedHash("person@example.com").Reveal(), found.Reveal())

	require.NoError(t, db.run(t, func(ctx context.Context, store ports.AuthStore) error {
		return store.SavePassword(ctx, person.ID, storedHash("new"), db.now)
	}))

	found, err = db.passwordOf(t, person.ID)
	require.NoError(t, err)
	assert.Equal(t, storedHash("new").Reveal(), found.Reveal())
	assert.Equal(t, 2, db.count(t, "select count(*) from courseflow.passwords"), "one for each person")

	require.ErrorIs(t, db.run(t, func(ctx context.Context, store ports.AuthStore) error {
		return store.SavePassword(ctx, uuid.New(), storedHash("nobody"), db.now)
	}), ports.ErrNotFound)

	require.NoError(t, db.as(t, person, func(ctx context.Context, store ports.AppStore) error {
		return store.RemovePerson(ctx, person.ID)
	}))

	_, err = db.passwordOf(t, person.ID)
	require.ErrorIs(t, err, ports.ErrNotFound)
}

// The database takes nothing that could be a password as it was typed.
func TestOnlyAHashIsStored(t *testing.T) {
	t.Parallel()

	db := newWorld(t)
	person := db.student(t, "person@example.com")

	require.Error(t, db.run(t, func(ctx context.Context, store ports.AuthStore) error {
		return store.SavePassword(ctx, person.ID, identity.NewPasswordHash("correct horse battery"), db.now)
	}))
}

// Grants on the table are what keeps everybody but signing in out, the person it is about included.
func TestOnlySigningInReachesPasswords(t *testing.T) {
	t.Parallel()

	db := newWorld(t)

	for _, privilege := range []string{"select", "insert", "update", "delete", "truncate", "references", "trigger"} {
		assert.Zero(t, db.count(t, `select count(*) where
			has_table_privilege('courseflow_app', 'courseflow.passwords', $1)`, privilege), privilege)
	}

	for _, privilege := range []string{"select", "insert", "update", "references"} {
		assert.Zero(t, db.count(t, `select count(*) where
			has_any_column_privilege('courseflow_app', 'courseflow.passwords', $1)`, privilege), privilege)
	}

	assert.Equal(t, 1, db.count(t, `select count(*) from pg_class
		where oid = 'courseflow.passwords'::regclass and relrowsecurity and relforcerowsecurity`))
	assert.Equal(t, 1, db.count(t, `select count(*) from pg_policies
		where schemaname = 'courseflow' and tablename = 'passwords' and roles = '{courseflow_auth}'`))
	assert.Equal(t, 1, db.count(t, `select count(*) from pg_policies
		where schemaname = 'courseflow' and tablename = 'passwords'`))
}

// waysIn is one of each way into an account, and some that belong to others.
type waysIn struct {
	person, other         identity.Person
	kept                  identity.Session
	personal, link, made  uuid.UUID
	others, classOfTheirs uuid.UUID
}

func (db *world) waysInto(t *testing.T) waysIn {
	t.Helper()

	owner := db.owner(t, "owner@example.com")
	person := db.owner(t, "person@example.com")
	other := db.student(t, "other@example.com")

	found := waysIn{
		person:   person,
		other:    other,
		kept:     db.session(person.ID),
		personal: db.personalInvite(t, owner, "person@example.com"),
		link:     db.signInLink(t, owner, person),
		made:     db.signInLink(t, person, other),
		others:   db.personalInvite(t, owner, "third@example.com"),
	}

	require.NoError(t, db.run(t, func(ctx context.Context, store ports.AuthStore) error {
		return store.SaveSession(ctx, found.kept, hashOf("kept"))
	}))
	require.NoError(t, db.as(t, person, func(ctx context.Context, store ports.AppStore) error {
		link := identity.DeviceLink{ID: uuid.New(), PersonID: person.ID, ExpiresAt: db.now.Add(time.Minute)}

		return store.SaveDeviceLink(ctx, link, hashOf("code"))
	}))

	class := db.invite(identity.InviteClass)
	class.ExpiresAt = time.Now().Add(time.Hour)

	require.NoError(t, db.as(t, person, func(ctx context.Context, store ports.AppStore) error {
		return store.SaveInvite(ctx, class, hashOf("class"))
	}))

	found.classOfTheirs = class.ID

	return found
}

func TestEveryOtherWayInEndsWithThePassword(t *testing.T) {
	t.Parallel()

	for name, keeps := range map[string]bool{"one session stays": true, "none stays": false} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()

			db := newWorld(t)
			ways := db.waysInto(t)

			except, left := uuid.Nil(), 0
			if keeps {
				except, left = ways.kept.ID, 1
			}

			require.NoError(t, db.run(t, func(ctx context.Context, store ports.AuthStore) error {
				_, err := store.FindAccount(ctx, ways.person.ID)
				require.NoError(t, err)

				return store.EndOtherWaysIn(ctx, ways.person.ID, except, time.Now())
			}))

			const sessions = "select count(*) from courseflow.login_sessions where user_id = $1"

			assert.Equal(t, left, db.count(t, sessions, ways.person.ID.String()))
			assert.Equal(t, 1, db.count(t, sessions, ways.other.ID.String()), "other people stay signed in")
			assert.Zero(t, db.count(t, "select count(*) from courseflow.device_links"))
			assert.True(t, db.revoked(t, ways.personal), "their own invite")
			assert.True(t, db.revoked(t, ways.link), "their own sign-in link")
			assert.True(t, db.revoked(t, ways.made), "a sign-in link they made")
			assert.False(t, db.revoked(t, ways.others), "somebody else's invite")
			assert.False(t, db.revoked(t, ways.classOfTheirs), "a class link they made")
			assert.Equal(t, 3, db.count(t, "select count(*) from courseflow.passwords"), "the password stays")
		})
	}
}

// endingWaysInto is what setting a new password does to the person's other ways in, while they are held.
func (db *world) endingWaysInto(t *testing.T, person *identity.Person) <-chan error {
	t.Helper()

	return inBackground(func() error {
		return db.run(t, func(ctx context.Context, store ports.AuthStore) error {
			if _, err := store.FindAccount(ctx, person.ID); err != nil {
				return err
			}

			return store.EndOtherWaysIn(ctx, person.ID, uuid.Nil(), time.Now())
		})
	})
}

// Somebody who joined through a class link with an address that nothing vouches for may not be its holder, so what
// they do to their own account leaves the invite that was sent there. What the owner does to them ends it.
func TestSomebodyUnconfirmedCannotEndTheInviteSentToTheirAddress(t *testing.T) {
	t.Parallel()

	for name, test := range map[string]struct {
		byOwner bool
		act     func(ctx context.Context, store ports.AppStore, person uuid.UUID) error
		ends    bool
	}{
		"a new password":                            {act: nil, ends: false},
		"signing out everywhere":                    {act: endSessions, ends: false},
		"deleting the account":                      {act: removePerson, ends: false},
		"the owner signs them out or suspends them": {byOwner: true, act: endSessions, ends: true},
		"the owner removes them":                    {byOwner: true, act: removePerson, ends: true},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()

			db := newWorld(t)
			owner := db.owner(t, "owner@example.com")
			person := db.student(t, "claimed@example.com")
			db.exec(t, "update courseflow.users set email_confirmed = false where id = $1", person.ID.String())
			invite := db.personalInvite(t, owner, "claimed@example.com")
			link := db.signInLink(t, owner, person)

			by := person
			if test.byOwner {
				by = owner
			}

			if test.act == nil {
				require.NoError(t, <-db.endingWaysInto(t, &person))
			} else {
				require.NoError(t, db.as(t, by, func(ctx context.Context, store ports.AppStore) error {
					return test.act(ctx, store, person.ID)
				}))
			}

			assert.Equal(t, test.ends, db.revoked(t, invite), "the invite sent to the address")
			// Removing somebody deletes the links made for them.
			assert.Zero(t, db.count(t,
				"select count(*) from courseflow.invites where kind = 'sign_in' and revoked_at is null"),
				"their own sign-in link %v", link)
		})
	}
}

// The database holds them to it too, whatever the code asks.
func TestTheDatabaseLetsNobodyUnconfirmedReachTheInviteSentToTheirAddress(t *testing.T) {
	t.Parallel()

	db := newWorld(t)
	owner := db.owner(t, "owner@example.com")
	person := db.student(t, "claimed@example.com")
	db.personalInvite(t, owner, "claimed@example.com")

	reached := func() int64 {
		tx, err := db.admin.Begin(t.Context())
		require.NoError(t, err)

		defer func() { require.NoError(t, tx.Rollback(t.Context())) }()

		_, err = tx.Exec(t.Context(), "set local role courseflow_app")
		require.NoError(t, err)
		_, err = tx.Exec(t.Context(), "select set_config('app.user_id', $1, true)", person.ID.String())
		require.NoError(t, err)

		changed, err := tx.Exec(t.Context(),
			"update courseflow.invites set revoked_at = now() where kind = 'personal'")
		require.NoError(t, err)

		return changed.RowsAffected()
	}

	assert.EqualValues(t, 1, reached(), "confirmed, it is theirs")
	db.exec(t, "update courseflow.users set email_confirmed = false where id = $1", person.ID.String())
	assert.Zero(t, reached())
}

// Two people who made links for each other set new passwords at once, while one is signed out by the other, and nobody
// waits for another for ever.
func TestPasswordsChangeWhileOwnersSignEachOtherOut(t *testing.T) {
	t.Parallel()

	db := newWorld(t)

	for round := range 30 {
		first := db.owner(t, fmt.Sprintf("first-%d@example.com", round))
		second := db.owner(t, fmt.Sprintf("second-%d@example.com", round))
		links := []uuid.UUID{db.signInLink(t, first, second), db.signInLink(t, second, first)}

		ends := []<-chan error{db.endingWaysInto(t, &first), db.endingWaysInto(t, &second)}

		signedOut := inBackground(func() error {
			return db.as(t, first, func(ctx context.Context, store ports.AppStore) error {
				return store.EndSessions(ctx, second.ID)
			})
		})

		for _, done := range ends {
			require.NoError(t, <-done, "round %d", round)
		}

		require.NoError(t, <-signedOut, "round %d", round)

		for _, link := range links {
			assert.True(t, db.revoked(t, link), "round %d", round)
		}
	}
}

// Signing in can use an invite and revoke it, and can change nothing else on one.
func TestSigningInChangesNothingElseOnAnInvite(t *testing.T) {
	t.Parallel()

	db := newWorld(t)

	rows, err := db.admin.Query(t.Context(), `select attname::text from pg_attribute
		where attrelid = 'courseflow.invites'::regclass and attnum > 0 and not attisdropped
			and has_column_privilege('courseflow_auth', attrelid, attnum, 'update')
		order by attname`)
	require.NoError(t, err)

	columns, err := pgx.CollectRows(rows, pgx.RowTo[string])
	require.NoError(t, err)
	assert.Equal(t, []string{"revoked_at", "uses"}, columns)
}

// A link that was used, or ran out, still says so afterwards: only an open one is revoked.
func TestEndingWaysInLeavesClosedLinksAsTheyAre(t *testing.T) {
	t.Parallel()

	for name, end := range map[string]func(t *testing.T, db *world, person identity.Person) error{
		"signing out everywhere": func(t *testing.T, db *world, person identity.Person) error {
			t.Helper()

			return db.as(t, person, func(ctx context.Context, store ports.AppStore) error {
				return store.EndSessions(ctx, person.ID)
			})
		},
		"a new password": func(t *testing.T, db *world, person identity.Person) error {
			t.Helper()

			return db.run(t, func(ctx context.Context, store ports.AuthStore) error {
				return store.EndOtherWaysIn(ctx, person.ID, uuid.Nil(), time.Now())
			})
		},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()

			db := newWorld(t)
			owner := db.owner(t, "owner@example.com")
			person := db.student(t, "person@example.com")

			// An owner keeps one open sign-in link for each person, so each is closed before the next is made.
			used := db.signInLink(t, owner, person)
			db.exec(t, "update courseflow.invites set uses = max_uses where id = $1", used.String())

			expired := db.signInLink(t, owner, person)
			db.exec(t, "update courseflow.invites set expires_at = now() - interval '1 hour' where id = $1",
				expired.String())

			require.NoError(t, end(t, db, person))
			assert.False(t, db.revoked(t, used))
			assert.False(t, db.revoked(t, expired))
		})
	}
}
