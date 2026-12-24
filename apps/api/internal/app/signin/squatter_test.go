package signin_test

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/app/fakes"
	"github.com/SamPariat/course-flow/apps/api/internal/app/people"
	"github.com/SamPariat/course-flow/apps/api/internal/app/signin"
)

// squatter is an account that somebody made with a class link under another person's address.
func squatter(world *fakes.World) {
	world.Student.EmailConfirmed = false
	world.Database.State.People[world.Student.ID] = world.Student
}

// The invite was sent to whoever the address belongs to, and that may be somebody else.
func TestASquatterEndsNoInviteForTheAddress(t *testing.T) {
	t.Parallel()

	for name, act := range map[string]func(*testing.T, *fakes.World){
		"a new password": func(t *testing.T, w *fakes.World) {
			t.Helper()
			require.NoError(t, change(w, &w.Student, fakes.Password, newPassword))
		},
		"a sign-in link": func(t *testing.T, w *fakes.World) {
			t.Helper()

			_, err := accept(w, signInLink(w, &w.Student), "", "")
			require.NoError(t, err)
		},
		"signing out everywhere": func(t *testing.T, w *fakes.World) {
			t.Helper()
			require.NoError(t, signin.NewSignOutEverywhere(w.Database, w.Authorizer).
				Execute(t.Context(), signin.SignOutEverywhereInput{Viewer: fakes.Viewer(&w.Student)}))
		},
		"deleting the account": func(t *testing.T, w *fakes.World) {
			t.Helper()
			require.NoError(t, deleteAccount(w, &w.Student, fakes.Password))
		},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()

			world := fakes.NewWorld()
			squatter(world)
			invite := personalInvite(world, address)

			act(t, world)

			_, err := accept(world, invite, "Real Tara", "UTC")
			require.NoError(t, err)
		})
	}
}

func TestWhatTheOwnerDoesEndsTheInvitesOfASquatterToo(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	squatter(world)
	invite := personalInvite(world, address)

	_, err := people.NewSignOutPerson(world.Database, world.Authorizer).Execute(t.Context(),
		people.SignOutPersonInput{Viewer: fakes.Viewer(&world.Owner), PersonID: world.Student.ID})
	require.NoError(t, err)

	_, err = accept(world, invite, "Tara", "UTC")
	require.Error(t, err)
	assert.Zero(t, uses(world, 10))
}
