package fakes_test

import (
	"context"
	"testing"
	"time"
	"uuid"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/app/fakes"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/feature"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

func run(t *testing.T, world *fakes.World, work func(context.Context, ports.AuthStore) error) error {
	t.Helper()

	return world.Database.Run(t.Context(), work)
}

func as(t *testing.T, world *fakes.World, work func(context.Context, ports.AppStore) error) error {
	t.Helper()

	return world.Database.As(t.Context(), fakes.Viewer(&world.Owner), work)
}

func TestThereIsOnlyOneOwner(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	second := world.Owner
	second.ID, second.Email = fakes.ID(3), fakes.Email("second@example.com")

	err := run(t, world, func(ctx context.Context, store ports.AuthStore) error {
		return store.CreatePerson(ctx, second, fakes.HashOf("some-password", 1))
	})

	require.ErrorIs(t, err, ports.ErrConflict)
}

func TestTheOnlyOwnerCannotBeSuspendedOrRemoved(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()

	err := as(t, world, func(ctx context.Context, store ports.AppStore) error {
		return store.SetStatus(ctx, world.Owner.ID, identity.StatusSuspended)
	})
	require.ErrorIs(t, err, ports.ErrConflict)

	err = as(t, world, func(ctx context.Context, store ports.AppStore) error {
		return store.RemovePerson(ctx, world.Owner.ID)
	})
	require.ErrorIs(t, err, ports.ErrConflict)
}

func TestAPasswordIsSavedOnlyForSomebodyHeld(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	save := func(hold bool) error {
		return run(t, world, func(ctx context.Context, store ports.AuthStore) error {
			if hold {
				if _, err := store.FindAccount(ctx, world.Student.ID); err != nil {
					return err
				}
			}

			return store.SavePassword(ctx, world.Student.ID, fakes.HashOf("another-one", 9), world.Now)
		})
	}

	require.Error(t, save(false))
	require.NoError(t, save(true))
	assert.Equal(t, fakes.HashOf("another-one", 9), world.Database.State.Passwords[world.Student.ID])
}

func TestEndingOtherWaysInKeepsOneSession(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	kept, ended := world.SignIn(&world.Student), identity.NewSecret("elsewhere")
	world.Database.State.Sessions[world.Secrets.Hash(ended)] = identity.Session{
		ID: uuid.New(), PersonID: world.Student.ID,
	}
	keep := world.Database.State.Sessions[world.Secrets.Hash(kept)].ID

	require.NoError(t, run(t, world, func(ctx context.Context, store ports.AuthStore) error {
		return store.EndOtherWaysIn(ctx, world.Student.ID, keep, world.Now)
	}))

	assert.Contains(t, world.Database.State.Sessions, world.Secrets.Hash(kept))
	assert.NotContains(t, world.Database.State.Sessions, world.Secrets.Hash(ended))
	require.ErrorIs(t, run(t, world, func(ctx context.Context, store ports.AuthStore) error {
		return store.RequireSession(ctx, world.Student.ID, fakes.Browser(world.Student.ID))
	}), ports.ErrNotFound)
}

func TestInvitesAreListedOpenFirstThenNewest(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()

	for number, uses := range map[byte]int{20: 1, 21: 0, 22: 1, 23: 0, 24: 0} {
		invite := world.Invite(number, identity.InvitePersonal)
		invite.CreatedAt, invite.Uses = world.Now.Add(time.Duration(number)*time.Second), uses
		world.AddInvite(&invite)
	}

	var listed []identity.Invite

	require.NoError(t, as(t, world, func(ctx context.Context, store ports.AppStore) error {
		var err error

		listed, err = store.ListInvites(ctx, world.Now, 1)

		return err
	}))

	order := make([]uuid.UUID, 0, len(listed))
	for index := range listed {
		order = append(order, listed[index].ID)
	}

	assert.Equal(t, []uuid.UUID{fakes.ID(24), fakes.ID(23), fakes.ID(21), fakes.ID(22)}, order)
}

func TestAnExceptionNeedsAFlagThatIsThere(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()

	err := as(t, world, func(ctx context.Context, store ports.AppStore) error {
		return store.SetFlagException(ctx, feature.MockTests, world.Student.ID, true, world.Now)
	})

	require.ErrorIs(t, err, ports.ErrNotFound)
}
