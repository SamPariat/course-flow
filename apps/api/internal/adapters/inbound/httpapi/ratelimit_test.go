package httpapi_test

import (
	"testing"
	"time"

	"github.com/stretchr/testify/assert"

	"github.com/SamPariat/course-flow/apps/api/internal/adapters/inbound/httpapi"
)

func TestAllowanceRefills(t *testing.T) {
	t.Parallel()

	now := time.Date(2026, time.December, 23, 9, 0, 0, 0, time.UTC)
	limiter := httpapi.NewRateLimiter(func() time.Time { return now },
		httpapi.Allowance{PerMinute: 300, Burst: 60})

	for range 60 {
		allowed, _ := limiter.Allow("a")
		assert.True(t, allowed)
	}

	allowed, wait := limiter.Allow("a")
	assert.False(t, allowed)
	assert.Equal(t, 200*time.Millisecond, wait, "300 a minute is one every 200 ms")

	other, _ := limiter.Allow("b")
	assert.True(t, other, "one caller's flood does not slow another")

	now = now.Add(200 * time.Millisecond)
	allowed, _ = limiter.Allow("a")
	assert.True(t, allowed)
}
