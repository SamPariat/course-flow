//go:build integration

// cspell:words postgrestest gochecknoglobals

package postgres_test

import (
	"bytes"
	"context"
	"errors"
	"log/slog"
	"sync"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"github.com/testcontainers/testcontainers-go"
	container "github.com/testcontainers/testcontainers-go/modules/postgres"

	"github.com/SamPariat/course-flow/apps/api/internal/adapters/outbound/postgres"
	"github.com/SamPariat/course-flow/apps/api/internal/adapters/outbound/postgres/postgrestest"
	"github.com/SamPariat/course-flow/apps/api/internal/platform/logging"
)

// shared is the server the tests of this package share. A test that needs a server of its own, such as one with other
// start-up options or nothing migrated, calls startDatabase.
//
//nolint:gochecknoglobals // newWorld takes nothing but the test, and TestMain stops the server.
var shared = postgrestest.NewServer()

func TestMain(m *testing.M) {
	m.Run()

	if err := errors.Join(shared.Close(), hosted.Close()); err != nil {
		panic(err)
	}
}

// migrations is how many files db/migrations holds.
const migrations = 4

func startDatabase(t *testing.T, options ...testcontainers.ContainerCustomizer) logging.Secret {
	t.Helper()

	server, err := container.Run(t.Context(), postgrestest.Image, append(options, container.BasicWaitStrategies())...)
	testcontainers.CleanupContainer(t, server)
	require.NoError(t, err)

	return logging.NewSecret(server.MustConnectionString(t.Context(), "sslmode=disable"))
}

func TestMigrationsRunOnceWhenTwoCopiesStartTogether(t *testing.T) {
	t.Parallel()

	url := startDatabase(t)

	var (
		out   safeBuffer
		group sync.WaitGroup
	)

	logger := logging.New(&out, logging.Options{Service: "api", Release: "test", Level: slog.LevelInfo})

	for range 2 {
		group.Go(func() {
			database, err := postgres.Open(t.Context(), url, postgres.Limits{MaxConnections: 4}, logger)
			if err != nil {
				t.Errorf("open: %v", err)

				return
			}
			defer database.Close()

			assert.NoError(t, errors.Join(
				postgres.NewMigrator(database, documents(t), logger).Up(t.Context()),
				database.Check(t.Context()),
			))
		})
	}

	group.Wait()
	assert.Equal(t, migrations, bytes.Count(out.Bytes(), []byte(`"migration applied"`)))
	assert.NotContains(t, string(out.Bytes()), "create schema", "SQL is never logged")
}

// PostgreSQL looks in the schema named after the user first. Locally that is `courseflow`, which the first migration
// creates, so the history must not move there halfway.
func TestMigrationsAreNotRunAgainAfterARestart(t *testing.T) {
	t.Parallel()

	url := startDatabase(t, container.WithUsername("courseflow"))

	var out safeBuffer

	logger := logging.New(&out, logging.Options{Service: "api", Release: "test", Level: slog.LevelInfo})

	for range 2 {
		database, err := postgres.Open(t.Context(), url, postgres.Limits{MaxConnections: 4}, logger)
		require.NoError(t, err)
		require.NoError(t, postgres.NewMigrator(database, documents(t), logger).Up(t.Context()))
		database.Close()
	}

	assert.Equal(t, migrations, bytes.Count(out.Bytes(), []byte(`"migration applied"`)))

	connection, err := pgx.Connect(t.Context(), url.Reveal())
	require.NoError(t, err)
	t.Cleanup(func() { assert.NoError(t, connection.Close(context.WithoutCancel(t.Context()))) })

	var public int
	require.NoError(t, connection.QueryRow(
		t.Context(), "select count(*) from pg_tables where schemaname = 'public'").Scan(&public))
	assert.Zero(t, public, "Supabase publishes the public schema, so nothing may be in it")
}

func TestDatabaseThatIsNotThere(t *testing.T) {
	t.Parallel()

	logger := slog.New(slog.DiscardHandler)
	url := logging.NewSecret("postgres://owner:canary-password@127.0.0.1:1/db")

	database, err := postgres.Open(t.Context(), url, postgres.Limits{MaxConnections: 1}, logger)
	require.NoError(t, err, "opening does not connect, so the API can start first")
	t.Cleanup(database.Close)

	err = database.Check(t.Context())
	require.Error(t, err)
	assert.NotContains(t, err.Error(), "canary-password")
}

type safeBuffer struct {
	mu     sync.Mutex
	buffer bytes.Buffer
}

func (b *safeBuffer) Write(data []byte) (int, error) {
	b.mu.Lock()
	defer b.mu.Unlock()

	return b.buffer.Write(data)
}

func (b *safeBuffer) Bytes() []byte {
	b.mu.Lock()
	defer b.mu.Unlock()

	return bytes.Clone(b.buffer.Bytes())
}
