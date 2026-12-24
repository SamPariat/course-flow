package signin

import (
	"context"
	"errors"
	"fmt"
	"time"
	"uuid"

	"github.com/SamPariat/course-flow/apps/api/internal/app/guard"
	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// CreateDeviceLinkInput is who asks.
type CreateDeviceLinkInput struct {
	Viewer access.Viewer
}

// NewDeviceCode is a code to type on another device. It is shown once.
type NewDeviceCode struct {
	Code      identity.Secret
	ExpiresAt time.Time
}

// CreateDeviceLink makes a code on a signed-in device.
type CreateDeviceLink struct {
	app        ports.AppDatabase
	authorizer ports.Authorizer
	secrets    ports.Secrets
	clock      func() time.Time
}

// NewCreateDeviceLink returns the use case.
func NewCreateDeviceLink(
	app ports.AppDatabase, authorizer ports.Authorizer, secrets ports.Secrets, clock func() time.Time,
) *CreateDeviceLink {
	return &CreateDeviceLink{app: app, authorizer: authorizer, secrets: secrets, clock: clock}
}

// Execute saves the hash of a new code and returns the code, written as ABCD-EFGH.
func (u *CreateDeviceLink) Execute(ctx context.Context, in CreateDeviceLinkInput) (NewDeviceCode, error) {
	err := guard.Require(ctx, u.authorizer, in.Viewer, access.ActionChangeOwnAccount,
		access.Account{PersonID: in.Viewer.ID})
	if err != nil {
		return NewDeviceCode{}, fmt.Errorf("create device link: %w", err)
	}

	code := u.secrets.NewDeviceCode()
	link := identity.DeviceLink{
		ID: uuid.New(), PersonID: in.Viewer.ID, ExpiresAt: u.clock().Add(identity.DeviceLinkLifetime),
	}

	err = u.app.As(ctx, in.Viewer, func(ctx context.Context, store ports.AppStore) error {
		return store.SaveDeviceLink(ctx, link, u.secrets.Hash(code))
	})
	if err != nil {
		// The session ended after it was checked, for example by signing out everywhere.
		if errors.Is(err, ports.ErrNotFound) {
			err = refusal.ErrSignedOut
		}

		return NewDeviceCode{}, fmt.Errorf("create device link: %w", guard.Store(err))
	}

	return NewDeviceCode{Code: identity.ShowDeviceCode(code), ExpiresAt: link.ExpiresAt}, nil
}

// RedeemDeviceLinkInput is what somebody typed on the new device.
type RedeemDeviceLinkInput struct {
	Code   string
	Caller string
	// Present is the session the browser has, or empty.
	Present identity.Secret
}

// RedeemDeviceLink signs a new device in with a code.
type RedeemDeviceLink struct {
	auth     ports.AuthDatabase
	secrets  ports.Secrets
	guesses  guesses
	sessions sessions
	clock    func() time.Time
}

// NewRedeemDeviceLink returns the use case.
func NewRedeemDeviceLink(
	auth ports.AuthDatabase, secrets ports.Secrets, attempts ports.Attempts, clock func() time.Time,
) *RedeemDeviceLink {
	return &RedeemDeviceLink{
		auth:     auth,
		secrets:  secrets,
		guesses:  guesses{attempts: attempts, clock: clock, wrong: refusal.ErrLinkUnknown},
		sessions: sessions{secrets: secrets, clock: clock},
		clock:    clock,
	}
}

// Execute spends the code. An unknown, spent or old one is LINK_UNKNOWN, and counts as a wrong try.
func (u *RedeemDeviceLink) Execute(ctx context.Context, in RedeemDeviceLinkInput) (SignedIn, error) {
	code, ok := identity.ReadDeviceCode(in.Code)
	if !ok {
		return SignedIn{}, refusal.InputError{Fields: []refusal.Field{{Field: "code", Rule: refusal.RuleFormat}}}
	}

	counted := tally{kind: identity.DeviceCodeGuess, key: in.Caller}
	if err := u.guesses.take(ctx, counted); err != nil {
		return SignedIn{}, fmt.Errorf("redeem device link: %w", err)
	}

	var signedIn SignedIn

	err := u.auth.Run(ctx, func(ctx context.Context, store ports.AuthStore) error {
		var err error

		signedIn, err = u.redeem(ctx, store, u.secrets.Hash(code), in.Present)

		return err
	})
	if err = u.guesses.settle(ctx, err, counted); err != nil {
		return SignedIn{}, fmt.Errorf("redeem device link: %w", err)
	}

	return signedIn, nil
}

func (u *RedeemDeviceLink) redeem(
	ctx context.Context, store ports.AuthStore, hash identity.SecretHash, present identity.Secret,
) (SignedIn, error) {
	id, err := store.UseDeviceLink(ctx, hash, u.clock())
	if errors.Is(err, ports.ErrNotFound) {
		return SignedIn{}, refusal.ErrLinkUnknown
	}

	if err != nil {
		return SignedIn{}, fmt.Errorf("use device link: %w", err)
	}

	person, err := store.FindAccount(ctx, id)
	if err != nil {
		return SignedIn{}, fmt.Errorf("find account: %w", err)
	}

	if err := usable(&person); err != nil {
		return SignedIn{}, err
	}

	return u.sessions.start(ctx, store, person.ID, present)
}
