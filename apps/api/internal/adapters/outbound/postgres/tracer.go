package postgres

import (
	"context"
	"errors"
	"log/slog"
	"regexp"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/SamPariat/course-flow/apps/api/internal/platform/logging"
)

const slowQuery = 200 * time.Millisecond

// queryName finds the name sqlc writes above each query.
var queryName = regexp.MustCompile(`^-- name: (\w+)`)

type queryKey struct{}

type startedQuery struct {
	name  string
	begin time.Time
}

// queryTracer adds up the time a request spends in the database and reports slow or failed queries by name. The SQL and
// its values are never logged: they can hold what a student wrote.
type queryTracer struct {
	logger *slog.Logger
	now    func() time.Time
}

func (t *queryTracer) TraceQueryStart(ctx context.Context, _ *pgx.Conn, data pgx.TraceQueryStartData) context.Context {
	return context.WithValue(ctx, queryKey{}, startedQuery{name: nameOf(data.SQL), begin: t.now()})
}

func (t *queryTracer) TraceQueryEnd(ctx context.Context, _ *pgx.Conn, data pgx.TraceQueryEndData) {
	query, found := ctx.Value(queryKey{}).(startedQuery)
	if !found {
		return
	}

	took := t.now().Sub(query.begin)
	if scope, inRequest := logging.ScopeFrom(ctx); inRequest {
		scope.AddDatabaseTime(took)
	}

	attrs := []slog.Attr{slog.String("query", query.name), logging.Milliseconds(logging.KeyDurationMS, took)}

	switch {
	case data.Err != nil && !errors.Is(data.Err, pgx.ErrNoRows) && !callerLeft(ctx, data.Err):
		t.failed(ctx, stateOf(data.Err), attrs)
	case took > slowQuery:
		t.logger.LogAttrs(ctx, slog.LevelWarn, "slow query", attrs...)
	default: // A quick, successful query is not worth a line.
	}
}

// callerLeft says that a query failed only because whoever asked has gone. pgx closes the connection of a query that is
// cancelled, and what follows on it, such as the rollback, fails without PostgreSQL having said anything.
func callerLeft(ctx context.Context, err error) bool {
	if errors.Is(err, context.Canceled) {
		return true
	}

	_, answered := errors.AsType[*pgconn.PgError](err)

	return !answered && errors.Is(ctx.Err(), context.Canceled)
}

// failed reports a query that did not work. A rule of the database that said no is what the caller is told, so nothing
// is broken.
func (t *queryTracer) failed(ctx context.Context, state string, attrs []slog.Attr) {
	attrs = append(attrs, slog.String("sqlstate", state))

	switch state {
	case stateUniqueViolation, stateRestrictViolation, stateForeignKeyViolation:
		t.logger.LogAttrs(ctx, slog.LevelWarn, "query refused", attrs...)
	default:
		t.logger.LogAttrs(ctx, slog.LevelError, "query failed", attrs...)
	}
}

func nameOf(sql string) string {
	if match := queryName.FindStringSubmatch(sql); match != nil {
		return match[1]
	}

	return "unnamed"
}
