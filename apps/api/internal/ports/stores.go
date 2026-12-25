package ports

import (
	"context"
	"time"
	"uuid"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/feature"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
)

// AppDatabase runs work as a signed-in person, in one transaction. PostgreSQL then shows and changes only the rows
// that person may reach, whatever the queries say.
type AppDatabase interface {
	As(ctx context.Context, viewer access.Viewer, work func(ctx context.Context, store AppStore) error) error
}

// AuthDatabase runs work for somebody who is not signed in yet, in one transaction, with a role that reaches only
// the tables that signing in needs.
type AuthDatabase interface {
	Run(ctx context.Context, work func(ctx context.Context, store AuthStore) error) error
}

// ViewerStore holds on to who is asking.
type ViewerStore interface {
	// HoldSignedIn takes the viewer's own row and then looks at their session again. It answers ErrNotFound when the
	// session has ended, and holds off whoever would end it until the work is done.
	HoldSignedIn(ctx context.Context) error
}

// AppStore is everything a signed-in person's use cases can reach.
type AppStore interface {
	ViewerStore
	PersonStore
	InviteStore
	FlagStore
	CourseStore
	AuditStore
}

// PeopleQuery chooses a page of people.
type PeopleQuery struct {
	Search string
	Limit  int
	// After is the last person of the page before.
	After *PeopleCursor
}

// PeopleCursor marks a place in the list, which is sorted by when people joined, newest first.
type PeopleCursor struct {
	JoinedAt time.Time
	ID       uuid.UUID
}

// PersonStore keeps accounts.
type PersonStore interface {
	FindPerson(ctx context.Context, id uuid.UUID) (identity.Person, error)
	// FindPeople leaves out ids that nobody has.
	FindPeople(ctx context.Context, ids []uuid.UUID) ([]identity.Person, error)
	ListPeople(ctx context.Context, query PeopleQuery) (people []identity.Person, total int, err error)
	// JoinedEmails returns which of the addresses already have an account.
	JoinedEmails(ctx context.Context, emails []identity.Email) ([]identity.Email, error)
	UpdateProfile(ctx context.Context, id uuid.UUID, change identity.Profile) error
	// SetStatus answers ErrConflict when no owner who can sign in would be left, also when two are suspended at
	// once.
	SetStatus(ctx context.Context, id uuid.UUID, status identity.Status) error
	// RemovePerson deletes the account with everything it has, and revokes open personal invites for its address.
	// What the person did stays in the audit log. It answers ErrConflict when no owner who can sign in would be
	// left, also when two are removed at once. For invites it has the exception that EndSessions has.
	RemovePerson(ctx context.Context, id uuid.UUID) error
	// EndSessions signs a person out everywhere and drops every open way back in without their password: device
	// links, sign-in links, and personal invites for their address. Somebody signing in at the same moment is
	// signed out too, or has not begun. The sign-in links they made for others are dropped as well. Somebody whose
	// address is not confirmed and who does this to themselves leaves the invites open: they are for whoever the
	// address belongs to.
	EndSessions(ctx context.Context, id uuid.UUID) error
	// SaveDeviceLink ends the person's earlier codes. It answers ErrNotFound when the viewer's session has ended,
	// looked at under the person's lock.
	SaveDeviceLink(ctx context.Context, link identity.DeviceLink, hash identity.SecretHash) error
}

// InviteStore keeps invites.
type InviteStore interface {
	// SaveInvite also revokes an open personal invite for the same address, or an open sign-in link of the same
	// person. It answers ErrNotFound when the viewer's own session has ended, looked at under their lock.
	SaveInvite(ctx context.Context, invite identity.Invite, hash identity.SecretHash) error
	// HoldInvitees is called before several personal invites are saved in one transaction. It takes, in one order,
	// what saving them takes, so that two such lists, or a list and the removal of who made the older invites, cannot
	// wait for each other. It answers ErrNotFound when the viewer's own session has ended.
	HoldInvitees(ctx context.Context, emails []identity.Email) error
	// ListInvites leaves out sign-in links. Every open one comes first, then the newest of the others. Only the
	// others are limited.
	ListInvites(ctx context.Context, now time.Time, mostClosed int) ([]identity.Invite, error)
	RevokeInvite(ctx context.Context, id uuid.UUID, now time.Time) (identity.Invite, error)
}

// FlagStore keeps the switches. A flag that was never changed has no row.
type FlagStore interface {
	ListFlags(ctx context.Context) ([]feature.Flag, error)
	SetFlag(ctx context.Context, name feature.Name, enabled bool, now time.Time) error
	// AddFlag gives a flag without a row its default. A flag that has a row stays as it is, also when that row is
	// being written at the same moment.
	AddFlag(ctx context.Context, name feature.Name, enabled bool, now time.Time) error
	// SetFlagException answers ErrNotFound for a flag without a row.
	SetFlagException(ctx context.Context, name feature.Name, person uuid.UUID, enabled bool, now time.Time) error
	RemoveFlagException(ctx context.Context, name feature.Name, person uuid.UUID, now time.Time) error
}

// CourseStore reads the shared courses.
type CourseStore interface {
	// ListCourses returns those the person may see, in the catalogue's order.
	ListCourses(ctx context.Context) ([]access.Course, error)
}

// AuditEntry is one thing an owner or editor did. It holds ids, never names or addresses.
type AuditEntry struct {
	Action string
	// Target is the id of what was changed.
	Target string
	// Details are fixed words and numbers, such as a flag's name.
	Details map[string]string
}

// AuditStore keeps the audit log. It is written in the same transaction as the change, and can only be added to.
type AuditStore interface {
	AddAudit(ctx context.Context, entry AuditEntry) error
}

// AuthStore is everything that signing in needs.
type AuthStore interface {
	SessionStore
	LinkStore
	PasswordStore
	AccountStore
}

// SessionStore keeps signed-in browsers.
type SessionStore interface {
	// FindSession answers ErrNotFound for a session that ended and for a suspended person.
	FindSession(ctx context.Context, hash identity.SecretHash, now time.Time) (identity.Session, access.Viewer, error)
	// MakeRoomForSession is called before a session is saved, in the same transaction. It holds the person, and deletes
	// their sessions that have run out by now, the replaced one if it is theirs, and then those used longest ago until
	// at most keep are left. No replaced session is the zero hash. When a session that had not run out ends here, open
	// device codes end as EndSession says.
	MakeRoomForSession(
		ctx context.Context,
		person uuid.UUID,
		replaced identity.SecretHash,
		keep int,
		now time.Time,
	) error
	// SaveSession starts a session and notes that the person was here.
	SaveSession(ctx context.Context, session identity.Session, hash identity.SecretHash) error
	// RenewSession sets when it was last used and when it ends. It answers ErrNotFound when the session ended
	// meanwhile.
	RenewSession(ctx context.Context, id uuid.UUID, usedAt, expiresAt time.Time) error
	// EndSession also ends the person's open device codes: one of them may still be on the screen that is left behind.
	EndSession(ctx context.Context, hash identity.SecretHash) error
	// RequireSession answers ErrNotFound when that session of the person has ended. Ask after the person's row is
	// held, so that signing out cannot come in between.
	RequireSession(ctx context.Context, person, session uuid.UUID) error
}

// LinkStore reads and spends the links that let somebody in.
type LinkStore interface {
	// FindInvite reads an invite without using it, whatever its state.
	FindInvite(ctx context.Context, hash identity.SecretHash) (identity.Invite, error)
	// UseInvite takes one use. It answers ErrConflict when none is left, it expired or it was revoked, and holds
	// when many people use the last one at once.
	UseInvite(ctx context.Context, id uuid.UUID, now time.Time) error
	// UseDeviceLink spends the link and returns whose it is. ErrNotFound when it is unknown, spent or too old.
	UseDeviceLink(ctx context.Context, hash identity.SecretHash, now time.Time) (uuid.UUID, error)
}

// PasswordStore keeps the hashes of passwords. Only the role that signs people in can read them.
type PasswordStore interface {
	// FindPassword answers ErrNotFound for somebody without a password.
	FindPassword(ctx context.Context, person uuid.UUID) (identity.PasswordHash, error)
	// SavePassword sets it, or replaces the one there was. Hold the person first.
	SavePassword(ctx context.Context, person uuid.UUID, hash identity.PasswordHash, now time.Time) error
	// EndOtherWaysIn does what PersonStore.EndSessions does, except that one session stays. The nil id keeps none.
	// It is always the person's own doing, and belongs to every change of a password.
	EndOtherWaysIn(ctx context.Context, person, except uuid.UUID, now time.Time) error
}

// AccountStore finds and makes accounts for somebody who is not signed in yet. Each Find method for a person holds
// that person until the transaction ends: suspending them or signing them out waits for it, and it waits for them.
type AccountStore interface {
	FindAccount(ctx context.Context, id uuid.UUID) (identity.Person, error)
	FindAccountByEmail(ctx context.Context, email identity.Email) (identity.Person, error)
	// FindFirstOwner returns the owner who joined first.
	FindFirstOwner(ctx context.Context) (identity.Person, error)
	// CreatePerson answers ErrConflict when the address is taken, and for an owner when there is one already, also when
	// two are made at once.
	CreatePerson(ctx context.Context, person identity.Person, password identity.PasswordHash) error
	// ConfirmEmail notes that the owner vouches for the address, and sets the name. It is for an account that somebody
	// made with a class link, when the owner's own invite for that address is used.
	ConfirmEmail(ctx context.Context, person uuid.UUID, displayName string) error
	// GiveCourses makes the person a student of the courses. Courses they already have stay as they are.
	GiveCourses(ctx context.Context, person uuid.UUID, courseIDs []string) error
	// FindFlag reads one switch for somebody who has no account yet.
	FindFlag(ctx context.Context, name feature.Name) (feature.Flag, error)
	AddAuthAudit(ctx context.Context, person uuid.UUID, entry AuditEntry) error
}

// Attempts limits how often something that is short enough to guess can be tried. Each kind is counted apart: neither
// uses up or gives back the other's tries. The count outlives a restart, and is not undone when the sign-in's
// transaction is.
type Attempts interface {
	// Take uses up one try before the guess is looked at. The key is whom the kind counts for: a caller, an e-mail
	// address or both. It is kept as a hash. The answer is false when none is left, and wait then says how long until
	// the oldest try stops counting. When a try taken a moment ago may yet be given back, it first waits a few seconds
	// for it, or until ctx ends. Many at once cannot take more than there are.
	Take(
		ctx context.Context, kind identity.GuessedCode, key string, now time.Time,
	) (taken bool, wait time.Duration, err error)
	// GiveBack returns the try of a guess that was right, or that was never compared.
	GiveBack(ctx context.Context, kind identity.GuessedCode, key string) error
}
