package signin

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// AuthenticateInput is the token from the cookie.
type AuthenticateInput struct {
	Token identity.Secret
}

// Authenticated is who is asking.
type Authenticated struct {
	Viewer  access.Viewer
	Session identity.Session
	// Renewed means the session now ends later, so the cookie should be sent again.
	Renewed bool
}

// AuthenticateSession finds who a session belongs to, and keeps a session in use alive.
type AuthenticateSession struct {
	auth    ports.AuthDatabase
	secrets ports.Secrets
	clock   func() time.Time
}

// NewAuthenticateSession returns the use case.
func NewAuthenticateSession(
	auth ports.AuthDatabase, secrets ports.Secrets, clock func() time.Time,
) *AuthenticateSession {
	return &AuthenticateSession{auth: auth, secrets: secrets, clock: clock}
}

// Execute answers SIGNED_OUT unless the token is that of a running session.
func (u *AuthenticateSession) Execute(ctx context.Context, in AuthenticateInput) (Authenticated, error) {
	if in.Token.Reveal() == "" {
		return Authenticated{}, refusal.ErrSignedOut
	}

	var found Authenticated

	err := u.auth.Run(ctx, func(ctx context.Context, store ports.AuthStore) error {
		var err error

		found, err = u.find(ctx, store, u.secrets.Hash(in.Token))

		return err
	})
	if err != nil {
		return Authenticated{}, fmt.Errorf("authenticate session: %w", err)
	}

	return found, nil
}

func (u *AuthenticateSession) find(
	ctx context.Context, store ports.SessionStore, hash identity.SecretHash,
) (Authenticated, error) {
	now := u.clock()

	session, viewer, err := store.FindSession(ctx, hash, now)
	if errors.Is(err, ports.ErrNotFound) {
		return Authenticated{}, refusal.ErrSignedOut
	}

	if err != nil {
		return Authenticated{}, fmt.Errorf("find session: %w", err)
	}

	if !session.IsDueForRenewal(now) {
		return Authenticated{Viewer: viewer, Session: session, Renewed: false}, nil
	}

	renewed := session.Renewed(now)

	err = store.RenewSession(ctx, renewed.ID, renewed.LastUsedAt, renewed.ExpiresAt)
	if errors.Is(err, ports.ErrNotFound) {
		return Authenticated{}, refusal.ErrSignedOut
	}

	if err != nil {
		return Authenticated{}, fmt.Errorf("renew session: %w", err)
	}

	return Authenticated{Viewer: viewer, Session: renewed, Renewed: true}, nil
}

// SignOutInput is the token from the cookie.
type SignOutInput struct {
	Token identity.Secret
}

// SignOut ends one session. Somebody already signed out is not an error.
type SignOut struct {
	auth    ports.AuthDatabase
	secrets ports.Secrets
}

// NewSignOut returns the use case.
func NewSignOut(auth ports.AuthDatabase, secrets ports.Secrets) *SignOut {
	return &SignOut{auth: auth, secrets: secrets}
}

// Execute ends the session of the token.
func (u *SignOut) Execute(ctx context.Context, in SignOutInput) error {
	if in.Token.Reveal() == "" {
		return nil
	}

	err := u.auth.Run(ctx, func(ctx context.Context, store ports.AuthStore) error {
		return store.EndSession(ctx, u.secrets.Hash(in.Token))
	})
	if err != nil && !errors.Is(err, ports.ErrNotFound) {
		return fmt.Errorf("sign out: %w", err)
	}

	return nil
}
