package invites

import (
	"context"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/SamPariat/course-flow/apps/api/internal/app/check"
	"github.com/SamPariat/course-flow/apps/api/internal/app/guard"
	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/feature"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

const day = 24 * time.Hour

// CreateClassLinkInput describes a link for a group chat.
type CreateClassLinkInput struct {
	Viewer    access.Viewer
	Label     string
	MaxUses   int
	ValidDays int
	CourseIDs []string
}

// CreateClassLink makes a link that many people can join with, each with an address and a password of their own.
type CreateClassLink struct {
	app        ports.AppDatabase
	authorizer ports.Authorizer
	maker      maker
}

// NewCreateClassLink returns the use case. The origin is the site's own address.
func NewCreateClassLink(
	app ports.AppDatabase,
	authorizer ports.Authorizer,
	secrets ports.Secrets,
	clock func() time.Time,
	origin string,
) *CreateClassLink {
	return &CreateClassLink{
		app: app, authorizer: authorizer,
		maker: maker{secrets: secrets, clock: clock, origin: origin},
	}
}

// Execute answers FEATURE_OFF while class links are switched off for the owner.
func (u *CreateClassLink) Execute(ctx context.Context, in *CreateClassLinkInput) (NewInvite, error) {
	if err := guard.Require(ctx, u.authorizer, in.Viewer, access.ActionManageInvites, access.App{}); err != nil {
		return NewInvite{}, fmt.Errorf("create class link: %w", err)
	}

	var made NewInvite

	err := u.app.As(ctx, in.Viewer, func(ctx context.Context, store ports.AppStore) error {
		var err error

		made, err = u.create(ctx, store, in)

		return err
	})
	if err != nil {
		return NewInvite{}, fmt.Errorf("create class link: %w", guard.Store(err))
	}

	return made, nil
}

func (u *CreateClassLink) create(
	ctx context.Context, store ports.AppStore, in *CreateClassLinkInput,
) (NewInvite, error) {
	if err := switchedOn(ctx, store, in.Viewer); err != nil {
		return NewInvite{}, err
	}

	invite, err := u.describe(ctx, store, in)
	if err != nil {
		return NewInvite{}, err
	}

	url, err := u.maker.save(ctx, store, &invite, audit("invite.create_class", invite.ID))
	if err != nil {
		return NewInvite{}, err
	}

	return NewInvite{Invite: invite, URL: url}, nil
}

func switchedOn(ctx context.Context, store ports.FlagStore, viewer access.Viewer) error {
	stored, err := store.ListFlags(ctx)
	if err != nil {
		return fmt.Errorf("list flags: %w", err)
	}

	for _, flag := range feature.Complete(stored) {
		if flag.Name == feature.OpenClassLinks && !flag.IsOnFor(viewer.ID) {
			return refusal.ErrFeatureOff
		}
	}

	return nil
}

func (u *CreateClassLink) describe(
	ctx context.Context, store ports.CourseStore, in *CreateClassLinkInput,
) (identity.Invite, error) {
	known, err := courseIDs(ctx, store)
	if err != nil {
		return identity.Invite{}, err
	}

	label := strings.TrimSpace(in.Label)
	fields := labelFields(label)
	fields = append(fields, check.Range("maxUses", in.MaxUses, 1, identity.MostClassUses)...)
	fields = append(fields, check.Range("validDays", in.ValidDays, 1, identity.MostClassDays)...)

	ids, all := chosen(in.CourseIDs, known)
	if !all {
		fields = append(fields, refusal.Field{Field: "courseIds", Rule: refusal.RuleUnknown})
	}

	if len(fields) > 0 {
		return identity.Invite{}, refusal.InputError{Fields: fields}
	}

	invite := u.maker.blank(identity.InviteClass, time.Duration(in.ValidDays)*day)
	invite.Label, invite.MaxUses, invite.CourseIDs = label, in.MaxUses, ids

	return invite, nil
}

func labelFields(label string) []refusal.Field {
	const field = "label"

	switch {
	case label == "":
		return []refusal.Field{{Field: field, Rule: refusal.RuleRequired}}
	case utf8.RuneCountInString(label) > identity.LongestLabel:
		return []refusal.Field{{Field: field, Rule: refusal.RuleTooLong}}
	case !identity.IsWritten(label):
		return []refusal.Field{{Field: field, Rule: refusal.RuleFormat}}
	default:
		return nil
	}
}
