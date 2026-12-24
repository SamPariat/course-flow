package signin_test

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/app/fakes"
	"github.com/SamPariat/course-flow/apps/api/internal/app/people"
	"github.com/SamPariat/course-flow/apps/api/internal/app/signin"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
)

// oldWaysIn makes every kind of link a person can have open, and returns a check that none of them works.
func oldWaysIn(t *testing.T, world *fakes.World, person *identity.Person) func() {
	t.Helper()

	invite := personalInvite(world, person.Email.Reveal())
	link := signInLink(world, person)
	made, err := createCode(world, person)
	require.NoError(t, err)

	return func() {
		t.Helper()

		sessions := len(world.Database.State.Sessions)
		accounts := len(world.Database.State.People)

		for _, token := range []identity.Secret{invite, link} {
			_, refused := accept(world, token, "Again", "UTC")
			require.Error(t, refused)
		}

		_, refused := redeem(world, made.Code.Reveal())
		require.Error(t, refused)
		assert.Len(t, world.Database.State.Sessions, sessions)
		assert.Len(t, world.Database.State.People, accounts)
	}
}

func TestSigningOutEverywhereDropsEveryOldLink(t *testing.T) {
	t.Parallel()

	for name, who := range map[string]func(*fakes.World) *identity.Person{
		"a student": func(w *fakes.World) *identity.Person { return &w.Student },
		"the owner": func(w *fakes.World) *identity.Person { return &w.Owner },
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()

			world := fakes.NewWorld()
			person := who(world)
			noneWorks := oldWaysIn(t, world, person)

			require.NoError(t, signin.NewSignOutEverywhere(world.Database, world.Authorizer).
				Execute(t.Context(), signin.SignOutEverywhereInput{Viewer: fakes.Viewer(person)}))

			noneWorks()
		})
	}
}

func TestWhatTheOwnerDoesToSomebodyDropsTheirOldLinks(t *testing.T) {
	t.Parallel()

	for name, act := range map[string]func(*testing.T, *fakes.World, access.Viewer){
		"signed out": func(t *testing.T, world *fakes.World, owner access.Viewer) {
			t.Helper()

			_, err := people.NewSignOutPerson(world.Database, world.Authorizer).Execute(t.Context(),
				people.SignOutPersonInput{Viewer: owner, PersonID: world.Student.ID})
			require.NoError(t, err)
		},
		"suspended, then restored": func(t *testing.T, world *fakes.World, owner access.Viewer) {
			t.Helper()

			for _, status := range []identity.Status{identity.StatusSuspended, identity.StatusActive} {
				_, err := people.NewSetPersonStatus(world.Database, world.Authorizer).Execute(t.Context(),
					&people.SetPersonStatusInput{Viewer: owner, PersonID: world.Student.ID, Status: status})
				require.NoError(t, err)
			}
		},
		"removed": func(t *testing.T, world *fakes.World, owner access.Viewer) {
			t.Helper()

			_, err := people.NewRemovePerson(world.Database, world.Authorizer).Execute(t.Context(),
				people.RemovePersonInput{Viewer: owner, PersonID: world.Student.ID})
			require.NoError(t, err)
		},
		"deleted by themselves": func(t *testing.T, world *fakes.World, _ access.Viewer) {
			t.Helper()

			require.NoError(t, deleteAccount(world, &world.Student, fakes.Password))
		},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()

			world := fakes.NewWorld()
			noneWorks := oldWaysIn(t, world, &world.Student)

			act(t, world, fakes.Viewer(&world.Owner))

			noneWorks()
		})
	}
}
