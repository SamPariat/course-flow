package signin_test

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/app/fakes"
	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
)

// Every join by one class link changes its row, and holds it until the transaction ends. So it is the last thing done:
// a whole class joining waits for no more than that.
func TestAClassLinkIsUsedLast(t *testing.T) {
	t.Parallel()

	for name, test := range map[string]struct {
		email, password string
		calls           []string
	}{
		"somebody new": {
			"new@example.com", newPassword,
			[]string{"CreatePerson", "GiveCourses", "MakeRoomForSession", "SaveSession", "UseInvite"},
		},
		"somebody with an account": {
			address, fakes.Password, []string{"GiveCourses", "MakeRoomForSession", "SaveSession", "UseInvite"},
		},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()

			world := fakes.NewWorld()

			_, err := join(world, classLink(world), test.email, test.password)

			require.NoError(t, err)
			assert.Equal(t, test.calls, world.Database.Calls)
		})
	}
}

func TestLosingTheLastUseOfAClassLinkLeavesNothingBehind(t *testing.T) {
	t.Parallel()

	for name, email := range map[string]string{"somebody new": "new@example.com", "somebody with an account": address} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()

			world := fakes.NewWorld()
			token := classLink(world)
			conflictOn(world, "UseInvite")

			_, err := join(world, token, email, fakes.Password)

			assertRefused(t, err, refusal.ErrLinkUsed)
			assert.Len(t, world.Database.State.People, 2)
			assert.Empty(t, world.Database.State.People[world.Student.ID].CourseIDs)
			assert.Empty(t, world.Database.State.Sessions)
		})
	}
}
