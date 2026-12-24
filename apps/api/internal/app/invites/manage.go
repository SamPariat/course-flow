package invites

import (
	"context"
	"fmt"
	"time"
	"uuid"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

const mostClosed = 200

// ListedInvite is an invite with what has become of it.
type ListedInvite struct {
	Invite identity.Invite
	State  identity.InviteState
}

// ListInvitesInput is who asks.
type ListInvitesInput struct {
	Viewer access.Viewer
}

// ListInvites lists personal invites and class links.
type ListInvites struct {
	app        ports.AppDatabase
	authorizer ports.Authorizer
	clock      func() time.Time
}

// NewListInvites returns the use case.
func NewListInvites(app ports.AppDatabase, authorizer ports.Authorizer, clock func() time.Time) *ListInvites {
	return &ListInvites{app: app, authorizer: authorizer, clock: clock}
}

// Execute returns open invites first, then the rest, newest first, as the store orders them. Every open one,
// and at most 200 of the others.
func (u *ListInvites) Execute(ctx context.Context, in ListInvitesInput) ([]ListedInvite, error) {
	now := u.clock()

	var listed []ListedInvite

	err := write(ctx, u.app, u.authorizer, in.Viewer, func(ctx context.Context, store ports.AppStore) error {
		invites, err := store.ListInvites(ctx, now, mostClosed)
		if err != nil {
			return fmt.Errorf("read invites: %w", err)
		}

		listed = make([]ListedInvite, 0, len(invites))
		for index := range invites {
			listed = append(listed, ListedInvite{Invite: invites[index], State: invites[index].State(now)})
		}

		return nil
	})
	if err != nil {
		return nil, fmt.Errorf("list invites: %w", err)
	}

	return listed, nil
}

// RevokeInviteInput says which invite to stop.
type RevokeInviteInput struct {
	Viewer access.Viewer
	ID     uuid.UUID
}

// RevokeInvite stops a link from working.
type RevokeInvite struct {
	app        ports.AppDatabase
	authorizer ports.Authorizer
	clock      func() time.Time
}

// NewRevokeInvite returns the use case.
func NewRevokeInvite(app ports.AppDatabase, authorizer ports.Authorizer, clock func() time.Time) *RevokeInvite {
	return &RevokeInvite{app: app, authorizer: authorizer, clock: clock}
}

// Execute revokes the invite and returns it.
func (u *RevokeInvite) Execute(ctx context.Context, in RevokeInviteInput) (ListedInvite, error) {
	now := u.clock()

	var revoked identity.Invite

	err := write(ctx, u.app, u.authorizer, in.Viewer, func(ctx context.Context, store ports.AppStore) error {
		var err error

		if revoked, err = store.RevokeInvite(ctx, in.ID, now); err != nil {
			return fmt.Errorf("revoke: %w", err)
		}

		return store.AddAudit(ctx, audit("invite.revoke", in.ID))
	})
	if err != nil {
		return ListedInvite{}, fmt.Errorf("revoke invite: %w", err)
	}

	return ListedInvite{Invite: revoked, State: revoked.State(now)}, nil
}
