package graphqlapi

import (
	"bytes"
	"context"
	"fmt"
	"log/slog"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"

	"github.com/SamPariat/course-flow/apps/api/internal/platform/logging"
)

func TestACallerWhoLeftIsNotOurFailure(t *testing.T) {
	t.Parallel()

	gone, cancel := context.WithCancel(t.Context())
	cancel()

	late, stop := context.WithDeadline(t.Context(), time.Now().Add(-time.Second))
	t.Cleanup(stop)

	check := func(name string, ctx context.Context, cause error, ours bool) {
		var logged bytes.Buffer

		ctx, scope := logging.WithScope(ctx, "request-1")
		presenter := &presenter{logger: slog.New(slog.NewJSONHandler(&logged, nil))}

		shown := presenter.present(ctx, fmt.Errorf("find something: %w", cause))

		assert.Equal(t, "INTERNAL", shown.Message, name)
		assert.Equal(t, !ours, scope.CallerLeft(), name)

		if ours {
			assert.Contains(t, logged.String(), `"level":"ERROR"`, name)
		} else {
			assert.Empty(t, logged.String(), name)
		}
	}

	check("the caller left", gone, context.Canceled, false)
	check("our own time-out", late, context.DeadlineExceeded, true)
	check("another failure", gone, assert.AnError, true)
	check("cancelled by somebody else", t.Context(), context.Canceled, true)
}
