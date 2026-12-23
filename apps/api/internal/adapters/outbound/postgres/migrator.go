package postgres

import (
	"context"
	"fmt"
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5/stdlib"
	"github.com/pressly/goose/v3"
	"github.com/pressly/goose/v3/lock"

	"github.com/SamPariat/course-flow/apps/api/db"
	"github.com/SamPariat/course-flow/apps/api/internal/platform/logging"
)

// Migrator brings the database up to date.
type Migrator struct {
	database *Database
	logger   *slog.Logger
}

// NewMigrator returns a migrator for the database.
func NewMigrator(database *Database, logger *slog.Logger) *Migrator {
	return &Migrator{database: database, logger: logger}
}

// Up applies every migration that has not run yet. A database lock makes sure two starting copies of the API never
// migrate at the same time.
func (m *Migrator) Up(ctx context.Context) error {
	files, err := db.Migrations()
	if err != nil {
		return fmt.Errorf("read migrations: %w", err)
	}

	locker, err := lock.NewPostgresSessionLocker()
	if err != nil {
		return fmt.Errorf("prepare migration lock: %w", err)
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

	provider, err := goose.NewProvider(goose.DialectPostgres, connection, files, goose.WithSessionLocker(locker))
	if err != nil {
		return fmt.Errorf("prepare migrations: %w", err)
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
