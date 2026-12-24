package signin_test

import (
	"testing"
	"time"
	"uuid"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/app/fakes"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
)

// A third sign-in ends the session used longest ago, and leaves everybody else's alone.
func TestASignInBeyondTheLimitEndsTheSessionUsedLongestAgo(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	sessions := world.Database.State.Sessions
	add := func(name string, person uuid.UUID, usedAgo time.Duration) identity.SecretHash {
		hash := world.Secrets.Hash(identity.NewSecret(name))
		used := world.Now.Add(-usedAgo)
		sessions[hash] = identity.Session{
			ID: uuid.New(), PersonID: person, CreatedAt: used, LastUsedAt: used, ExpiresAt: used.Add(time.Hour * 24),
		}

		return hash
	}
	older := add("older", world.Owner.ID, 2*time.Hour)
	newer := add("newer", world.Owner.ID, time.Hour)
	gone := add("gone", world.Owner.ID, 48*time.Hour)
	theirs := add("theirs", world.Student.ID, 3*time.Hour)

	done, err := signIn(world, "owner@example.com", fakes.Password)

	require.NoError(t, err)

	left := world.Database.State.Sessions
	assert.Len(t, left, identity.SessionsPerPerson+1)
	assert.NotContains(t, left, older)
	assert.NotContains(t, left, gone)
	assert.Contains(t, left, newer)
	assert.Contains(t, left, theirs)
	assert.Contains(t, left, world.Secrets.Hash(done.Token))
}
