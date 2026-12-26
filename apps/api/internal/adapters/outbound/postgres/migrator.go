package postgres

import (
	"context"
	"database/sql"
	"fmt"
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/stdlib"
	"github.com/pressly/goose/v3"
	"github.com/pressly/goose/v3/lock"

	"github.com/SamPariat/course-flow/apps/api/db"
	"github.com/SamPariat/course-flow/apps/api/internal/platform/logging"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

const (
	// historyTable names its schema, because PostgreSQL would otherwise pick one by the user's name and might pick
	// another next time.
	historyTable = "courseflow.goose_db_version"

	// schemaLock is an arbitrary number that only this step uses.
	schemaLock = 7_203_114_250
)

// Migrator brings the database up to date.
type Migrator struct {
	database *Database
	received ports.ReceivedSyllabi
	logger   *slog.Logger
}

// NewMigrator returns a migrator for the database, which loads the received syllabi into it.
func NewMigrator(database *Database, received ports.ReceivedSyllabi, logger *slog.Logger) *Migrator {
	return &Migrator{database: database, received: received, logger: logger}
}

// Up applies every migration that has not run yet. A database lock makes sure two starting copies of the API never
// migrate at the same time.
func (m *Migrator) Up(ctx context.Context) error {
	if err := m.prepareSchema(ctx); err != nil {
		return err
	}

	connection := stdlib.OpenDBFromPool(m.database.pool)
	defer func() {
		if closeErr := connection.Close(); closeErr != nil {
			m.logger.LogAttrs(
				ctx,
				slog.LevelWarn,
				"migration connection not closed",
				slog.Any(logging.KeyError, closeErr),
			)
		}
	}()

	provider, err := newProvider(connection, m.received)
	if err != nil {
		return err
	}

	results, err := provider.Up(ctx)
	if err != nil {
		return fmt.Errorf("apply migrations: %w", err)
	}

	for _, result := range results {
		m.logger.LogAttrs(ctx, slog.LevelInfo, "migration applied",
			slog.Int64("version", result.Source.Version),
			logging.Milliseconds(logging.KeyDurationMS, result.Duration.Round(time.Microsecond)))
	}

	return nil
}

// prepareSchema makes the schema that holds the history of migrations. "If not exists" is not enough on its own: two
// copies that start together can both find it missing.
func (m *Migrator) prepareSchema(ctx context.Context) error {
	err := pgx.BeginFunc(ctx, m.database.pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, "select pg_advisory_xact_lock($1)", schemaLock); err != nil {
			return fmt.Errorf("lock: %w", err)
		}

		if _, err := tx.Exec(ctx, "create schema if not exists courseflow"); err != nil {
			return fmt.Errorf("create: %w", err)
		}

		return nil
	})
	if err != nil {
		return fmt.Errorf("prepare schema: %w", err)
	}

	return nil
}

func newProvider(connection *sql.DB, received ports.ReceivedSyllabi) (*goose.Provider, error) {
	files, err := db.Migrations()
	if err != nil {
		return nil, fmt.Errorf("read migrations: %w", err)
	}

	locker, err := lock.NewPostgresSessionLocker()
	if err != nil {
		return nil, fmt.Errorf("prepare migration lock: %w", err)
	}

	provider, err := goose.NewProvider(goose.DialectPostgres, connection, files,
		goose.WithSessionLocker(locker), goose.WithTableName(historyTable),
		goose.WithGoMigrations(GoMigrations(received)...))
	if err != nil {
		return nil, fmt.Errorf("prepare migrations: %w", err)
	}

	return provider, nil
}
