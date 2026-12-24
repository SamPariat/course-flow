// Package invites is how the owner lets people in: personal invites, class links and sign-in links.
package invites

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"time"
	"uuid"

	"github.com/SamPariat/course-flow/apps/api/internal/app/guard"
	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// NewInvite is an invite with its link. Only a hash of the link is kept, so this is the one time it can be read.
type NewInvite struct {
	Invite identity.Invite
	URL    identity.Secret
}

// maker makes links and saves them.
type maker struct {
	secrets ports.Secrets
	clock   func() time.Time
	// origin is the site's own address, without a slash at the end.
	origin string
}

// blank is an invite of a kind, before it is told who or what it is for.
func (m maker) blank(kind identity.InviteKind, lifetime time.Duration) identity.Invite {
	now := m.clock()

	return identity.Invite{
		ID:          uuid.New(),
		Kind:        kind,
		Email:       identity.Email{},
		DisplayName: "",
		Label:       "",
		PersonID:    nil,
		CourseIDs:   []string{},
		Uses:        0,
		MaxUses:     1,
		CreatedAt:   now,
		ExpiresAt:   now.Add(lifetime),
		RevokedAt:   nil,
	}
}

// save keeps the hash of a new link, audits it and returns the address. The secret is after the #, so it reaches no
// server log.
func (m maker) save(
	ctx context.Context, store ports.AppStore, invite *identity.Invite, entry ports.AuditEntry,
) (identity.Secret, error) {
	token := m.secrets.NewToken()

	err := store.SaveInvite(ctx, *invite, m.secrets.Hash(token))
	// The session ended after it was checked, for example by signing out everywhere.
	if errors.Is(err, ports.ErrNotFound) {
		err = refusal.ErrSignedOut
	}

	if err != nil {
		return identity.Secret{}, fmt.Errorf("save invite: %w", err)
	}

	if err := store.AddAudit(ctx, entry); err != nil {
		return identity.Secret{}, fmt.Errorf("add audit: %w", err)
	}

	return identity.NewSecret(m.origin + "/join#" + token.Reveal()), nil
}

func audit(action string, target uuid.UUID) ports.AuditEntry {
	return ports.AuditEntry{Action: action, Target: target.String(), Details: map[string]string{}}
}

// courseIDs returns the ids of the courses that exist.
func courseIDs(ctx context.Context, store ports.CourseStore) ([]string, error) {
	courses, err := store.ListCourses(ctx)
	if err != nil {
		return nil, fmt.Errorf("list courses: %w", err)
	}

	ids := make([]string, 0, len(courses))
	for _, course := range courses {
		ids = append(ids, course.ID)
	}

	return ids, nil
}

// chosen drops the doubles, and reports whether every course exists.
func chosen(asked, known []string) ([]string, bool) {
	ids := []string{}
	all := true

	for _, id := range asked {
		switch {
		case !slices.Contains(known, id):
			all = false
		case !slices.Contains(ids, id):
			ids = append(ids, id)
		default:
		}
	}

	return ids, all
}

// write runs work for the owner, after asking whether they may.
func write(
	ctx context.Context, app ports.AppDatabase, authorizer ports.Authorizer, viewer access.Viewer,
	work func(context.Context, ports.AppStore) error,
) error {
	err := guard.Require(ctx, authorizer, viewer, access.ActionManageInvites, access.App{})
	if err != nil {
		return fmt.Errorf("check permission: %w", err)
	}

	if err = app.As(ctx, viewer, work); err != nil {
		return fmt.Errorf("work on invites: %w", guard.Store(err))
	}

	return nil
}
