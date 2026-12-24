package invites

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/SamPariat/course-flow/apps/api/internal/app/check"
	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

const mostAtOnce = 500

// Invitee is one person to invite, as typed. An empty name means none was given.
type Invitee struct {
	Email       string
	DisplayName string
	CourseIDs   []string
}

// InvitePeopleInput is a list of people.
type InvitePeopleInput struct {
	Viewer access.Viewer
	People []Invitee
}

// InvitePeople makes a personal invite for each person on a list: all or none.
type InvitePeople struct {
	app        ports.AppDatabase
	authorizer ports.Authorizer
	maker      maker
}

// NewInvitePeople returns the use case. The origin is the site's own address.
func NewInvitePeople(
	app ports.AppDatabase, authorizer ports.Authorizer, secrets ports.Secrets, clock func() time.Time, origin string,
) *InvitePeople {
	return &InvitePeople{
		app: app, authorizer: authorizer, maker: maker{secrets: secrets, clock: clock, origin: origin},
	}
}

// Execute returns the invites with their links, in the order of the list.
func (u *InvitePeople) Execute(ctx context.Context, in *InvitePeopleInput) ([]NewInvite, error) {
	var made []NewInvite

	err := write(ctx, u.app, u.authorizer, in.Viewer, func(ctx context.Context, store ports.AppStore) error {
		var err error

		made, err = u.invite(ctx, store, in.People)

		return err
	})
	if err != nil {
		return nil, fmt.Errorf("invite people: %w", err)
	}

	return made, nil
}

func (u *InvitePeople) invite(ctx context.Context, store ports.AppStore, people []Invitee) ([]NewInvite, error) {
	switch {
	case len(people) == 0:
		return nil, refusal.InputError{Fields: []refusal.Field{{Field: "people", Rule: refusal.RuleRequired}}}
	case len(people) > mostAtOnce:
		return nil, refusal.InputError{Fields: []refusal.Field{{Field: "people", Rule: refusal.RuleTooLong}}}
	}

	invites, err := u.prepare(ctx, store, people)
	if err != nil {
		return nil, err
	}

	if err := hold(ctx, store, invites); err != nil {
		return nil, err
	}

	made := make([]NewInvite, len(invites))

	for _, index := range byAddress(invites) {
		url, err := u.maker.save(ctx, store, &invites[index], audit("invite.create", invites[index].ID))
		if err != nil {
			return nil, err
		}

		made[index] = NewInvite{Invite: invites[index], URL: url}
	}

	return made, nil
}

// hold takes what saving the whole list needs, before the first is saved.
func hold(ctx context.Context, store ports.InviteStore, invites []identity.Invite) error {
	emails := make([]identity.Email, len(invites))
	for index := range invites {
		emails[index] = invites[index].Email
	}

	err := store.HoldInvitees(ctx, emails)
	// The session ended after it was checked, for example by signing out everywhere.
	if errors.Is(err, ports.ErrNotFound) {
		return refusal.ErrSignedOut
	}

	if err != nil {
		return fmt.Errorf("take turns: %w", err)
	}

	return nil
}

// byAddress is the order to save in. Saving takes a lock for each address, and two uploads that name the same people
// in a different order would otherwise wait for each other for ever.
func byAddress(invites []identity.Invite) []int {
	order := make([]int, len(invites))
	for index := range order {
		order[index] = index
	}

	slices.SortFunc(order, func(a, b int) int {
		return strings.Compare(invites[a].Email.Reveal(), invites[b].Email.Reveal())
	})

	return order
}

// prepare checks the whole list before anything is saved.
func (u *InvitePeople) prepare(
	ctx context.Context, store ports.CourseStore, people []Invitee,
) ([]identity.Invite, error) {
	known, err := courseIDs(ctx, store)
	if err != nil {
		return nil, err
	}

	invites := make([]identity.Invite, 0, len(people))
	seen := map[identity.Email]bool{}

	var fields []refusal.Field

	for index, person := range people {
		prefix := "people[" + strconv.Itoa(index) + "]."
		invite := u.maker.blank(identity.InvitePersonal, identity.PersonalInviteLifetime)

		var wrong []refusal.Field

		invite.Email, wrong = address(prefix+"email", person.Email, seen)
		fields = append(fields, wrong...)

		if strings.TrimSpace(person.DisplayName) != "" {
			invite.DisplayName, wrong = check.Name(prefix+"displayName", person.DisplayName)
			fields = append(fields, wrong...)
		}

		ids, all := chosen(person.CourseIDs, known)
		if !all {
			fields = append(fields, refusal.Field{Field: prefix + "courseIds", Rule: refusal.RuleUnknown})
		}

		invite.CourseIDs = slices.Clip(ids)
		invites = append(invites, invite)
	}

	if len(fields) > 0 {
		return nil, refusal.InputError{Fields: fields}
	}

	return invites, nil
}

// address reads one address of a list. A second invite for it would stop the first one's link from working.
func address(field, text string, seen map[identity.Email]bool) (identity.Email, []refusal.Field) {
	if strings.TrimSpace(text) == "" {
		return identity.Email{}, []refusal.Field{{Field: field, Rule: refusal.RuleRequired}}
	}

	email, err := identity.ParseEmail(text)

	switch {
	case err != nil:
		return identity.Email{}, []refusal.Field{{Field: field, Rule: refusal.RuleEmail}}
	case seen[email]:
		return email, []refusal.Field{{Field: field, Rule: refusal.RuleTwice}}
	}

	seen[email] = true

	return email, nil
}
