package postgres

import (
	"context"
	"errors"
	"log/slog"
	"regexp"
	"time"

	"github.com/jackc/pgx/v5"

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
	case data.Err != nil && !errors.Is(data.Err, pgx.ErrNoRows) && !errors.Is(data.Err, context.Canceled):
		t.logger.LogAttrs(
			ctx,
			slog.LevelError,
			"query failed",
			append(attrs, slog.String("sqlstate", stateOf(data.Err)))...)
	case took > slowQuery:
		t.logger.LogAttrs(ctx, slog.LevelWarn, "slow query", attrs...)
	default: // A quick, successful query is not worth a line.
	}
}

func nameOf(sql string) string {
	if match := queryName.FindStringSubmatch(sql); match != nil {
		return match[1]
	}

	return "unnamed"
}
