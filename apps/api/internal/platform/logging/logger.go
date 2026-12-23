// Package logging writes every log line as one JSON object with the same field names everywhere.
package logging

import (
	"context"
	"io"
	"log/slog"
	"time"
)

// Field names shared by the API, its jobs, its migrations and the browser. Keep them in step with
// apps/web/src/shared/logging/log-entry.ts.
const (
	KeyRequestID  = "request_id"
	KeyUserID     = "user_id"
	KeyOperation  = "operation"
	KeyMethod     = "method"
	KeyRoute      = "route"
	KeyStatus     = "status"
	KeyDurationMS = "duration_ms"
	KeyDBMS       = "db_ms"
	KeyErrorCode  = "error_code"
	KeyError      = "error"
	KeyStack      = "stack"
	KeySource     = "source"
)

const timeLayout = "2006-01-02T15:04:05.000Z07:00"

// Options says which program is writing, and how much it writes.
type Options struct {
	Service string
	Release string
	Level   slog.Level
}

// New returns a logger that writes JSON lines to out.
func New(out io.Writer, options Options) *slog.Logger {
	handler := slog.NewJSONHandler(out, &slog.HandlerOptions{
		AddSource:   false,
		Level:       options.Level,
		ReplaceAttr: normalise,
	})

	return slog.New(&contextHandler{next: handler}).With(
		slog.String("service", options.Service),
		slog.String("release", options.Release),
	)
}

// normalise writes times in UTC to the millisecond.
func normalise(groups []string, attr slog.Attr) slog.Attr {
	if len(groups) == 0 && attr.Key == slog.TimeKey && attr.Value.Kind() == slog.KindTime {
		return slog.String(slog.TimeKey, attr.Value.Time().UTC().Format(timeLayout))
	}

	return attr
}

// Milliseconds is how durations are logged: a number, to a tenth of a millisecond.
func Milliseconds(key string, duration time.Duration) slog.Attr {
	const (
		tenth  = 100 * time.Microsecond
		tenths = 10
	)

	return slog.Float64(key, float64(duration/tenth)/tenths)
}

// contextHandler adds the request's fields, so that a line logged anywhere can be traced to the click behind it.
type contextHandler struct {
	next slog.Handler
}

func (h *contextHandler) Enabled(ctx context.Context, level slog.Level) bool {
	return h.next.Enabled(ctx, level)
}

//nolint:gocritic // slog.Handler fixes this signature, large record included.
func (h *contextHandler) Handle(ctx context.Context, record slog.Record) error {
	if scope, found := ScopeFrom(ctx); found {
		record.AddAttrs(scope.attrs()...)
	}

	return h.next.Handle(ctx, record) //nolint:wrapcheck // A handler passes its successor's error on unchanged.
}

func (h *contextHandler) WithAttrs(attrs []slog.Attr) slog.Handler {
	return &contextHandler{next: h.next.WithAttrs(attrs)}
}

func (h *contextHandler) WithGroup(name string) slog.Handler {
	return &contextHandler{next: h.next.WithGroup(name)}
}
