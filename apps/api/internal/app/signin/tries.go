package signin

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// countTimeout is how long counting one try, or giving it back, may take. It is longer than the wait for a try that may
// come back.
const countTimeout = 5 * time.Second

// tally is one count of tries: what is guessed, and whom it counts for.
type tally struct {
	kind identity.GuessedCode
	key  string
}

// guesses limits how often something that is short enough to guess can be tried.
type guesses struct {
	attempts ports.Attempts
	clock    func() time.Time
	// wrong is the answer to a wrong guess, the only one that keeps the tries.
	wrong refusal.Error
}

// take uses up a try of each count, and refuses a caller who has none left in one of them. It refuses too when that
// cannot be found out. Those taken before a refusal are given back, and all of them when the caller has left: nothing
// has been compared yet. Call it before the transaction, so that rolling back cannot undo the count.
func (g guesses) take(ctx context.Context, counted ...tally) error {
	for index, one := range counted {
		taken, wait, err := g.count(ctx, one)
		if err != nil {
			return g.settle(ctx, fmt.Errorf("count tries: %w", err), counted[:index]...)
		}

		if !taken {
			return g.settle(ctx, refusal.WaitError{RetryAfter: wait}, counted[:index]...)
		}

		if left := ctx.Err(); left != nil {
			return g.settle(ctx, fmt.Errorf("count tries: %w", left), counted[:index+1]...)
		}
	}

	return nil
}

// count takes one try, and sees it through when the caller leaves: a try that was committed without the answer coming
// back would stay counted, and nobody would know to give it back.
func (g guesses) count(ctx context.Context, one tally) (bool, time.Duration, error) {
	limited, cancel := context.WithTimeout(context.WithoutCancel(ctx), countTimeout)
	defer cancel()

	taken, wait, err := g.attempts.Take(limited, one.kind, one.key, g.clock())
	if err != nil {
		return false, 0, fmt.Errorf("take: %w", err)
	}

	return taken, wait, nil
}

// settle gives the tries back unless the guess was wrong. Call it after the transaction.
//
// Somebody who got in stays in when a try cannot be given back: their code is spent, so an error would leave them
// with neither. The try counts against them until the window ends.
func (g guesses) settle(ctx context.Context, outcome error, counted ...tally) error {
	if code, refused := refusal.CodeOf(outcome); refused && code == g.wrong {
		return outcome
	}

	// Somebody who hangs up before the answer gets it back all the same.
	limited, cancel := context.WithTimeout(context.WithoutCancel(ctx), countTimeout)
	defer cancel()

	var failed []error

	for _, one := range counted {
		if err := g.attempts.GiveBack(limited, one.kind, one.key); err != nil {
			failed = append(failed, fmt.Errorf("give a try back: %w", err))
		}
	}

	if outcome == nil {
		return nil
	}

	return errors.Join(append([]error{outcome}, failed...)...)
}

// passwordTries are the three counts of wrong passwords: one address from one caller, one address from everywhere, and
// one caller over all addresses. A caller's network holds no line break, so the joined key can be read in one way only.
func passwordTries(caller string, email identity.Email) []tally {
	return []tally{
		{kind: identity.PasswordPairGuess, key: caller + "\n" + email.Reveal()},
		{kind: identity.PasswordAccountGuess, key: email.Reveal()},
		{kind: identity.PasswordCallerGuess, key: caller},
	}
}
