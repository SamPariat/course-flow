package postgres

import (
	"context"
	"crypto/sha256"
	"fmt"
	"time"

	"github.com/SamPariat/course-flow/apps/api/internal/adapters/outbound/postgres/queries"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
)

const (
	wrongCodesWindow = 15 * time.Minute

	// A try that was taken a moment ago may be that of a right code, which gives it back once compared. While there is
	// such a try, the next caller waits for it: this long in all, asking this often.
	comparing   = 3 * time.Second
	askingEvery = 100 * time.Millisecond
)

// Attempts implements ports.Attempts.
type Attempts struct {
	database *Database
}

// NewAttempts returns the count of wrong guesses.
func NewAttempts(database *Database) *Attempts {
	return &Attempts{database: database}
}

// Take implements ports.Attempts. It also drops what no longer counts. Between two looks it holds no connection.
func (a *Attempts) Take(
	ctx context.Context, kind identity.GuessedCode, key string, now time.Time,
) (bool, time.Duration, error) {
	started := time.Now()

	for {
		waited := time.Since(started)

		found, err := a.look(ctx, kind, key, now.Add(waited))
		if err != nil {
			return false, 0, fmt.Errorf("take a try: %w", err)
		}

		if found.taken || !found.mayComeBack || waited >= comparing {
			return found.taken, found.wait, nil
		}

		select {
		case <-ctx.Done():
			return false, 0, fmt.Errorf("wait for a try: %w", ctx.Err())
		case <-time.After(askingEvery):
		}
	}
}

// look is what one look at the tries of a key found, and did.
type look struct {
	taken bool
	// wait is how long until the oldest try stops counting, when none was taken.
	wait        time.Duration
	mayComeBack bool
}

// GiveBack implements ports.Attempts.
func (a *Attempts) GiveBack(ctx context.Context, kind identity.GuessedCode, key string) error {
	err := a.alone(ctx, kind, key, func(store *queries.Queries, hash []byte) error {
		return done("remove a try", store.RemoveWrongCode(ctx, hash))
	})
	if err != nil {
		return fmt.Errorf("give a try back: %w", err)
	}

	return nil
}

func (a *Attempts) look(
	ctx context.Context, kind identity.GuessedCode, key string, now time.Time,
) (look, error) {
	since := now.Add(-wrongCodesWindow)

	var found look

	err := a.alone(ctx, kind, key, func(store *queries.Queries, hash []byte) error {
		if err := store.RemoveOldWrongCodes(ctx, since); err != nil {
			return storeError("forget old tries", err)
		}

		used, err := store.CountWrongCodes(ctx, queries.CountWrongCodesParams{CallerHash: hash, Since: since})
		if err != nil {
			return storeError("count tries", err)
		}

		if used.Tries >= int64(kind.Tries()) {
			found = look{
				taken: false, wait: used.Oldest.Sub(since), mayComeBack: now.Sub(used.Newest) < comparing,
			}

			return nil
		}

		found = look{taken: true, wait: 0, mayComeBack: false}

		return done("add a try", store.AddWrongCode(ctx, queries.AddWrongCodeParams{CallerHash: hash, At: now}))
	})

	return found, err
}

// alone makes the tries for one key at one kind of secret wait for each other, so many at once cannot take more than
// there are. The kind is part of the hash that the tries are kept under.
func (a *Attempts) alone(
	ctx context.Context,
	kind identity.GuessedCode,
	key string,
	work func(store *queries.Queries, hash []byte) error,
) error {
	hash := sha256.Sum256([]byte(string(kind) + "\x00" + key))

	return a.database.inTransaction(ctx, takeAuthRole, func(q *queries.Queries) error {
		if err := q.LockCaller(ctx, hash[:]); err != nil {
			return storeError("wait for other tries", err)
		}

		return work(q, hash[:])
	})
}
