package signin_test

import (
	"context"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/app/fakes"
	"github.com/SamPariat/course-flow/apps/api/internal/app/signin"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// leavesWhileCounted is a database that has committed a try when the caller leaves, before the answer is back: whoever
// asked under the caller's context then hears only that it ended.
type leavesWhileCounted struct {
	ports.Attempts

	leave  context.CancelFunc
	during identity.GuessedCode
}

func (l leavesWhileCounted) Take(
	ctx context.Context, kind identity.GuessedCode, key string, now time.Time,
) (bool, time.Duration, error) {
	taken, wait, err := l.Attempts.Take(ctx, kind, key, now)
	if kind != l.during {
		return taken, wait, err
	}

	l.leave()

	if ctx.Err() != nil {
		return false, 0, ctx.Err()
	}

	return taken, wait, err
}

func TestACallerWhoLeavesAsATryIsCountedGetsItBack(t *testing.T) {
	t.Parallel()

	for _, during := range []identity.GuessedCode{
		identity.PasswordPairGuess, identity.PasswordAccountGuess, identity.PasswordCallerGuess,
	} {
		t.Run(string(during), func(t *testing.T) {
			t.Parallel()

			world := fakes.NewWorld()
			ctx, leave := context.WithCancel(t.Context())
			attempts := leavesWhileCounted{Attempts: world.Attempts, leave: leave, during: during}
			useCase := signin.NewSignIn(world.Database, world.Secrets, world.Passwords, attempts, world.Clock)

			_, err := useCase.Execute(ctx, signin.SignInInput{
				Email:    address,
				Password: identity.NewSecret(fakes.Password),
				Caller:   caller,
				Present:  identity.Secret{},
			})

			require.ErrorIs(t, err, context.Canceled)
			assertNoTriesUsed(t, world)
			assert.Zero(t, world.Passwords.Compared, "nobody is there for the answer")
			assert.Empty(t, world.Database.State.Sessions)
		})
	}
}
