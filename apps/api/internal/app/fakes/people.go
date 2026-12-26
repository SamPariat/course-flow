package fakes

import (
	"context"
	"errors"
	"maps"
	"slices"
	"strings"
	"time"
	"uuid"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

var (
	errNotHeld    = errors.New("fakes: the person is not held")
	errNoPassword = errors.New("fakes: an empty password hash")
)

type store struct {
	database *Database
	actor    uuid.UUID
	session  uuid.UUID
	// held are the people whose rows this transaction has taken.
	held map[uuid.UUID]bool
	// locks are what else this transaction holds, such as "catalogue".
	locks map[string]bool
}

func (s *store) FindPerson(_ context.Context, id uuid.UUID) (identity.Person, error) {
	person, found := s.state().People[id]
	if !found {
		return identity.Person{}, ports.ErrNotFound
	}

	return person, nil
}

func (s *store) FindPeople(_ context.Context, ids []uuid.UUID) ([]identity.Person, error) {
	var people []identity.Person

	for _, id := range ids {
		if person, found := s.state().People[id]; found {
			people = append(people, person)
		}
	}

	return people, nil
}

func (s *store) FindAccount(ctx context.Context, id uuid.UUID) (identity.Person, error) {
	person, err := s.FindPerson(ctx, id)
	if err == nil {
		s.held[id] = true
	}

	return person, err
}

func (s *store) ListPeople(_ context.Context, query ports.PeopleQuery) ([]identity.Person, int, error) {
	people, total := s.page(query, func(*identity.Person) bool { return true })

	return people, total, nil
}

func newestFirst(a *identity.Person, joinedAt time.Time, id uuid.UUID) int {
	if order := joinedAt.Compare(a.JoinedAt); order != 0 {
		return order
	}

	return id.Compare(a.ID)
}

func (s *store) JoinedEmails(ctx context.Context, emails []identity.Email) ([]identity.Email, error) {
	var joined []identity.Email

	for _, email := range emails {
		if _, err := s.FindAccountByEmail(ctx, email); err == nil {
			joined = append(joined, email)
		}
	}

	return joined, nil
}

func (s *store) UpdateProfile(ctx context.Context, id uuid.UUID, change identity.Profile) error {
	person, err := s.FindPerson(ctx, id)
	if err != nil {
		return err
	}

	if change.DisplayName != nil {
		person.DisplayName = *change.DisplayName
	}

	if change.TimeZone != nil {
		person.TimeZone = *change.TimeZone
	}

	if change.DayEndsHour != nil {
		person.DayEndsHour = *change.DayEndsHour
	}

	s.state().People[id] = person

	return nil
}

func (s *store) SetStatus(ctx context.Context, id uuid.UUID, status identity.Status) error {
	person, err := s.FindPerson(ctx, id)
	if err != nil {
		return err
	}

	if status == identity.StatusSuspended && s.isLastOwner(&person) {
		return ports.ErrConflict
	}

	person.Status = status
	s.state().People[id] = person

	return nil
}

func (s *store) HoldSignedIn(ctx context.Context) error {
	return s.RequireSession(ctx, s.actor, s.session)
}

func (s *store) RemovePerson(ctx context.Context, id uuid.UUID) error {
	person, err := s.FindPerson(ctx, id)
	if err != nil {
		return err
	}

	if s.isLastOwner(&person) {
		return ports.ErrConflict
	}

	if failed := s.EndSessions(ctx, id); failed != nil {
		return failed
	}

	delete(s.state().People, id)
	delete(s.state().Passwords, id)

	return nil
}

func (s *store) EndSessions(ctx context.Context, id uuid.UUID) error {
	person, err := s.FindPerson(ctx, id)
	if err != nil {
		return err
	}

	// A squatter must not end the invite of whoever the address belongs to. The owner ends it all the same.
	if person.EmailConfirmed || s.actor != id {
		s.revokePersonalInvites(person.Email)
	}

	s.endWaysIn(id, uuid.Nil())

	return nil
}

// EndOtherWaysIn implements ports.PasswordStore. Only somebody acting on their own account comes this way.
func (s *store) EndOtherWaysIn(ctx context.Context, id, except uuid.UUID, _ time.Time) error {
	person, err := s.FindPerson(ctx, id)
	if err != nil {
		return err
	}

	if person.EmailConfirmed {
		s.revokePersonalInvites(person.Email)
	}

	s.endWaysIn(id, except)

	return nil
}

func (s *store) SaveDeviceLink(ctx context.Context, link identity.DeviceLink, hash identity.SecretHash) error {
	if err := s.RequireSession(ctx, s.actor, s.session); err != nil {
		return err
	}

	maps.DeleteFunc(s.state().Devices, func(_ identity.SecretHash, earlier identity.DeviceLink) bool {
		return earlier.PersonID == link.PersonID
	})
	s.state().Devices[hash] = link

	return nil
}

func (s *store) FindAccountByEmail(_ context.Context, email identity.Email) (identity.Person, error) {
	for id := range s.state().People {
		if s.state().People[id].Email == email {
			s.held[id] = true

			return s.state().People[id], nil
		}
	}

	return identity.Person{}, ports.ErrNotFound
}

func (s *store) FindFirstOwner(context.Context) (identity.Person, error) {
	var first identity.Person

	for id := range s.state().People {
		person := s.state().People[id]
		if person.Role == identity.RoleOwner && (first.ID == uuid.Nil() || person.JoinedAt.Before(first.JoinedAt)) {
			first = person
		}
	}

	if first.ID == uuid.Nil() {
		return first, ports.ErrNotFound
	}

	s.held[first.ID] = true

	return first, nil
}

//nolint:gocritic // The port fixes this signature.
func (s *store) CreatePerson(ctx context.Context, person identity.Person, password identity.PasswordHash) error {
	s.note("CreatePerson")

	if err := s.fault("CreatePerson"); err != nil {
		return err
	}

	if _, err := s.FindAccountByEmail(ctx, person.Email); err == nil {
		return ports.ErrConflict
	}

	if person.Role == identity.RoleOwner && s.hasOwner() {
		return ports.ErrConflict
	}

	if password.IsEmpty() {
		return errNoPassword
	}

	s.state().People[person.ID] = person
	s.state().Passwords[person.ID] = password
	s.held[person.ID] = true

	return nil
}

func (s *store) GiveCourses(ctx context.Context, id uuid.UUID, courseIDs []string) error {
	s.note("GiveCourses")

	person, err := s.FindPerson(ctx, id)
	if err != nil {
		return err
	}

	courses := slices.Clone(person.CourseIDs)

	for _, course := range courseIDs {
		if !slices.Contains(courses, course) {
			courses = append(courses, course)
		}
	}

	person.CourseIDs = courses
	s.state().People[id] = person

	return nil
}

// FindPassword implements ports.PasswordStore.
func (s *store) FindPassword(_ context.Context, person uuid.UUID) (identity.PasswordHash, error) {
	hash, found := s.state().Passwords[person]
	if !found {
		return identity.PasswordHash{}, ports.ErrNotFound
	}

	return hash, nil
}

// SavePassword implements ports.PasswordStore.
func (s *store) SavePassword(_ context.Context, person uuid.UUID, hash identity.PasswordHash, _ time.Time) error {
	if err := s.fault("SavePassword"); err != nil {
		return err
	}

	if !s.held[person] {
		return errNotHeld
	}

	if hash.IsEmpty() {
		return errNoPassword
	}

	s.state().Passwords[person] = hash

	return nil
}

// ConfirmEmail implements ports.AccountStore.
func (s *store) ConfirmEmail(ctx context.Context, id uuid.UUID, displayName string) error {
	person, err := s.FindPerson(ctx, id)
	if err != nil {
		return err
	}

	person.EmailConfirmed, person.DisplayName = true, displayName
	s.state().People[id] = person

	return nil
}

// endWaysIn ends everything but the personal invites.
func (s *store) endWaysIn(id, except uuid.UUID) {
	if except != Browser(id) {
		s.state().Ended[Browser(id)] = true
	}

	for hash, session := range s.state().Sessions {
		if session.PersonID == id && session.ID != except {
			s.dropSession(hash)
		}
	}

	maps.DeleteFunc(s.state().Devices, func(_ identity.SecretHash, link identity.DeviceLink) bool {
		return link.PersonID == id
	})

	// Only open sign-in links: a used one is still known to be used.
	for hash, inviteID := range s.state().Links {
		invite := s.state().Invites[inviteID]
		if invite.PersonID != nil && *invite.PersonID == id && invite.Uses < invite.MaxUses {
			delete(s.state().Links, hash)
		}
	}
}

// isLastOwner reports whether nobody else could sign in as an owner without this person.
func (s *store) isLastOwner(person *identity.Person) bool {
	if person.Role != identity.RoleOwner || person.Status != identity.StatusActive {
		return false
	}

	for id := range s.state().People {
		other := s.state().People[id]
		if id != person.ID && other.Role == identity.RoleOwner && other.Status == identity.StatusActive {
			return false
		}
	}

	return true
}

func (s *store) hasOwner() bool {
	for id := range s.state().People {
		if s.state().People[id].Role == identity.RoleOwner {
			return true
		}
	}

	return false
}

func (s *store) revokePersonalInvites(email identity.Email) {
	for id := range s.state().Invites {
		invite := s.state().Invites[id]
		if invite.Kind == identity.InvitePersonal && invite.Email == email && invite.RevokedAt == nil &&
			invite.Uses < invite.MaxUses {
			// The port gives no time. Any time revokes it.
			at := invite.CreatedAt
			invite.RevokedAt = &at
			s.state().Invites[id] = invite
		}
	}
}

func (s *store) fault(method string) error {
	fault, found := s.database.Faults[method]
	if !found {
		return nil
	}

	delete(s.database.Faults, method)

	if fault.Meanwhile != nil {
		s.database.meanwhile = append(s.database.meanwhile, fault.Meanwhile)
	}

	return fault.Err
}

func (s *store) note(call string) { s.database.Calls = append(s.database.Calls, call) }

func (s *store) state() *State { return &s.database.State }

// page is one page of those who are wanted, newest first, and how many there are in all.
func (s *store) page(query ports.PeopleQuery, wanted func(*identity.Person) bool) ([]identity.Person, int) {
	var all []identity.Person

	for id := range s.state().People {
		person := s.state().People[id]
		text := strings.ToLower(person.DisplayName + " " + person.Email.Reveal())

		if wanted(&person) && strings.Contains(text, strings.ToLower(query.Search)) {
			all = append(all, person)
		}
	}

	slices.SortFunc(all, func(a, b identity.Person) int { return newestFirst(&a, b.JoinedAt, b.ID) })

	total := len(all)

	if query.After != nil {
		all = slices.DeleteFunc(all, func(p identity.Person) bool {
			return newestFirst(&p, query.After.JoinedAt, query.After.ID) <= 0
		})
	}

	return all[:min(len(all), query.Limit)], total
}
