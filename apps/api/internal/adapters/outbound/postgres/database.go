// Package postgres is the API's database adapter.
package postgres

import (
	"context"
	"fmt"
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/SamPariat/course-flow/apps/api/internal/platform/logging"
)

// Limits sizes the connection pool.
type Limits struct {
	MaxConnections int32
}

// Database owns the connection pool.
type Database struct {
	pool *pgxpool.Pool
}

// Open prepares the pool. It connects when first used, so the API can start while the database is still waking up.
func Open(ctx context.Context, url logging.Secret, limits Limits, logger *slog.Logger) (*Database, error) {
	config, err := pgxpool.ParseConfig(url.Reveal())
	if err != nil {
		// The original error can repeat the connection string, password included.
		return nil, errBadURL
	}

	config.MaxConns = limits.MaxConnections
	config.ConnConfig.Tracer = &queryTracer{logger: logger, now: time.Now}

	pool, err := pgxpool.NewWithConfig(ctx, config)
	if err != nil {
		return nil, fmt.Errorf("prepare connection pool: %w", err)
	}

	return &Database{pool: pool}, nil
}

// Close waits for queries to finish and closes every connection.
func (d *Database) Close() {
	d.pool.Close()
}

// Name implements ports.HealthProbe.
func (*Database) Name() string {
	return "database"
}

// Check implements ports.HealthProbe.
func (d *Database) Check(ctx context.Context) error {
	if err := d.pool.Ping(ctx); err != nil {
		return fmt.Errorf("ping: %w", err)
	}

	return nil
}
