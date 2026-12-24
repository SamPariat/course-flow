package httpapi

import (
	"crypto/rand"
	"fmt"
	"log/slog"
	"net/http"
	"regexp"
	"runtime/debug"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/SamPariat/course-flow/apps/api/internal/platform/logging"
)

const headerRequestID = "X-Request-Id"

// requestIDPattern is what the browser sends: letters, digits, dashes and underscores.
var requestIDPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{8,64}$`)

// scopeRequests gives every request an id. The browser's own id is kept when it looks like one, so that a click can be
// followed from the page into the API.
func scopeRequests(c *gin.Context) {
	id := c.GetHeader(headerRequestID)
	if !requestIDPattern.MatchString(id) {
		id = rand.Text()
	}

	ctx, _ := logging.WithScope(c.Request.Context(), id)
	c.Request = c.Request.WithContext(ctx)
	c.Header(headerRequestID, id)
	c.Next()
}

// accessLog writes one line for each request. The route's pattern is logged, not the address, which can hold ids.
func accessLog(logger *slog.Logger, now func() time.Time) gin.HandlerFunc {
	return func(c *gin.Context) {
		begin := now()

		c.Next()

		if c.FullPath() == routeLive || c.FullPath() == routeReady {
			return
		}

		route := c.FullPath()
		if route == "" {
			route = "none"
		}

		scope, found := logging.ScopeFrom(c.Request.Context())
		status := c.Writer.Status()
		// GraphQL has answered 200 by then, to nobody.
		if found && scope.CallerLeft() {
			status = logging.StatusCallerLeft
		}

		attrs := []slog.Attr{
			slog.String(logging.KeyMethod, c.Request.Method),
			slog.String(logging.KeyRoute, route),
			slog.Int(logging.KeyStatus, status),
			logging.Milliseconds(logging.KeyDurationMS, now().Sub(begin)),
		}
		if found {
			attrs = append(attrs, scope.Summary()...)
		}

		logger.LogAttrs(c.Request.Context(), levelFor(status), "request", attrs...)
	}
}

func levelFor(status int) slog.Level {
	if status >= http.StatusInternalServerError {
		return slog.LevelError
	}

	return slog.LevelInfo
}

// recoverPanics turns a crash into a 500 and one JSON line with its stack.
func recoverPanics(logger *slog.Logger) gin.HandlerFunc {
	return func(c *gin.Context) {
		defer func() {
			reason := recover()
			if reason == nil {
				return
			}

			// The type says what went wrong. The value itself could quote someone's data.
			logger.LogAttrs(c.Request.Context(), slog.LevelError, "panic",
				slog.String("panic_type", fmt.Sprintf("%T", reason)),
				slog.String(logging.KeyStack, string(debug.Stack())))
			refuse(c, http.StatusInternalServerError, codeInternal, "Something went wrong on our side.")
		}()

		c.Next()
	}
}

// secureHeaders suits an API that only ever answers with data.
func secureHeaders(c *gin.Context) {
	c.Header("X-Content-Type-Options", "nosniff")
	c.Header("Referrer-Policy", "no-referrer")
	c.Header("Cache-Control", "no-store")
	c.Header("X-Robots-Tag", "noindex")
	c.Next()
}
