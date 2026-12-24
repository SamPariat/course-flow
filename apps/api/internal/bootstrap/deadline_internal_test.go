package bootstrap

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
)

func TestEveryRequestHasADeadlineUnderTheServersOwn(t *testing.T) {
	t.Parallel()

	var left time.Duration

	handler := limitTime(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) {
		if until, set := r.Context().Deadline(); set {
			left = time.Until(until)
		}
	}))
	handler.ServeHTTP(httptest.NewRecorder(), httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/", nil))

	assert.Greater(t, left, 20*time.Second)
	assert.Less(t, left, requestTimeout)
}
