//go:build integration

package postgres_test

import (
	"context"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/adapters/outbound/postgres"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// Each way in ends at its second: usable a microsecond before, gone at the moment itself.
func TestEveryWayInEndsAtItsMoment(t *testing.T) {
	t.Parallel()

	db := newWorld(t)
	owner := db.owner(t, "owner@example.com")
	end := db.now.Add(time.Hour)
	before := end.Add(-time.Microsecond)

	invite := db.invite(identity.InviteClass)
	invite.ExpiresAt = end

	require.NoError(t, db.as(t, owner, func(ctx context.Context, store ports.AppStore) error {
		return store.SaveInvite(ctx, invite, hashOf("invite"))
	}))

	require.NoError(t, db.as(t, owner, func(ctx context.Context, store ports.AppStore) error {
		return store.SaveDeviceLink(ctx,
			identity.DeviceLink{ID: invite.ID, PersonID: owner.ID, ExpiresAt: end}, hashOf("code"))
	}))

	session := identity.Session{
		ID: invite.ID, PersonID: owner.ID, CreatedAt: db.now, LastUsedAt: db.now, ExpiresAt: end,
	}
	require.NoError(t, db.run(t, func(ctx context.Context, store ports.AuthStore) error {
		return store.SaveSession(ctx, session, hashOf("session"))
	}))

	for name, way := range map[string]func(ctx context.Context, store ports.AuthStore, now time.Time) error{
		"invite": func(ctx context.Context, store ports.AuthStore, now time.Time) error {
			return store.UseInvite(ctx, invite.ID, now)
		},
		"device code": func(ctx context.Context, store ports.AuthStore, now time.Time) error {
			_, err := store.UseDeviceLink(ctx, hashOf("code"), now)

			return err
		},
		"session": func(ctx context.Context, store ports.AuthStore, now time.Time) error {
			_, _, err := store.FindSession(ctx, hashOf("session"), now)

			return err
		},
	} {
		require.Error(t, db.run(t, func(ctx context.Context, store ports.AuthStore) error {
			return way(ctx, store, end)
		}), "%s at its end", name)
		assert.NoError(t, db.run(t, func(ctx context.Context, store ports.AuthStore) error {
			return way(ctx, store, before)
		}), "%s just before", name)
	}
}

// The API's clock says what is open everywhere else. Here it is a minute behind the database's, and an invite has half
// a minute left by the API's: signing its person out has to revoke it all the same.
func TestSigningOutRevokesAnInviteInItsLastMinuteWhenTheClocksDiffer(t *testing.T) {
	t.Parallel()

	db := newWorld(t)
	owner := db.owner(t, "owner@example.com")
	student := db.student(t, "student@example.com")
	apiNow := time.Now().Add(-time.Minute)
	db.app = postgres.NewAppDatabase(db.database, func() time.Time { return apiNow })

	invite := db.invite(identity.InvitePersonal)
	invite.Email, invite.CreatedAt, invite.ExpiresAt = student.Email, apiNow, apiNow.Add(30*time.Second)

	require.NoError(t, db.as(t, owner, func(ctx context.Context, store ports.AppStore) error {
		return store.SaveInvite(ctx, invite, hashOf("invite"))
	}))
	require.NoError(t, db.as(t, student, func(ctx context.Context, store ports.AppStore) error {
		return store.EndSessions(ctx, student.ID)
	}))

	assert.Equal(t, 1, db.count(t, "select count(*) from courseflow.invites where revoked_at = $1", apiNow.Truncate(
		time.Microsecond)), "revoked at the API's time")
	assert.Error(t, db.run(t, func(ctx context.Context, store ports.AuthStore) error {
		return store.UseInvite(ctx, invite.ID, apiNow)
	}), "the invite still lets somebody in")
}
