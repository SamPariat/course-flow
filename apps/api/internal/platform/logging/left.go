package logging

import (
	"context"
	"errors"
)

// StatusCallerLeft is logged for a request its caller gave up on. It is not a standard status: nobody is there to get
// it.
const StatusCallerLeft = 499

// CallerLeft reports whether err is only the request's caller giving up, and then marks the request. That is not a
// failure of ours. Our own time-outs are context.DeadlineExceeded, and stay failures.
func CallerLeft(ctx context.Context, err error) bool {
	if !errors.Is(ctx.Err(), context.Canceled) || !errors.Is(err, context.Canceled) {
		return false
	}

	if scope, found := ScopeFrom(ctx); found {
		scope.mu.Lock()
		defer scope.mu.Unlock()

		scope.callerLeft = true
	}

	return true
}

// CallerLeft is true when the caller gave up before there was an answer.
func (s *Scope) CallerLeft() bool {
	s.mu.Lock()
	defer s.mu.Unlock()

	return s.callerLeft
}
