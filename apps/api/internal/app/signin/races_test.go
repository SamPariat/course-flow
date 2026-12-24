package signin_test

import (
	"testing"
	"uuid"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/app/fakes"
	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
	"github.com/SamPariat/course-flow/apps/api/internal/app/signin"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

func conflictOn(world *fakes.World, method string) {
	world.Database.Faults[method] = fakes.Fault{Err: ports.ErrConflict, Meanwhile: nil}
}

func TestLosingTheLastUseOfALinkIsLinkUsed(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	token := personalInvite(world, "maya@example.com")
	conflictOn(world, "UseInvite")

	_, err := accept(world, token, "Maya", "UTC")

	assertRefused(t, err, refusal.ErrLinkUsed)
	assert.Len(t, world.Database.State.People, 2)
	assert.Empty(t, world.Database.State.Sessions)
}

// Two presses of the button: the other one made the account and spent the invite while this one was making it.
func TestASecondAcceptAtOnceHearsThatTheLinkIsUsed(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	token := personalInvite(world, "maya@example.com")
	other := world.Student
	other.ID, other.Email = uuid.New(), fakes.Email("maya@example.com")
	world.Database.Faults["CreatePerson"] = fakes.Fault{
		Err: ports.ErrConflict,
		Meanwhile: func(state *fakes.State) {
			state.People[other.ID] = other

			for id := range state.Invites {
				invite := state.Invites[id]
				invite.Uses = invite.MaxUses
				state.Invites[id] = invite
			}
		},
	}

	_, err := accept(world, token, "Maya", "UTC")

	assertRefused(t, err, refusal.ErrLinkUsed)
	assert.Empty(t, world.Database.State.Sessions)
}

func TestTheSecondOfTwoFirstOwnersSignsInToTheOneJustMade(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	winner := world.Owner
	delete(world.Database.State.People, winner.ID)
	world.Database.Faults["CreatePerson"] = fakes.Fault{
		Err:       ports.ErrConflict,
		Meanwhile: func(state *fakes.State) { state.People[winner.ID] = winner },
	}

	done, err := asOwner(world, world.Secrets.OwnerCode, "second@example.com", "Second", "UTC")

	require.NoError(t, err)
	assertSignedIn(t, world, &done, &winner)
	assert.Nil(t, personByEmail(world, "second@example.com"))
	assert.Zero(t, world.Attempts.Failures[ownerGuesser()])
}

func TestAnOwnerAddressThatAStudentHasIsAConflict(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	delete(world.Database.State.People, world.Owner.ID)

	_, err := asOwner(world, world.Secrets.OwnerCode, "tara@example.com", "Second", "UTC")

	assertRefused(t, err, refusal.ErrConflict)
	assert.Empty(t, world.Database.State.Sessions)
	assert.Zero(t, world.Attempts.Failures[ownerGuesser()])
}

func TestARightCodeSignsInThoughItsTryCannotBeGivenBack(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	made, err := createCode(world, &world.Student)
	require.NoError(t, err)

	world.Attempts.GiveBackFail = assert.AnError
	done, err := redeem(world, made.Code.Reveal())

	require.NoError(t, err)
	assertSignedIn(t, world, &done, &world.Student)
}

func TestARefusalKeepsWhyItsTryCouldNotBeGivenBack(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	made, err := createCode(world, &world.Student)
	require.NoError(t, err)
	suspend(world, &world.Student)

	world.Attempts.GiveBackFail = assert.AnError
	_, err = redeem(world, made.Code.Reveal())

	assertRefused(t, err, refusal.ErrSuspended)
	require.ErrorIs(t, err, assert.AnError)
}

func TestASessionThatEndedWhileItWasRenewedIsSignedOut(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	token := world.SignIn(&world.Student)
	world.Now = world.Now.Add(identity.SessionLifetime / 2)
	world.Database.Faults["RenewSession"] = fakes.Fault{Err: ports.ErrNotFound, Meanwhile: nil}

	_, err := signin.NewAuthenticateSession(world.Database, world.Secrets, world.Clock).
		Execute(t.Context(), signin.AuthenticateInput{Token: token})

	assertRefused(t, err, refusal.ErrSignedOut)
}

func TestABrokenSignInLinkIsRefused(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	nobody := world.Invite(11, identity.InviteSignIn)

	_, err := accept(world, world.AddInvite(&nobody), "", "")

	assertRefused(t, err, refusal.ErrLinkExpired)
}
