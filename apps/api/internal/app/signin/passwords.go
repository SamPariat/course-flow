package signin

import (
	"context"
	"errors"
	"fmt"
	"math/rand/v2"
	"time"
	"uuid"

	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// How long to stay away when too many passwords are being worked on, in whole seconds.
const (
	shortestBusyWait = 3
	longestBusyWait  = 15
)

// hasher does the slow work on passwords. It is never called inside a transaction: a person's row and a connection
// would be held all that time. Turns go round the callers, so every piece of work says whose it is.
type hasher struct {
	passwords ports.Passwords
}

func (h hasher) hash(
	ctx context.Context, caller string, password identity.Secret,
) (identity.PasswordHash, error) {
	hash, err := h.passwords.Hash(ctx, caller, password)
	if err != nil {
		return identity.PasswordHash{}, busy(fmt.Errorf("hash password: %w", err))
	}

	return hash, nil
}

// require answers WRONG_PASSWORD unless the password is the one that was hashed. An empty hash matches nothing, and
// takes as long.
func (h hasher) require(
	ctx context.Context, caller string, password identity.Secret, hash identity.PasswordHash,
) error {
	matches, err := h.passwords.Matches(ctx, caller, password, hash)
	if err != nil {
		return busy(fmt.Errorf("compare password: %w", err))
	}

	if !matches {
		return refusal.ErrWrongPassword
	}

	return nil
}

func busy(err error) error {
	if errors.Is(err, ports.ErrBusy) {
		return refusal.WaitError{RetryAfter: busyWait()}
	}

	return err
}

// busyWait is picked at random, so that those turned away together do not all come back together.
func busyWait() time.Duration {
	//nolint:gosec // Spreading retries out needs no secrecy.
	seconds := shortestBusyWait + rand.IntN(longestBusyWait-shortestBusyWait+1)

	return time.Duration(seconds) * time.Second
}

// findPassword is empty for somebody without one.
func findPassword(ctx context.Context, store ports.PasswordStore, person uuid.UUID) (identity.PasswordHash, error) {
	hash, err := store.FindPassword(ctx, person)
	if errors.Is(err, ports.ErrNotFound) {
		return identity.PasswordHash{}, nil
	}

	if err != nil {
		return identity.PasswordHash{}, fmt.Errorf("find password: %w", err)
	}

	return hash, nil
}

// samePassword reads the hash again, with the person held, and refuses when it is not the one that was compared: the
// password has been changed meanwhile.
func samePassword(
	ctx context.Context, store ports.PasswordStore, person uuid.UUID, compared identity.PasswordHash,
) error {
	stored, err := findPassword(ctx, store, person)
	if err != nil {
		return err
	}

	if stored != compared {
		return refusal.ErrWrongPassword
	}

	return nil
}

// setPassword saves a new password for somebody who is held, and ends every other way in but the one session.
func setPassword(
	ctx context.Context, store ports.PasswordStore, person, except uuid.UUID, hash identity.PasswordHash, now time.Time,
) error {
	if err := store.SavePassword(ctx, person, hash, now); err != nil {
		return fmt.Errorf("save password: %w", err)
	}

	if err := store.EndOtherWaysIn(ctx, person, except, now); err != nil {
		return fmt.Errorf("end other ways in: %w", err)
	}

	return nil
}

// stillSignedIn asks again, now that the person's row is held.
func stillSignedIn(ctx context.Context, store ports.SessionStore, viewer *access.Viewer) error {
	err := store.RequireSession(ctx, viewer.ID, viewer.SessionID)
	if errors.Is(err, ports.ErrNotFound) {
		return refusal.ErrSignedOut
	}

	if err != nil {
		return fmt.Errorf("find the session: %w", err)
	}

	return nil
}
