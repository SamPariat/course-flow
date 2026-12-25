//go:build integration

package postgres_test

import (
	"context"
	"crypto/sha256"
	"log/slog"
	"strconv"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/adapters/outbound/postgres"
	"github.com/SamPariat/course-flow/apps/api/internal/adapters/outbound/received"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/platform/logging"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

var (
	_ ports.AppDatabase  = (*postgres.AppDatabase)(nil)
	_ ports.AuthDatabase = (*postgres.AuthDatabase)(nil)
	_ ports.Attempts     = (*postgres.Attempts)(nil)
)

// world is a migrated database, the stores on it, and a connection that row level security does not limit.
type world struct {
	database *postgres.Database
	app      *postgres.AppDatabase
	auth     *postgres.AuthDatabase
	attempts *postgres.Attempts
	admin    *pgx.Conn
	now      time.Time
}

func newWorld(t *testing.T) *world {
	t.Helper()

	url := shared.Database(t)

	return openWorld(t, url, url)
}

// documents are the received syllabi, as the API loads them.
func documents(t *testing.T) *received.Library {
	t.Helper()

	library, err := received.New()
	require.NoError(t, err)

	return library
}

// openWorld migrates and opens the stores as the API would, and looks behind them as admin.
func openWorld(t *testing.T, apiURL, adminURL logging.Secret) *world {
	t.Helper()

	logger := slog.New(slog.DiscardHandler)

	database, err := postgres.Open(t.Context(), apiURL, postgres.Limits{MaxConnections: 8}, logger)
	require.NoError(t, err)
	t.Cleanup(database.Close)
	require.NoError(t, postgres.NewMigrator(database, documents(t), logger).Up(t.Context()))

	admin, err := pgx.Connect(t.Context(), adminURL.Reveal())
	require.NoError(t, err)
	t.Cleanup(func() { assert.NoError(t, admin.Close(context.WithoutCancel(t.Context()))) })

	return &world{
		database: database,
		app:      postgres.NewAppDatabase(database, time.Now),
		auth:     postgres.NewAuthDatabase(database),
		attempts: postgres.NewAttempts(database),
		admin:    admin,
		now:      time.Date(2026, time.December, 23, 10, 0, 0, 0, time.UTC),
	}
}

func (db *world) exec(t *testing.T, sql string, args ...any) {
	t.Helper()

	_, err := db.admin.Exec(t.Context(), sql, args...)
	require.NoError(t, err)
}

func (db *world) count(t *testing.T, sql string, args ...any) int {
	t.Helper()

	var found int

	require.NoError(t, db.admin.QueryRow(t.Context(), sql, args...).Scan(&found))

	return found
}

func hashOf(secret string) identity.SecretHash {
	return identity.SecretHash(sha256.Sum256([]byte(secret)))
}

func address(t *testing.T, text string) identity.Email {
	t.Helper()

	email, err := identity.ParseEmail(text)
	require.NoError(t, err)

	return email
}

func (db *world) run(t *testing.T, work func(ctx context.Context, store ports.AuthStore) error) error {
	t.Helper()

	return db.auth.Run(t.Context(), work)
}

//nolint:gocritic // Tests pass people by value, as the port does.
func (db *world) as(
	t *testing.T,
	person identity.Person,
	work func(ctx context.Context, store ports.AppStore) error,
) error {
	t.Helper()

	viewer := access.Viewer{ID: person.ID, SessionID: browserOf(person.ID), Role: person.Role, Courses: nil}

	return db.app.As(t.Context(), viewer, work)
}

// student makes an account the way signing in does.
func (db *world) student(t *testing.T, mail string) identity.Person {
	t.Helper()

	person := db.newPerson(t, mail, identity.RoleStudent)
	require.NoError(t, db.run(t, func(ctx context.Context, store ports.AuthStore) error {
		return store.CreatePerson(ctx, person, storedHash(mail))
	}))

	db.signIn(t, person.ID)

	return person
}

// browserOf is the id of the browser that every account of a test is signed in with from the start.
func browserOf(person uuid.UUID) uuid.UUID {
	person[0] ^= 0xb0

	return person
}

// signIn goes through signing in itself: the tables' owner does not pass row level security.
func (db *world) signIn(t *testing.T, person uuid.UUID) {
	t.Helper()

	session := identity.Session{
		ID: browserOf(person), PersonID: person, CreatedAt: time.Now(), LastUsedAt: time.Now(),
		ExpiresAt: time.Now().Add(24 * time.Hour),
	}

	require.NoError(t, db.run(t, func(ctx context.Context, store ports.AuthStore) error {
		return store.SaveSession(ctx, session, hashOf("browser "+person.String()))
	}))
}

// owner makes an owner. The first is made the way signing in does it, and later ones as a promotion would.
func (db *world) owner(t *testing.T, mail string) identity.Person {
	t.Helper()

	if db.count(t, "select count(*) from courseflow.users where role = 'owner'") > 0 {
		person := db.student(t, mail)
		person.Role = identity.RoleOwner
		db.exec(t, "update courseflow.users set role = 'owner' where id = $1", person.ID.String())

		return person
	}

	person := db.newPerson(t, mail, identity.RoleOwner)
	require.NoError(t, db.run(t, func(ctx context.Context, store ports.AuthStore) error {
		return store.CreatePerson(ctx, person, storedHash(mail))
	}))
	db.signIn(t, person.ID)

	return person
}

func (db *world) newPerson(t *testing.T, mail string, role identity.Role) identity.Person {
	t.Helper()

	return identity.Person{
		ID:          uuid.New(),
		Email:       address(t, mail),
		DisplayName: "Person " + mail,
		Role:        role,
		Status:      identity.StatusActive,
		TimeZone:    "Asia/Kolkata",
		DayEndsHour: 4,
		// As the owner's invite would leave it.
		EmailConfirmed: true,
		JoinedAt:       db.now,
	}
}

func (db *world) invite(kind identity.InviteKind) identity.Invite {
	return identity.Invite{
		ID:        uuid.New(),
		Kind:      kind,
		Label:     "Batch",
		CourseIDs: []string{"os_full"},
		MaxUses:   1,
		CreatedAt: db.now,
		ExpiresAt: db.now.Add(24 * time.Hour),
	}
}

// storedHash is what a password of this name is kept as. The stores never look inside it.
func storedHash(name string) identity.PasswordHash {
	return identity.NewPasswordHash("$argon2id$stored-of-" + name)
}

func portOf(port uint16) string { return strconv.Itoa(int(port)) }
