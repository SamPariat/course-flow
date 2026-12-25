package fakes

import (
	"cmp"
	"context"
	"slices"
	"time"
	"uuid"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/feature"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// HoldInvitees implements ports.InviteStore.
func (s *store) HoldInvitees(ctx context.Context, _ []identity.Email) error {
	return s.RequireSession(ctx, s.actor, s.session)
}

//nolint:gocritic // The port fixes this signature.
func (s *store) SaveInvite(ctx context.Context, invite identity.Invite, hash identity.SecretHash) error {
	if err := s.RequireSession(ctx, s.actor, s.session); err != nil {
		return err
	}

	for id := range s.state().Invites {
		old := s.state().Invites[id]
		if replaces(&invite, &old) && old.State(invite.CreatedAt) == identity.InviteOpen {
			at := invite.CreatedAt
			old.RevokedAt = &at
			s.state().Invites[id] = old
		}
	}

	s.state().Invites[invite.ID] = invite
	s.state().Links[hash] = invite.ID

	return nil
}

func replaces(fresh, old *identity.Invite) bool {
	switch fresh.Kind {
	case identity.InvitePersonal:
		return old.Kind == fresh.Kind && old.Email == fresh.Email
	case identity.InviteSignIn:
		return old.Kind == fresh.Kind && *old.PersonID == *fresh.PersonID
	case identity.InviteClass:
		return false
	default:
		panic("fakes: an invite of an unknown kind")
	}
}

func (s *store) ListInvites(_ context.Context, now time.Time, mostClosed int) ([]identity.Invite, error) {
	var invites []identity.Invite

	for id := range s.state().Invites {
		if s.state().Invites[id].Kind != identity.InviteSignIn {
			invites = append(invites, s.state().Invites[id])
		}
	}

	slices.SortFunc(invites, func(first, second identity.Invite) int {
		aOpen, bOpen := first.State(now) == identity.InviteOpen, second.State(now) == identity.InviteOpen

		switch {
		case aOpen && !bOpen:
			return -1
		case bOpen && !aOpen:
			return 1
		default:
			return cmp.Or(second.CreatedAt.Compare(first.CreatedAt), second.ID.Compare(first.ID))
		}
	})

	open := slices.IndexFunc(invites, func(invite identity.Invite) bool {
		return invite.State(now) != identity.InviteOpen
	})
	if open < 0 {
		return invites, nil
	}

	return invites[:min(len(invites), open+mostClosed)], nil
}

func (s *store) RevokeInvite(ctx context.Context, id uuid.UUID, now time.Time) (identity.Invite, error) {
	invite, err := s.FindInviteByID(ctx, id)
	if err != nil {
		return invite, err
	}

	invite.RevokedAt = &now
	s.state().Invites[id] = invite

	return invite, nil
}

func (s *store) FindInvite(ctx context.Context, hash identity.SecretHash) (identity.Invite, error) {
	id, found := s.state().Links[hash]
	if !found {
		return identity.Invite{}, ports.ErrNotFound
	}

	return s.FindInviteByID(ctx, id)
}

func (s *store) FindInviteByID(_ context.Context, id uuid.UUID) (identity.Invite, error) {
	invite, found := s.state().Invites[id]
	if !found {
		return identity.Invite{}, ports.ErrNotFound
	}

	return invite, nil
}

func (s *store) UseInvite(ctx context.Context, id uuid.UUID, now time.Time) error {
	s.note("UseInvite")

	if err := s.fault("UseInvite"); err != nil {
		return err
	}

	invite, err := s.FindInviteByID(ctx, id)
	if err != nil {
		return err
	}

	if invite.State(now) != identity.InviteOpen {
		return ports.ErrConflict
	}

	invite.Uses++
	s.state().Invites[id] = invite

	return nil
}

func (s *store) UseDeviceLink(_ context.Context, hash identity.SecretHash, now time.Time) (uuid.UUID, error) {
	link, found := s.state().Devices[hash]
	if !found || !now.Before(link.ExpiresAt) {
		return uuid.Nil(), ports.ErrNotFound
	}

	delete(s.state().Devices, hash)

	return link.PersonID, nil
}

func (s *store) FindSession(
	ctx context.Context, hash identity.SecretHash, now time.Time,
) (identity.Session, access.Viewer, error) {
	session, found := s.state().Sessions[hash]
	if !found || !now.Before(session.ExpiresAt) {
		return identity.Session{}, access.Viewer{}, ports.ErrNotFound
	}

	person, err := s.FindPerson(ctx, session.PersonID)
	if err != nil || person.Status == identity.StatusSuspended {
		return identity.Session{}, access.Viewer{}, ports.ErrNotFound
	}

	viewer := Viewer(&person)
	viewer.SessionID = session.ID

	return session, viewer, nil
}

// MakeRoomForSession implements ports.SessionStore.
func (s *store) MakeRoomForSession(
	_ context.Context, person uuid.UUID, replaced identity.SecretHash, keep int, now time.Time,
) error {
	s.note("MakeRoomForSession")

	var left []identity.SecretHash

	for hash, session := range s.state().Sessions {
		if session.PersonID != person {
			continue
		}

		if hash == replaced || !now.Before(session.ExpiresAt) {
			s.dropSession(hash)

			continue
		}

		left = append(left, hash)
	}

	slices.SortFunc(left, func(a, b identity.SecretHash) int {
		first, second := s.state().Sessions[a], s.state().Sessions[b]

		return cmp.Or(second.LastUsedAt.Compare(first.LastUsedAt), second.CreatedAt.Compare(first.CreatedAt))
	})

	for _, hash := range left[min(keep, len(left)):] {
		s.dropSession(hash)
	}

	return nil
}

func (s *store) dropSession(hash identity.SecretHash) {
	s.state().Ended[s.state().Sessions[hash].ID] = true
	delete(s.state().Sessions, hash)
}

//nolint:gocritic // The port fixes this signature.
func (s *store) SaveSession(_ context.Context, session identity.Session, hash identity.SecretHash) error {
	s.note("SaveSession")

	s.state().Sessions[hash] = session

	if person, found := s.state().People[session.PersonID]; found {
		person.LastSeenAt = &session.CreatedAt
		s.state().People[session.PersonID] = person
	}

	return nil
}

func (s *store) RenewSession(_ context.Context, id uuid.UUID, usedAt, expiresAt time.Time) error {
	if err := s.fault("RenewSession"); err != nil {
		return err
	}

	for hash, session := range s.state().Sessions {
		if session.ID == id {
			session.LastUsedAt, session.ExpiresAt = usedAt, expiresAt
			s.state().Sessions[hash] = session

			return nil
		}
	}

	return ports.ErrNotFound
}

func (s *store) EndSession(_ context.Context, hash identity.SecretHash) error {
	session, found := s.state().Sessions[hash]
	if !found {
		return ports.ErrNotFound
	}

	s.state().Ended[session.ID] = true

	delete(s.state().Sessions, hash)

	return nil
}

func (s *store) RequireSession(_ context.Context, person, session uuid.UUID) error {
	if s.state().Ended[session] {
		return ports.ErrNotFound
	}

	if session == Browser(person) {
		return nil
	}

	for _, found := range s.state().Sessions {
		if found.ID == session && found.PersonID == person {
			return nil
		}
	}

	return ports.ErrNotFound
}

// ListFlags returns the flags that have a row.
func (s *store) ListFlags(context.Context) ([]feature.Flag, error) {
	flags := make([]feature.Flag, 0, len(s.state().Flags))

	for _, flag := range s.state().Flags {
		flags = append(flags, flag)
	}

	return flags, nil
}

func (s *store) FindFlag(_ context.Context, name feature.Name) (feature.Flag, error) {
	flag, found := s.state().Flags[name]
	if !found {
		return feature.Flag{}, ports.ErrNotFound
	}

	return flag, nil
}

// flag makes the row the way a database would that does not know the defaults: off.
func (s *store) flag(name feature.Name, now time.Time) feature.Flag {
	flag, found := s.state().Flags[name]
	if !found {
		flag = feature.Flag{Name: name, Enabled: false, Exceptions: map[uuid.UUID]bool{}, UpdatedAt: nil}
	}

	flag.UpdatedAt = &now

	return flag
}

func (s *store) SetFlag(_ context.Context, name feature.Name, enabled bool, now time.Time) error {
	flag := s.flag(name, now)
	flag.Enabled = enabled
	s.state().Flags[name] = flag

	return nil
}

func (s *store) AddFlag(ctx context.Context, name feature.Name, enabled bool, now time.Time) error {
	if _, found := s.state().Flags[name]; found {
		return nil
	}

	return s.SetFlag(ctx, name, enabled, now)
}

func (s *store) SetFlagException(
	_ context.Context, name feature.Name, person uuid.UUID, enabled bool, now time.Time,
) error {
	if _, found := s.state().Flags[name]; !found {
		return ports.ErrNotFound
	}

	flag := s.flag(name, now)
	flag.Exceptions[person] = enabled
	s.state().Flags[name] = flag

	return nil
}

func (s *store) RemoveFlagException(
	_ context.Context, name feature.Name, person uuid.UUID, now time.Time,
) error {
	flag, found := s.state().Flags[name]
	if !found {
		return nil
	}

	if _, excepted := flag.Exceptions[person]; !excepted {
		return nil
	}

	delete(flag.Exceptions, person)
	flag.UpdatedAt = &now
	s.state().Flags[name] = flag

	return nil
}

func (s *store) ListCourses(context.Context) ([]access.Course, error) {
	return slices.Clone(s.state().Courses), nil
}

func (s *store) AddAudit(_ context.Context, entry ports.AuditEntry) error {
	s.state().Audit = append(s.state().Audit, Audit{Actor: s.actor, Entry: entry})

	return nil
}

func (s *store) AddAuthAudit(_ context.Context, person uuid.UUID, entry ports.AuditEntry) error {
	s.state().Audit = append(s.state().Audit, Audit{Actor: person, Entry: entry})

	return nil
}
