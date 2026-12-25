//go:build integration

// cspell:words pronamespace regnamespace

package postgres_test

import (
	"context"
	"log/slog"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/stdlib"
	"github.com/pressly/goose/v3"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/db"
	"github.com/SamPariat/course-flow/apps/api/internal/adapters/outbound/postgres"
	"github.com/SamPariat/course-flow/apps/api/internal/platform/logging"
)

func migrator(t *testing.T, url logging.Secret) *postgres.Migrator {
	t.Helper()

	logger := slog.New(slog.DiscardHandler)
	database, err := postgres.Open(t.Context(), url, postgres.Limits{MaxConnections: 4}, logger)
	require.NoError(t, err)
	t.Cleanup(database.Close)

	return postgres.NewMigrator(database, documents(t), logger)
}

func direct(t *testing.T, url logging.Secret) *pgx.Conn {
	t.Helper()

	connection, err := pgx.Connect(t.Context(), url.Reveal())
	require.NoError(t, err)
	t.Cleanup(func() { assert.NoError(t, connection.Close(context.WithoutCancel(t.Context()))) })

	return connection
}

// The second migration meets a table of its own last one's name, near its end. None of it may stay, and once the way
// is clear it runs.
func TestAMigrationThatFailsHalfWayLeavesNothingAndRunsLater(t *testing.T) {
	t.Parallel()

	url := startDatabase(t)
	admin := direct(t, url)
	_, err := admin.Exec(t.Context(), "create schema courseflow; create table courseflow.audit_log (old int)")
	require.NoError(t, err)

	require.Error(t, migrator(t, url).Up(t.Context()))

	var tables, functions, versions int

	require.NoError(t, admin.QueryRow(t.Context(), `select
		(select count(*) from pg_tables where schemaname = 'courseflow'),
		(select count(*) from pg_proc where pronamespace = 'courseflow'::regnamespace),
		(select max(version_id) from courseflow.goose_db_version)`).Scan(&tables, &functions, &versions))
	assert.Equal(t, 2, tables, "the one in the way and the history")
	assert.Zero(t, functions)
	assert.Equal(t, 1, versions)

	_, err = admin.Exec(t.Context(), "drop table courseflow.audit_log")
	require.NoError(t, err)
	require.NoError(t, migrator(t, url).Up(t.Context()))
}

// gooseOn runs migrations both ways, as somebody at this computer would with the goose command.
func gooseOn(t *testing.T, url logging.Secret) *goose.Provider {
	t.Helper()

	config, err := pgx.ParseConfig(url.Reveal())
	require.NoError(t, err)

	connection := stdlib.OpenDB(*config)

	t.Cleanup(func() { assert.NoError(t, connection.Close()) })

	files, err := db.Migrations()
	require.NoError(t, err)

	provider, err := goose.NewProvider(goose.DialectPostgres, connection, files,
		goose.WithTableName("courseflow.goose_db_version"),
		goose.WithGoMigrations(postgres.GoMigrations(documents(t))...))
	require.NoError(t, err)

	return provider
}

func TestTheAccountsGoDownAndUpAgainWithPeopleInThem(t *testing.T) {
	t.Parallel()

	world := newWorld(t)
	world.owner(t, "owner@example.com")

	url := logging.NewSecret(world.admin.Config().ConnString())
	provider := gooseOn(t, url)

	_, err := provider.DownTo(t.Context(), 1)
	require.NoError(t, err)
	_, err = provider.Up(t.Context())
	require.NoError(t, err)
	assert.Zero(t, world.count(t, "select count(*) from courseflow.users"))
	assert.Equal(t, 11, world.count(t, "select count(*) from courseflow.catalog_courses"))
}

// Roles and who is in them belong to the whole server, and whoever grants one holds it until they commit. A migration
// that has nothing to grant must not wait for that: many databases are migrated on one server at once by the tests.
func TestAMigrationDoesNotWaitForTheRolesThatAnotherDatabaseHolds(t *testing.T) {
	t.Parallel()

	elsewhere := direct(t, shared.Database(t))
	holding, err := elsewhere.Begin(t.Context())
	require.NoError(t, err)
	t.Cleanup(func() { assert.NoError(t, holding.Rollback(context.WithoutCancel(t.Context()))) })

	_, err = holding.Exec(t.Context(), "grant courseflow_app, courseflow_auth to current_user with set true")
	require.NoError(t, err)

	require.NoError(t, migrator(t, shared.Empty(t)).Up(t.Context()))
}
