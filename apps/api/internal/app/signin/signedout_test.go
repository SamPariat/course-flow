package signin_test

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/app/fakes"
	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
	"github.com/SamPariat/course-flow/apps/api/internal/app/signin"
)

func signOutEverywhere(t *testing.T, world *fakes.World) {
	t.Helper()

	useCase := signin.NewSignOutEverywhere(world.Database, world.Authorizer)
	require.NoError(t, useCase.Execute(t.Context(),
		signin.SignOutEverywhereInput{Viewer: fakes.Viewer(&world.Student)}))
}

// The request passed the session check before the person signed out everywhere.
func TestASignedOutBrowserMakesNoCode(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	signOutEverywhere(t, world)

	_, err := createCode(world, &world.Student)

	assertRefused(t, err, refusal.ErrSignedOut)
	assert.Empty(t, world.Database.State.Devices)
}

func TestASignedOutBrowserDeletesNothing(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	signOutEverywhere(t, world)

	err := deleteAccount(world, &world.Student, fakes.Password)

	assertRefused(t, err, refusal.ErrSignedOut)
	assert.Contains(t, world.Database.State.People, world.Student.ID)
}

// Signing out everywhere while the password is being compared.
func TestSigningOutWhileThePasswordIsComparedStopsTheChange(t *testing.T) {
	t.Parallel()

	for name, act := range map[string]func(*fakes.World) error{
		"changing": func(w *fakes.World) error { return change(w, &w.Student, fakes.Password, newPassword) },
		"deleting": func(w *fakes.World) error { return deleteAccount(w, &w.Student, fakes.Password) },
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()

			world := fakes.NewWorld()
			before := passwordOf(world, &world.Student)
			world.Passwords.Meanwhile = func() { signOutEverywhere(t, world) }

			assertRefused(t, act(world), refusal.ErrSignedOut)
			assert.Equal(t, before, passwordOf(world, &world.Student))
			assert.Contains(t, world.Database.State.People, world.Student.ID)
			assertNoTriesUsed(t, world)
		})
	}
}
