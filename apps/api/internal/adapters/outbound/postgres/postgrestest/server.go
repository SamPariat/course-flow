//go:build integration

// cspell:words postgrestest

// Package postgrestest gives each test a migrated database of its own on one PostgreSQL server for the whole test
// package. Starting a server for every test made so many containers that a busy computer timed one out.
package postgrestest

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/url"
	"strconv"
	"sync"
	"sync/atomic"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
	"github.com/testcontainers/testcontainers-go"
	container "github.com/testcontainers/testcontainers-go/modules/postgres"

	"github.com/SamPariat/course-flow/apps/api/internal/adapters/outbound/postgres"
	"github.com/SamPariat/course-flow/apps/api/internal/adapters/outbound/received"
	"github.com/SamPariat/course-flow/apps/api/internal/platform/logging"
)

// Image is the version Supabase runs. Keep it in step with compose.yaml.
const Image = "postgres:17.12-alpine3.24"

const (
	template = "migrated"
	// The migrator holds its lock on one connection and works on another.
	migratorConnections = 2
)

// Server is one PostgreSQL server with a migrated template database. It starts when the first database is asked for.
type Server struct {
	start func() (*started, error)
	made  atomic.Int64
}

type started struct {
	container *container.PostgresContainer
	// address is that of the server's first database, where others are made from.
	address *url.URL
}

// NewServer returns a server that has not started. Call Close when the tests of the package are done.
func NewServer() *Server {
	return &Server{start: sync.OnceValues(start), made: atomic.Int64{}}
}

// Database makes a migrated database for one test, and returns its address.
func (s *Server) Database(tb testing.TB) logging.Secret {
	tb.Helper()

	server, err := s.start()
	require.NoError(tb, err)

	name := "test_" + strconv.FormatInt(s.made.Add(1), 10)
	require.NoError(tb, server.run(tb.Context(), "create database "+name+" template "+template))

	return server.addressOf(name)
}

// Empty makes a database with nothing in it, for a test that migrates it itself.
func (s *Server) Empty(tb testing.TB) logging.Secret {
	tb.Helper()

	server, err := s.start()
	require.NoError(tb, err)

	name := "test_" + strconv.FormatInt(s.made.Add(1), 10)
	require.NoError(tb, server.run(tb.Context(), "create database "+name))

	return server.addressOf(name)
}

// Close stops the server, if it was started.
func (s *Server) Close() error {
	if s.made.Load() == 0 {
		return nil
	}

	server, err := s.start()
	if err != nil {
		return err
	}

	if err := testcontainers.TerminateContainer(server.container); err != nil {
		return fmt.Errorf("stop PostgreSQL: %w", err)
	}

	return nil
}

// start runs the server and migrates the template. It outlives the test that asks first, so it has its own context.
func start() (*started, error) {
	ctx := context.Background()

	// Every test keeps a pool open, all on this one server. Nothing here has to survive a crash.
	running, err := container.Run(ctx, Image, container.BasicWaitStrategies(),
		testcontainers.WithCmdArgs("-c", "max_connections=1000", "-c", "fsync=off"))
	if err != nil {
		return nil, errors.Join(fmt.Errorf("start PostgreSQL: %w", err), testcontainers.TerminateContainer(running))
	}

	text, err := running.ConnectionString(ctx, "sslmode=disable")
	if err != nil {
		return nil, fmt.Errorf("find PostgreSQL: %w", err)
	}

	address, err := url.Parse(text)
	if err != nil {
		return nil, fmt.Errorf("read the address: %w", err)
	}

	server := &started{container: running, address: address}
	if failed := server.run(ctx, "create database "+template); failed != nil {
		return nil, failed
	}

	err = server.migrate(ctx)

	return server, err
}

func (s *started) addressOf(database string) logging.Secret {
	address := *s.address
	address.Path = "/" + database

	return logging.NewSecret(address.String())
}

// run runs one statement in the first database.
func (s *started) run(ctx context.Context, sql string) error {
	connection, err := pgx.Connect(ctx, s.address.String())
	if err != nil {
		return fmt.Errorf("connect: %w", err)
	}

	_, err = connection.Exec(ctx, sql)

	return errors.Join(err, connection.Close(ctx))
}

// migrate leaves the template with no connection to it, or it could not be copied.
func (s *started) migrate(ctx context.Context) error {
	logger := slog.New(slog.DiscardHandler)

	database, err := postgres.Open(
		ctx,
		s.addressOf(template),
		postgres.Limits{MaxConnections: migratorConnections},
		logger,
	)
	if err != nil {
		return fmt.Errorf("open the template: %w", err)
	}
	defer database.Close()

	documents, err := received.New()
	if err != nil {
		return fmt.Errorf("read the received syllabi: %w", err)
	}

	if err := postgres.NewMigrator(database, documents, logger).Up(ctx); err != nil {
		return fmt.Errorf("migrate the template: %w", err)
	}

	return nil
}
