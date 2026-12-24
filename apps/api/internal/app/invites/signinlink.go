package invites

import (
	"context"
	"fmt"
	"time"
	"uuid"

	"github.com/SamPariat/course-flow/apps/api/internal/app/guard"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// CreateSignInLinkInput says whom the link signs in.
type CreateSignInLinkInput struct {
	Viewer   access.Viewer
	PersonID uuid.UUID
}

// SignInLink signs one person in, once. It is shown once.
type SignInLink struct {
	URL       identity.Secret
	ExpiresAt time.Time
}

// CreateSignInLink is for somebody who lost every device.
type CreateSignInLink struct {
	app        ports.AppDatabase
	authorizer ports.Authorizer
	maker      maker
}

// NewCreateSignInLink returns the use case. The origin is the site's own address.
func NewCreateSignInLink(
	app ports.AppDatabase, authorizer ports.Authorizer, secrets ports.Secrets, clock func() time.Time, origin string,
) *CreateSignInLink {
	return &CreateSignInLink{
		app: app, authorizer: authorizer, maker: maker{secrets: secrets, clock: clock, origin: origin},
	}
}

// Execute makes the link. An earlier one for the person stops working.
func (u *CreateSignInLink) Execute(ctx context.Context, in CreateSignInLinkInput) (SignInLink, error) {
	if err := guard.Require(ctx, u.authorizer, in.Viewer, access.ActionManagePeople, access.App{}); err != nil {
		return SignInLink{}, fmt.Errorf("create sign-in link: %w", err)
	}

	invite := u.maker.blank(identity.InviteSignIn, identity.SignInLinkLifetime)
	invite.PersonID = &in.PersonID

	var link SignInLink

	err := u.app.As(ctx, in.Viewer, func(ctx context.Context, store ports.AppStore) error {
		if _, err := store.FindPerson(ctx, in.PersonID); err != nil {
			return fmt.Errorf("find person: %w", err)
		}

		url, err := u.maker.save(ctx, store, &invite, audit("sign_in_link.create", in.PersonID))
		link = SignInLink{URL: url, ExpiresAt: invite.ExpiresAt}

		return err
	})
	if err != nil {
		return SignInLink{}, fmt.Errorf("create sign-in link: %w", guard.Store(err))
	}

	return link, nil
}
