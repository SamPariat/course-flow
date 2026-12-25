package signin_test

// A caller who hangs up cannot get a try back for a password that was compared and found wrong.

import (
	"context"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/app/fakes"
	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
	"github.com/SamPariat/course-flow/apps/api/internal/app/signin"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// hangsUp is the passwords' work during which the caller leaves.
type hangsUp struct {
	ports.Passwords

	leave context.CancelFunc
}

func (h hangsUp) Matches(
	ctx context.Context, caller string, password identity.Secret, hash identity.PasswordHash,
) (bool, error) {
	matches, err := h.Passwords.Matches(ctx, caller, password, hash)
	h.leave()

	return matches, err
}

func TestHangingUpDuringTheComparisonKeepsTheTries(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()

	for range identity.PasswordPairGuess.Tries() {
		ctx, leave := context.WithCancel(t.Context())
		useCase := signin.NewSignIn(world.Database, world.Secrets,
			hangsUp{Passwords: world.Passwords, leave: leave}, world.Attempts, world.Clock)

		_, err := useCase.Execute(ctx, signin.SignInInput{
			Email: address, Password: identity.NewSecret(wrong), Caller: caller, Present: identity.Secret{},
		})
		assertRefused(t, err, refusal.ErrWrongPassword)
	}

	_, err := signIn(world, address, wrong)
	require.Error(t, err)
	assertRefused(t, err, refusal.ErrTooManyRequests)
}
