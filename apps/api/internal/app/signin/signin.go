// Package signin holds every way in, and the ways out.
package signin

import (
	"context"
	"errors"
	"fmt"
	"time"
	"uuid"

	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/feature"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// SignedIn is a session that has just started. The token goes into the cookie and is not kept anywhere else.
type SignedIn struct {
	Session identity.Session
	Token   identity.Secret
}

// errMadeMeanwhile says that somebody else made the account while this transaction was making it. The database does
// nothing more in such a transaction. A new one finds what the other left.
var errMadeMeanwhile = errors.New("the account was made meanwhile")

// sessions starts a session, which every way in ends with.
type sessions struct {
	secrets ports.Secrets
	clock   func() time.Time
}

// start signs the person in. present is the session the browser has, or empty: when it is the person's, the new one
// takes its place. Somebody else's is ended by whoever called, afterwards, so that two people are never held together.
func (s sessions) start(
	ctx context.Context, store ports.SessionStore, person uuid.UUID, present identity.Secret,
) (SignedIn, error) {
	now := s.clock()

	var replaced identity.SecretHash
	if present.Reveal() != "" {
		replaced = s.secrets.Hash(present)
	}

	err := store.MakeRoomForSession(ctx, person, replaced, identity.SessionsPerPerson-1, now)
	if err != nil {
		return SignedIn{}, fmt.Errorf("make room for a session: %w", err)
	}

	token := s.secrets.NewToken()
	session := identity.Session{
		ID:         uuid.New(),
		PersonID:   person,
		CreatedAt:  now,
		LastUsedAt: now,
		ExpiresAt:  now.Add(identity.SessionLifetime),
	}

	if err := store.SaveSession(ctx, session, s.secrets.Hash(token)); err != nil {
		return SignedIn{}, fmt.Errorf("save session: %w", err)
	}

	return SignedIn{Session: session, Token: token}, nil
}

// usable refuses a suspended person. Ask only after the secret was right.
func usable(person *identity.Person) error {
	if person.Status == identity.StatusSuspended {
		return refusal.ErrSuspended
	}

	return nil
}

func findLink(ctx context.Context, store ports.LinkStore, hash identity.SecretHash) (identity.Invite, error) {
	invite, err := store.FindInvite(ctx, hash)
	if errors.Is(err, ports.ErrNotFound) {
		return identity.Invite{}, refusal.ErrLinkUnknown
	}

	if err != nil {
		return identity.Invite{}, fmt.Errorf("find invite: %w", err)
	}

	return invite, nil
}

// alive refuses a link that is real but can no longer be used.
func alive(invite *identity.Invite, now time.Time) error {
	state := invite.State(now)
	if state == identity.InviteOpen {
		return nil
	}

	if state == identity.InviteUsed {
		return refusal.ErrLinkUsed
	}

	return refusal.ErrLinkExpired
}

// classLinksOn reads the switch for somebody who may have no account.
func classLinksOn(ctx context.Context, store ports.AccountStore) (bool, error) {
	flag, err := store.FindFlag(ctx, feature.OpenClassLinks)
	if errors.Is(err, ports.ErrNotFound) {
		return feature.Default(feature.OpenClassLinks).Enabled, nil
	}

	if err != nil {
		return false, fmt.Errorf("read flag: %w", err)
	}

	return flag.Enabled, nil
}

// spend takes one use of an invite.
func (s sessions) spend(ctx context.Context, store ports.LinkStore, invite *identity.Invite) error {
	err := store.UseInvite(ctx, invite.ID, s.clock())
	if errors.Is(err, ports.ErrConflict) {
		return refusal.BecauseError{Refused: refusal.ErrLinkUsed, Cause: err}
	}

	if err != nil {
		return fmt.Errorf("use invite: %w", err)
	}

	return nil
}

// enter gives the courses of an invite and signs the person in. Using the invite is the caller's part.
func (s sessions) enter(
	ctx context.Context, store ports.AuthStore, invite *identity.Invite, person uuid.UUID, present identity.Secret,
) (SignedIn, error) {
	if len(invite.CourseIDs) > 0 {
		if err := store.GiveCourses(ctx, person, invite.CourseIDs); err != nil {
			return SignedIn{}, fmt.Errorf("give courses: %w", err)
		}
	}

	return s.start(ctx, store, person, present)
}

// account is what a new person starts with.
type account struct {
	email identity.Email
	name  string
	zone  string
	role  identity.Role
	// confirmed is false for an address that nothing vouches for.
	confirmed bool
}

func (s sessions) newPerson(from *account) identity.Person {
	return identity.Person{
		ID:             uuid.New(),
		Email:          from.email,
		DisplayName:    from.name,
		Role:           from.role,
		Status:         identity.StatusActive,
		TimeZone:       from.zone,
		DayEndsHour:    identity.DefaultDayEndsHour,
		EmailConfirmed: from.confirmed,
		JoinedAt:       s.clock(),
		LastSeenAt:     nil,
		CourseIDs:      nil,
	}
}
