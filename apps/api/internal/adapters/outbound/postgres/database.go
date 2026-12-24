// Package postgres is the API's database adapter.
package postgres

import (
	"context"
	"fmt"
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5"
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
	// No prepared statements are left on the server, so the pool works behind a pooler that hands each transaction to
	// another connection. Only what a query takes and returns is remembered, and that here.
	config.ConnConfig.DefaultQueryExecMode = pgx.QueryExecModeCacheDescribe
	config.ConnConfig.Tracer = &queryTracer{logger: logger, now: time.Now}

	pool, err := pgxpool.NewWithConfig(ctx, config)
	if err != nil {
		return nil, fmt.Errorf("prepare connection pool: %w", err)
	}

	return &Database{pool: pool}, nil
}

// closeWithin is how long Close waits for connections that are still in use.
const closeWithin = 2 * time.Second

// Close closes every connection. It waits a moment for those in use, and then leaves them to end with the program.
func (d *Database) Close() {
	closed := make(chan struct{})

	go func() {
		d.pool.Close()
		close(closed)
	}()

	select {
	case <-closed:
	case <-time.After(closeWithin):
	}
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
