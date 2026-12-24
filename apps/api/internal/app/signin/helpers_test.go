package signin_test

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/app/fakes"
	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
	"github.com/SamPariat/course-flow/apps/api/internal/app/signin"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
)

const (
	caller = "203.0.113.7"
	// newPassword is what somebody chooses in a test.
	newPassword = "quiet-harbour-93"
)

func assertRefused(t *testing.T, err error, want refusal.Error) {
	t.Helper()

	code, ok := refusal.CodeOf(err)
	require.True(t, ok, "not a refusal: %v", err)
	assert.Equal(t, want, code)
}

// assertSignedIn checks that a session for the person was stored, by its hash.
func assertSignedIn(t *testing.T, world *fakes.World, in *signin.SignedIn, person *identity.Person) {
	t.Helper()

	stored, found := world.Database.State.Sessions[world.Secrets.Hash(in.Token)]
	require.True(t, found, "no session was stored")
	assert.Equal(t, person.ID, stored.PersonID)
	assert.Equal(t, stored, in.Session)
	assert.Equal(t, world.Now.Add(identity.SessionLifetime), stored.ExpiresAt)
}

func personByEmail(world *fakes.World, address string) *identity.Person {
	for id := range world.Database.State.People {
		if person := world.Database.State.People[id]; person.Email.Reveal() == address {
			return &person
		}
	}

	return nil
}

func suspend(world *fakes.World, person *identity.Person) {
	person.Status = identity.StatusSuspended
	world.Database.State.People[person.ID] = *person
}

func deviceGuesser() fakes.Guesser {
	return fakes.Guesser{Kind: identity.DeviceCodeGuess, Key: caller}
}

func ownerGuesser() fakes.Guesser {
	return fakes.Guesser{Kind: identity.OwnerCodeGuess, Key: caller}
}

// blocked leaves the caller no try at either kind of code.
func blocked(world *fakes.World) {
	world.Attempts.Failures[deviceGuesser()] = identity.DeviceCodeGuess.Tries()
	world.Attempts.Failures[ownerGuesser()] = identity.OwnerCodeGuess.Tries()
}

func passwordOf(world *fakes.World, person *identity.Person) identity.PasswordHash {
	return world.Database.State.Passwords[person.ID]
}

// opens reports whether the password of the account is this one.
func opens(t *testing.T, world *fakes.World, person *identity.Person, password string) bool {
	t.Helper()

	matches, err := (&fakes.Passwords{}).Matches(
		t.Context(),
		caller,
		identity.NewSecret(password),
		passwordOf(world, person),
	)
	require.NoError(t, err)

	return matches
}
