package people_test

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/app/fakes"
	"github.com/SamPariat/course-flow/apps/api/internal/app/people"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
)

// Suspending and signing out end every open way back in without the password, and leave the password.
func TestSigningOutAndSuspendingKeepThePassword(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	before := world.Database.State.Passwords[world.Student.ID]
	owner := fakes.Viewer(&world.Owner)
	link := world.Invite(11, identity.InviteSignIn)
	link.PersonID = &world.Student.ID
	world.AddInvite(&link)

	_, err := people.NewSetPersonStatus(world.Database, world.Authorizer).Execute(t.Context(),
		&people.SetPersonStatusInput{Viewer: owner, PersonID: world.Student.ID, Status: identity.StatusSuspended})
	require.NoError(t, err)
	assert.Empty(t, world.Database.State.Links)

	_, err = people.NewSignOutPerson(world.Database, world.Authorizer).Execute(t.Context(),
		people.SignOutPersonInput{Viewer: owner, PersonID: world.Student.ID})
	require.NoError(t, err)
	assert.Equal(t, before, world.Database.State.Passwords[world.Student.ID])
}
