//go:build integration

package bootstrap

import (
	"net/http"
	"strconv"
	"testing"

	"github.com/stretchr/testify/assert"
)

// Behind a trusted proxy each client is counted by the address the proxy saw, not by what the client wrote before it.
func TestBehindATrustedProxyTheClientIsCounted(t *testing.T) {
	t.Parallel()

	// Without the website's host, which would say who is asking.
	system := newSystem(t, "SITE_URL=http://localhost", "SITE_PROXY_SECRET=", "TRUSTED_PROXIES=10.0.0.0/8")

	guess := func(forwarded string) answer {
		client := system.browser()
		client.address = "10.1.2.3:4567"

		return client.send(t, http.MethodPost, "/api/v1/owner/session", map[string]any{
			"code": "not the code at all", "email": firstMail, "displayName": ownerName, "timeZone": "UTC",
		}, "X-Forwarded-For", forwarded, "Origin", "http://localhost", headerSecret, "")
	}

	for number := range 5 {
		got := guess("192.0.2." + strconv.Itoa(number) + ", 203.0.113.7")
		assert.NotEqual(t, http.StatusTooManyRequests, got.status, got.body)
	}

	assert.Equal(t, http.StatusTooManyRequests, guess("192.0.2.99, 203.0.113.7").status,
		"a forged address in front does not make a new caller")
	assert.NotEqual(t, http.StatusTooManyRequests, guess("203.0.113.8").status,
		"another client behind the same proxy")
}
