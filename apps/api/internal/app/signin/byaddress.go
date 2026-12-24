package signin

import (
	"context"
	"errors"
	"fmt"
	"time"
	"uuid"

	"github.com/SamPariat/course-flow/apps/api/internal/app/check"
	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// SignInInput is what somebody typed on the sign-in page.
type SignInInput struct { //nolint:revive // The milestone names it so.
	Email    string
	Password identity.Secret
	Caller   string
	// Present is the session the browser has, or empty.
	Present identity.Secret
}

// SignIn signs somebody in with their address and password.
type SignIn struct {
	auth     ports.AuthDatabase
	hasher   hasher
	guesses  guesses
	sessions sessions
}

// NewSignIn returns the use case.
func NewSignIn(
	auth ports.AuthDatabase,
	secrets ports.Secrets,
	passwords ports.Passwords,
	attempts ports.Attempts,
	clock func() time.Time,
) *SignIn {
	return &SignIn{
		auth:     auth,
		hasher:   hasher{passwords: passwords},
		guesses:  guesses{attempts: attempts, clock: clock, wrong: refusal.ErrWrongPassword},
		sessions: sessions{secrets: secrets, clock: clock},
	}
}

// Execute answers WRONG_PASSWORD for an unknown address as for a wrong password, after the same work. A suspended
// person is told so only after the right password.
func (u *SignIn) Execute(ctx context.Context, in SignInInput) (SignedIn, error) {
	email, fields := check.Email("email", in.Email)
	if fields = append(fields, check.Password("password", in.Password)...); len(fields) > 0 {
		return SignedIn{}, refusal.InputError{Fields: fields}
	}

	counted := passwordTries(in.Caller, email)
	if err := u.guesses.take(ctx, counted...); err != nil {
		return SignedIn{}, fmt.Errorf("sign in: %w", err)
	}

	signedIn, err := u.compareAndStart(ctx, email, &in)
	if err = u.guesses.settle(ctx, err, counted...); err != nil {
		return SignedIn{}, fmt.Errorf("sign in: %w", err)
	}

	return signedIn, nil
}

func (u *SignIn) compareAndStart(ctx context.Context, email identity.Email, in *SignInInput) (SignedIn, error) {
	person, hash, err := u.read(ctx, email)
	if err != nil {
		return SignedIn{}, err
	}

	err = u.hasher.require(ctx, in.Caller, in.Password, hash)
	if err != nil {
		return SignedIn{}, err
	}

	var signedIn SignedIn

	err = u.auth.Run(ctx, func(ctx context.Context, store ports.AuthStore) error {
		var failed error

		signedIn, failed = u.start(ctx, store, person, hash, in.Present)

		return failed
	})
	if err != nil {
		return SignedIn{}, fmt.Errorf("start a session: %w", err)
	}

	return signedIn, nil
}

// read finds the account and its hash. Both are empty for an address without an account.
func (u *SignIn) read(ctx context.Context, email identity.Email) (uuid.UUID, identity.PasswordHash, error) {
	var (
		person uuid.UUID
		hash   identity.PasswordHash
	)

	err := u.auth.Run(ctx, func(ctx context.Context, store ports.AuthStore) error {
		account, err := store.FindAccountByEmail(ctx, email)
		if err != nil && !errors.Is(err, ports.ErrNotFound) {
			return fmt.Errorf("find account: %w", err)
		}

		// Nobody has the nil id. Asking all the same keeps the work alike.
		person = account.ID
		hash, err = findPassword(ctx, store, person)

		return err
	})
	if err != nil {
		return uuid.Nil(), identity.PasswordHash{}, fmt.Errorf("read the account: %w", err)
	}

	return person, hash, nil
}

func (u *SignIn) start(
	ctx context.Context,
	store ports.AuthStore,
	id uuid.UUID,
	compared identity.PasswordHash,
	present identity.Secret,
) (SignedIn, error) {
	person, err := store.FindAccount(ctx, id)
	if errors.Is(err, ports.ErrNotFound) {
		return SignedIn{}, refusal.ErrWrongPassword
	}

	if err != nil {
		return SignedIn{}, fmt.Errorf("find account: %w", err)
	}

	if err := samePassword(ctx, store, id, compared); err != nil {
		return SignedIn{}, err
	}

	if err := usable(&person); err != nil {
		return SignedIn{}, err
	}

	return u.sessions.start(ctx, store, id, present)
}
