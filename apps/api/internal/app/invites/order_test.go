package invites_test

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/app/fakes"
	"github.com/SamPariat/course-flow/apps/api/internal/app/invites"
)

// Saving takes a lock for each address, so two lists that share addresses take them in the same order.
func TestPeopleAreSavedByAddressAndReturnedAsListed(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()

	made, err := invite(world,
		invites.Invitee{Email: "c@example.com"},
		invites.Invitee{Email: "a@example.com"},
		invites.Invitee{Email: "b@example.com"},
	)

	require.NoError(t, err)

	listed := make([]string, 0, len(made))
	of := map[string]string{}

	for index := range made {
		listed = append(listed, made[index].Invite.Email.Reveal())
		of[made[index].Invite.ID.String()] = made[index].Invite.Email.Reveal()
	}

	saved := make([]string, 0, len(made))
	for _, line := range world.Database.State.Audit {
		saved = append(saved, of[line.Entry.Target])
	}

	assert.Equal(t, []string{"c@example.com", "a@example.com", "b@example.com"}, listed)
	assert.Equal(t, []string{"a@example.com", "b@example.com", "c@example.com"}, saved)
}
