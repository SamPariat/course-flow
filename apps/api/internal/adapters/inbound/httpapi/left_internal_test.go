// cspell:words contextcheck

package httpapi

import (
	"bytes"
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"

	"github.com/SamPariat/course-flow/apps/api/internal/platform/logging"
)

// failing is one request whose use case failed, under a context that was ended or not.
func failing(ctx context.Context, answer func(f failures, c *gin.Context)) (int, string) {
	var logged bytes.Buffer

	logger := logging.New(&logged, logging.Options{Service: "api", Release: "test", Level: slog.LevelDebug})
	engine := gin.New()
	engine.Use(scopeRequests, accessLog(logger, time.Now)) //nolint:contextcheck // It reads the request's own.
	engine.GET("/thing", func(c *gin.Context) { answer(failures{logger: logger}, c) })

	recorder := httptest.NewRecorder()
	engine.ServeHTTP(recorder, httptest.NewRequestWithContext(ctx, http.MethodGet, "/thing", http.NoBody))

	return recorder.Code, logged.String()
}

func TestACallerWhoLeftIsNotOurFailure(t *testing.T) {
	t.Parallel()

	for name, answer := range map[string]func(f failures, c *gin.Context, err error){
		"an ordinary request": func(f failures, c *gin.Context, err error) { f.answer(c, err) },
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()

			gone, cancel := context.WithCancel(t.Context())
			cancel()

			late, stop := context.WithDeadline(t.Context(), time.Now().Add(-time.Second))
			t.Cleanup(stop)

			status, logged := failing(gone, func(f failures, c *gin.Context) {
				answer(f, c, fmt.Errorf("find something: %w", context.Canceled))
			})
			assert.Equal(t, 499, status)
			assert.Contains(t, logged, `"status":499`)
			assert.Contains(t, logged, `"level":"INFO"`)
			assert.NotContains(t, logged, "ERROR")
			assert.NotContains(t, logged, "error", "no error and no error code")

			// Our own time-out is ours to look into, and so is what failed for another reason.
			_, logged = failing(late, func(f failures, c *gin.Context) {
				answer(f, c, fmt.Errorf("find something: %w", context.DeadlineExceeded))
			})
			assert.Contains(t, logged, `"level":"ERROR"`)

			_, logged = failing(gone, func(f failures, c *gin.Context) {
				answer(f, c, fmt.Errorf("find something: %w", assert.AnError))
			})
			assert.Contains(t, logged, `"level":"ERROR"`)

			_, logged = failing(t.Context(), func(f failures, c *gin.Context) {
				answer(f, c, fmt.Errorf("find something: %w", context.Canceled))
			})
			assert.Contains(t, logged, `"level":"ERROR"`, "cancelled by somebody else than the caller")
		})
	}
}

// GraphQL answers 200 whatever happened to a field, so the line about the request takes the status from the mark.
func TestTheRequestLineSaysThatTheCallerLeft(t *testing.T) {
	t.Parallel()

	gone, cancel := context.WithCancel(t.Context())
	cancel()

	_, logged := failing(gone, func(_ failures, c *gin.Context) {
		assert.True(t, logging.CallerLeft(c.Request.Context(), context.Canceled))
		c.Status(http.StatusOK)
	})

	assert.Contains(t, logged, `"status":499`)
}
