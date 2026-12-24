package bootstrap

import (
	"context"
	"net/http"
	"time"
)

// requestDeadline is how long a request's work may take. It is under requestTimeout, after which the server stops
// writing, so there is still time to say that it failed.
const requestDeadline = requestTimeout - 5*time.Second

// limitTime gives each request a deadline, which its context carries into the database. Reaching it is our failure and
// not the caller's leaving.
func limitTime(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), requestDeadline)
		defer cancel()

		next.ServeHTTP(w, r.WithContext(ctx))
	})
}
