package logging

import (
	"context"
	"log/slog"
	"sync"
	"time"
)

type scopeKey struct{}

// Scope collects what is known about one request while it runs.
type Scope struct {
	requestID string

	mu        sync.Mutex
	userID    string
	operation string
	errorCode string
	database  time.Duration
	// callerLeft is set by CallerLeft.
	callerLeft bool
}

// WithScope starts a scope for a request (or for the job it started).
func WithScope(ctx context.Context, requestID string) (context.Context, *Scope) {
	scope := &Scope{ //nolint:exhaustruct_v5 // The rest is filled in while the request runs.
		requestID: requestID,
	}

	return context.WithValue(ctx, scopeKey{}, scope), scope
}

// ScopeFrom returns the scope of the request being served, if there is one.
func ScopeFrom(ctx context.Context) (*Scope, bool) {
	scope, found := ctx.Value(scopeKey{}).(*Scope)

	return scope, found
}

// RequestID is the id the browser gave this request.
func (s *Scope) RequestID() string {
	return s.requestID
}

// SetUser records who is asking, by their random id. Never a name or an e-mail.
func (s *Scope) SetUser(id string) {
	s.mu.Lock()
	defer s.mu.Unlock()

	s.userID = id
}

// SetOperation records the name of the GraphQL operation or use case.
func (s *Scope) SetOperation(name string) {
	s.mu.Lock()
	defer s.mu.Unlock()

	s.operation = name
}

// SetErrorCode records the code the caller was given.
func (s *Scope) SetErrorCode(code string) {
	s.mu.Lock()
	defer s.mu.Unlock()

	s.errorCode = code
}

// AddDatabaseTime adds the time one query took.
func (s *Scope) AddDatabaseTime(duration time.Duration) {
	s.mu.Lock()
	defer s.mu.Unlock()

	s.database += duration
}

// Summary holds the fields that only the line written at the end of a request carries.
func (s *Scope) Summary() []slog.Attr {
	s.mu.Lock()
	defer s.mu.Unlock()

	attrs := []slog.Attr{Milliseconds(KeyDBMS, s.database)}
	if s.errorCode != "" {
		attrs = append(attrs, slog.String(KeyErrorCode, s.errorCode))
	}

	return attrs
}

func (s *Scope) attrs() []slog.Attr {
	s.mu.Lock()
	defer s.mu.Unlock()

	attrs := []slog.Attr{slog.String(KeyRequestID, s.requestID)}
	if s.userID != "" {
		attrs = append(attrs, slog.String(KeyUserID, s.userID))
	}

	if s.operation != "" {
		attrs = append(attrs, slog.String(KeyOperation, s.operation))
	}

	return attrs
}
