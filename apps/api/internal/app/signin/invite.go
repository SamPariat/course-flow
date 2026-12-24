package signin

import (
	"context"
	"fmt"
	"time"

	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// LookAtInviteInput is the secret of a link. It is too long to guess, so wrong ones are not counted.
type LookAtInviteInput struct {
	Token identity.Secret
}

// InviteLook is what the page behind a link may show. Name and address belong to personal invites only.
type InviteLook struct {
	Kind        identity.InviteKind
	DisplayName string
	Email       identity.Email
}

// LookAtInvite reads a link without spending it.
type LookAtInvite struct {
	auth    ports.AuthDatabase
	secrets ports.Secrets
	clock   func() time.Time
}

// NewLookAtInvite returns the use case.
func NewLookAtInvite(auth ports.AuthDatabase, secrets ports.Secrets, clock func() time.Time) *LookAtInvite {
	return &LookAtInvite{auth: auth, secrets: secrets, clock: clock}
}

// Execute says what kind of link it is, if it can still be used.
func (u *LookAtInvite) Execute(ctx context.Context, in LookAtInviteInput) (InviteLook, error) {
	var look InviteLook

	err := u.auth.Run(ctx, func(ctx context.Context, store ports.AuthStore) error {
		invite, err := findOpenLink(ctx, store, u.secrets.Hash(in.Token), u.clock())
		look = InviteLook{Kind: invite.Kind, DisplayName: invite.DisplayName, Email: invite.Email}

		return err
	})
	if err != nil {
		return InviteLook{}, fmt.Errorf("look at invite: %w", err)
	}

	return look, nil
}

// findOpenLink finds a link that can still be used. A class link can only be used while class links are on.
func findOpenLink(
	ctx context.Context, store ports.AuthStore, hash identity.SecretHash, now time.Time,
) (identity.Invite, error) {
	invite, err := findLink(ctx, store, hash)
	if err != nil {
		return identity.Invite{}, err
	}

	err = alive(&invite, now)
	if err != nil {
		return identity.Invite{}, err
	}

	if invite.Kind != identity.InviteClass {
		return invite, nil
	}

	on, err := classLinksOn(ctx, store)
	if err != nil {
		return identity.Invite{}, err
	}

	if !on {
		return identity.Invite{}, refusal.ErrFeatureOff
	}

	return invite, nil
}
