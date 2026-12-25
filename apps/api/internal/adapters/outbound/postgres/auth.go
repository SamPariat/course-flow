package postgres

import (
	"context"
	"errors"
	"fmt"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/SamPariat/course-flow/apps/api/internal/adapters/outbound/postgres/queries"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/feature"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// AuthDatabase implements ports.AuthDatabase.
type AuthDatabase struct {
	database *Database
}

// NewAuthDatabase returns the database of people who are signing in.
func NewAuthDatabase(database *Database) *AuthDatabase {
	return &AuthDatabase{database: database}
}

// Run implements ports.AuthDatabase.
func (a *AuthDatabase) Run(ctx context.Context, work func(ctx context.Context, store ports.AuthStore) error) error {
	return a.database.inTransaction(ctx, takeAuthRole, func(q *queries.Queries) error {
		return work(ctx, &authStore{q: q})
	})
}

func takeAuthRole(ctx context.Context, tx pgx.Tx) error {
	if _, err := tx.Exec(ctx, asAuth); err != nil {
		return fmt.Errorf("set role: %w", err)
	}

	return nil
}

type authStore struct {
	q *queries.Queries
}

func (s *authStore) FindSession(
	ctx context.Context,
	hash identity.SecretHash,
	now time.Time,
) (identity.Session, access.Viewer, error) {
	row, err := s.q.FindSession(ctx, queries.FindSessionParams{TokenHash: hash[:], Now: now})
	if err != nil {
		return identity.Session{}, access.Viewer{}, storeError("find session", err)
	}

	courses, err := s.grants(ctx, row.UserID)
	if err != nil {
		return identity.Session{}, access.Viewer{}, err
	}

	session := identity.Session{
		ID:         row.ID,
		PersonID:   row.UserID,
		CreatedAt:  row.CreatedAt.UTC(),
		LastUsedAt: row.LastUsedAt.UTC(),
		ExpiresAt:  row.ExpiresAt.UTC(),
	}

	return session, access.Viewer{
		ID: row.UserID, SessionID: row.ID, Role: identity.Role(row.Role), Courses: courses,
	}, nil
}

// MakeRoomForSession implements ports.SessionStore. The person is held first, so that sign-ins at once take turns.
func (s *authStore) MakeRoomForSession(
	ctx context.Context, person uuid.UUID, replaced identity.SecretHash, keep int, now time.Time,
) error {
	if err := s.q.LockPerson(ctx, person); err != nil {
		return storeError("take the person", err)
	}

	gone := queries.RemoveSessionsInTheWayParams{UserID: person, Now: now, Replaced: replaced[:]}
	if err := s.q.RemoveSessionsInTheWay(ctx, gone); err != nil {
		return storeError("remove sessions", err)
	}

	//nolint:gosec // keep is a small constant of ours.
	rest := queries.KeepLatestSessionsParams{UserID: person, Kept: int32(keep)}

	ended, err := s.q.KeepLatestSessions(ctx, rest)
	if err != nil {
		return storeError("end the oldest sessions", err)
	}

	if ended == 0 {
		return nil
	}

	return s.endDeviceLinks(ctx, person)
}

// SaveSession also notes that the person was here.
//
//nolint:gocritic // The port passes the session by value.
func (s *authStore) SaveSession(ctx context.Context, session identity.Session, hash identity.SecretHash) error {
	err := s.q.NotePersonSeen(ctx, queries.NotePersonSeenParams{SeenAt: session.CreatedAt, ID: session.PersonID})
	if err != nil {
		return storeError("note when they were here", err)
	}

	return done("save session", s.q.SaveSession(ctx, queries.SaveSessionParams{
		ID:         session.ID,
		UserID:     session.PersonID,
		TokenHash:  hash[:],
		CreatedAt:  session.CreatedAt,
		LastUsedAt: session.LastUsedAt,
		ExpiresAt:  session.ExpiresAt,
	}))
}

// RenewSession also notes that the person was here: it happens at most once an hour.
func (s *authStore) RenewSession(ctx context.Context, id uuid.UUID, usedAt, expiresAt time.Time) error {
	if _, err := s.q.NoteSessionPerson(ctx, queries.NoteSessionPersonParams{UsedAt: usedAt, ID: id}); err != nil {
		return storeError("note when they were here", err)
	}

	rows, err := s.q.RenewSession(ctx, queries.RenewSessionParams{UsedAt: usedAt, ExpiresAt: expiresAt, ID: id})

	return changedOne("renew session", rows, err)
}

func (s *authStore) EndSession(ctx context.Context, hash identity.SecretHash) error {
	person, err := s.q.LockPersonOfSession(ctx, hash[:])
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}

	if err != nil {
		return storeError("take the person of a session", err)
	}

	if err := s.q.EndSession(ctx, hash[:]); err != nil {
		return storeError("end session", err)
	}

	return s.endDeviceLinks(ctx, person)
}

func (s *authStore) RequireSession(ctx context.Context, person, session uuid.UUID) error {
	params := queries.FindSessionOfPersonParams{SessionID: session, PersonID: person}

	_, err := s.q.FindSessionOfPerson(ctx, params)
	if err != nil {
		return storeError("find the session", err)
	}

	return nil
}

func (s *authStore) FindInvite(ctx context.Context, hash identity.SecretHash) (identity.Invite, error) {
	row, err := s.q.FindInviteByHash(ctx, hash[:])
	if err != nil {
		return identity.Invite{}, storeError("find invite", err)
	}

	converted := inviteRow(row)

	return toInvite(&converted)
}

func (s *authStore) UseInvite(ctx context.Context, id uuid.UUID, now time.Time) error {
	rows, err := s.q.UseInvite(ctx, queries.UseInviteParams{ID: id, Now: now})
	if err != nil {
		return storeError("use invite", err)
	}

	if rows == 0 {
		return fmt.Errorf("use invite: %w", ports.ErrConflict)
	}

	return nil
}

func (s *authStore) UseDeviceLink(ctx context.Context, hash identity.SecretHash, now time.Time) (uuid.UUID, error) {
	owner := queries.LockPersonOfDeviceLinkParams{CodeHash: hash[:], Now: now}
	if _, err := s.q.LockPersonOfDeviceLink(ctx, owner); err != nil {
		return uuid.Nil(), storeError("take the person of a device link", err)
	}

	person, err := s.q.UseDeviceLink(ctx, queries.UseDeviceLinkParams{CodeHash: hash[:], Now: now})
	if err != nil {
		return uuid.Nil(), storeError("use device link", err)
	}

	return person, nil
}

func (s *authStore) FindAccount(ctx context.Context, id uuid.UUID) (identity.Person, error) {
	found, err := s.q.LockAccount(ctx, id)

	return s.held(ctx, "find account", found, err)
}

func (s *authStore) FindAccountByEmail(ctx context.Context, email identity.Email) (identity.Person, error) {
	found, err := s.q.LockAccountByEmail(ctx, email.Reveal())

	return s.held(ctx, "find account by address", found, err)
}

func (s *authStore) FindFirstOwner(ctx context.Context) (identity.Person, error) {
	found, err := s.q.LockFirstOwner(ctx)

	return s.held(ctx, "find the first owner", found, err)
}

// CreatePerson saves the account and the password together: an account without one could not be got into again.
//
//nolint:gocritic // The port passes the person by value.
func (s *authStore) CreatePerson(ctx context.Context, person identity.Person, password identity.PasswordHash) error {
	err := s.q.CreatePerson(ctx, queries.CreatePersonParams{
		ID:             person.ID,
		Email:          person.Email.Reveal(),
		DisplayName:    person.DisplayName,
		Role:           string(person.Role),
		Status:         string(person.Status),
		TimeZone:       person.TimeZone,
		DayEndsHour:    hour(person.DayEndsHour),
		EmailConfirmed: person.EmailConfirmed,
		CreatedAt:      person.JoinedAt,
	})
	if err != nil {
		return storeError("create person", err)
	}

	return s.SavePassword(ctx, person.ID, password, person.JoinedAt)
}

func (s *authStore) FindPassword(ctx context.Context, person uuid.UUID) (identity.PasswordHash, error) {
	hash, err := s.q.FindPassword(ctx, person)
	if err != nil {
		return identity.PasswordHash{}, storeError("find password", err)
	}

	return identity.NewPasswordHash(hash), nil
}

func (s *authStore) SavePassword(
	ctx context.Context, person uuid.UUID, hash identity.PasswordHash, now time.Time,
) error {
	params := queries.SavePasswordParams{UserID: person, Hash: hash.Reveal(), UpdatedAt: now}

	return done("save password", s.q.SavePassword(ctx, params))
}

// EndOtherWaysIn takes the person and then their invites, the order that ending somebody's sessions takes them in. It
// leaves out the lock over the owners, which comes before any person: the use cases hold the person by now, and nothing
// here can leave the site without an owner.
func (s *authStore) EndOtherWaysIn(ctx context.Context, person, except uuid.UUID, now time.Time) error {
	if err := s.q.LockPerson(ctx, person); err != nil {
		return storeError("take the person", err)
	}

	// Whatever brought them here, a password is being set by or for the person themselves.
	if err := dropWaysBack(ctx, s.q, person, true, now); err != nil {
		return err
	}

	params := queries.EndOtherSessionsOfPersonParams{PersonID: person, Kept: except}

	return done("end the other sessions", s.q.EndOtherSessionsOfPerson(ctx, params))
}

func (s *authStore) ConfirmEmail(ctx context.Context, person uuid.UUID, displayName string) error {
	rows, err := s.q.ConfirmEmail(ctx, queries.ConfirmEmailParams{DisplayName: displayName, ID: person})

	return changedOne("confirm the address", rows, err)
}

func (s *authStore) GiveCourses(ctx context.Context, person uuid.UUID, courseIDs []string) error {
	params := queries.GiveCoursesParams{UserID: person, CourseIds: courseIDs}

	return done("give courses", s.q.GiveCourses(ctx, params))
}

// FindFlag answers ErrNotFound for a flag that nobody has switched.
func (s *authStore) FindFlag(ctx context.Context, name feature.Name) (feature.Flag, error) {
	row, err := s.q.FindFlag(ctx, string(name))
	if err != nil {
		return feature.Flag{}, storeError("find flag", err)
	}

	return feature.Flag{
		Name:       name,
		Enabled:    row.Enabled,
		Exceptions: map[uuid.UUID]bool{},
		UpdatedAt:  utc(&row.UpdatedAt),
	}, nil
}

func (s *authStore) AddAuthAudit(ctx context.Context, person uuid.UUID, entry ports.AuditEntry) error {
	params, err := auditParams(person, entry)
	if err != nil {
		return err
	}

	return done("add to the audit log", s.q.AddAudit(ctx, params))
}

// endDeviceLinks goes with every session that is ended: whoever had it may have left a code on the screen. The table
// does not say which session made a code, so all of the person's go.
func (s *authStore) endDeviceLinks(ctx context.Context, person uuid.UUID) error {
	return done("end device links", s.q.EndDeviceLinksOfPerson(ctx, person))
}

// held reads a person who was just locked. A statement of its own, so that it sees what was committed while the lock
// was waited for.
//
// It is read also when nobody was there to lock: an address without an account has to cost the same round trips as one
// with it.
func (s *authStore) held(ctx context.Context, doing string, id uuid.UUID, locking error) (identity.Person, error) {
	if locking != nil && !errors.Is(locking, pgx.ErrNoRows) {
		return identity.Person{}, storeError(doing, locking)
	}

	row, err := s.q.FindAccount(ctx, id)
	// Nobody was there to lock, and the read says nothing new. A read that failed by itself is what went wrong.
	if locking != nil && (err == nil || errors.Is(err, pgx.ErrNoRows)) {
		err = locking
	}

	if err != nil {
		return identity.Person{}, storeError(doing, err)
	}

	converted := personRow(row)

	return toPerson(&converted)
}

// grants reads what a person was given, course by course.
func (s *authStore) grants(ctx context.Context, person uuid.UUID) (map[string]access.CourseGrant, error) {
	memberships, err := s.q.ListMemberships(ctx, person)
	if err != nil {
		return nil, storeError("list memberships", err)
	}

	editorships, err := s.q.ListEditorships(ctx, person)
	if err != nil {
		return nil, storeError("list editorships", err)
	}

	courses := make(map[string]access.CourseGrant, len(memberships)+len(editorships))
	for _, id := range memberships {
		courses[id] = access.CourseGrant{Student: true, Material: false, Tests: false, Grades: false}
	}

	for _, row := range editorships {
		grant := courses[row.CourseID]
		grant.Material, grant.Tests, grant.Grades = row.Material, row.Tests, row.Grades
		courses[row.CourseID] = grant
	}

	return courses, nil
}
