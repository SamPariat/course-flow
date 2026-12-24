package httpapi_test

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/adapters/inbound/httpapi"
	"github.com/SamPariat/course-flow/apps/api/internal/platform/logging"
)

const proxySecret = "canary-proxy-secret-0123456789abcdef"

func newBehindTheWebsitesHost(t *testing.T) api {
	t.Helper()

	return newAPIFor(t, httpapi.Site{URL: site, SecureCookies: true, ProxySecret: logging.NewSecret(proxySecret)})
}

func TestOnlyTheWebsitesHostIsAnswered(t *testing.T) {
	t.Parallel()

	for name, offered := range map[string][]string{
		"no secret":              nil,
		"empty":                  {"X-Site-Proxy-Secret", ""},
		"wrong":                  {"X-Site-Proxy-Secret", strings.Repeat("x", len(proxySecret))},
		"cut short":              {"X-Site-Proxy-Secret", proxySecret[:len(proxySecret)-1]},
		"one more":               {"X-Site-Proxy-Secret", proxySecret + "x"},
		"a variable left empty":  {"X-Site-Proxy-Secret", "$SITE_PROXY_SECRET"},
		"under another heading":  {"X-Proxy-Secret", proxySecret},
		"as a bearer credential": {"Authorization", "Bearer " + proxySecret},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()

			server := newBehindTheWebsitesHost(t)

			for _, request := range [][2]string{
				{http.MethodGet, "/api/v1/status"},
				{http.MethodGet, "/api/v1/session"},
				{http.MethodPost, "/api/v1/session"},
				{http.MethodPost, "/api/v1/client-logs"},
				{http.MethodPost, "/api/graphql"},
				{http.MethodGet, "/nothing/here"},
				{http.MethodGet, "/swagger/index.html"},
				{http.MethodGet, "/healthz/"},
			} {
				response := server.send(t, request[0], request[1], `{"not":"read`, offered...)

				assert.Equal(t, http.StatusForbidden, response.Code, request)
				assert.Equal(t, "NOT_ALLOWED", problem(t, response).Code, request)
				assert.Equal(t, "no-store", response.Header().Get("Cache-Control"), request)
			}

			assert.NotContains(t, server.log.String(), "canary")
			assert.NotContains(t, server.log.String(), "SITE_PROXY_SECRET")
		})
	}
}

func TestTheSecretLetsARequestInAndHealthChecksNeedNone(t *testing.T) {
	t.Parallel()

	server := newBehindTheWebsitesHost(t)

	checks := [][2]string{{http.MethodGet, "/healthz"}, {http.MethodHead, "/healthz"}, {http.MethodGet, "/readyz"}}
	for _, check := range checks {
		assert.Equal(t, http.StatusOK, server.send(t, check[0], check[1], "").Code, check)
	}

	response := server.send(t, http.MethodGet, "/api/v1/status", "", "X-Site-Proxy-Secret", proxySecret)
	assert.Equal(t, http.StatusOK, response.Code)
	assert.NotContains(t, server.log.String(), "canary")
}

// Nothing of a refused request is read, however large it says it is.
func TestARefusedRequestsBodyIsNotRead(t *testing.T) {
	t.Parallel()

	server := newBehindTheWebsitesHost(t)
	body := &countingReader{}
	request := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/api/v1/client-logs", body)
	request.Header.Set("Origin", site)

	response := httptest.NewRecorder()
	server.handler.ServeHTTP(response, request)

	assert.Equal(t, http.StatusForbidden, response.Code)
	assert.Zero(t, body.reads)
}

type countingReader struct{ reads int }

func (r *countingReader) Read(p []byte) (int, error) {
	r.reads++

	return len(p), nil
}

// The website's host writes X-Forwarded-For anew, so its first address is the visitor's. Each one has an allowance of
// its own, and without the secret the header is worth nothing.
func TestTheWebsitesHostSaysWhoIsAsking(t *testing.T) {
	t.Parallel()

	const reports = 10

	server := newBehindTheWebsitesHost(t)
	send := func(forwarded string) int {
		return server.send(t, http.MethodPost, "/api/v1/client-logs", "{}",
			"X-Site-Proxy-Secret", proxySecret, "X-Forwarded-For", forwarded).Code
	}
	spend := func(forwarded string) {
		for range reports {
			require.Equal(t, http.StatusUnprocessableEntity, send(forwarded))
		}
	}

	spend("203.0.113.7")
	assert.Equal(t, http.StatusTooManyRequests, send("203.0.113.7"))
	assert.Equal(t, http.StatusTooManyRequests, send(" 203.0.113.7 , 10.0.0.1"), "the proxies after it add to the end")
	assert.Equal(t, http.StatusTooManyRequests, send("::ffff:203.0.113.7"), "the same address written longer")
	assert.Equal(t, http.StatusUnprocessableEntity, send("203.0.113.8, 203.0.113.7"))

	// What is not one address leaves the connection's, which all of these share.
	spend("")

	for _, forwarded := range []string{"unknown", "203.0.113.9:4000", "a, 203.0.113.9", ", 203.0.113.9"} {
		assert.Equal(t, http.StatusTooManyRequests, send(forwarded), forwarded)
	}

	// Vercel's own header is not read.
	response := server.send(t, http.MethodPost, "/api/v1/client-logs", "{}",
		"X-Site-Proxy-Secret", proxySecret, "X-Vercel-Forwarded-For", "203.0.113.50")
	assert.Equal(t, http.StatusTooManyRequests, response.Code)
}

// Whatever is asked, no cache may keep the answer: the website's host has one in front of the API.
func TestNoAnswerMayBeKept(t *testing.T) {
	t.Parallel()

	open, behind := newAPI(t), newBehindTheWebsitesHost(t)

	engine, isEngine := open.handler.(*gin.Engine)
	require.True(t, isEngine)

	unplanned := [][2]string{
		{http.MethodGet, "/nothing"},
		{http.MethodPatch, "/api/v1/session"},
		{http.MethodGet, "/api/v1/status/"},
		{http.MethodGet, "/swagger/index.html"},
		{http.MethodGet, "/swagger/doc.json"},
		{http.MethodGet, "/swagger/swagger-ui.css"},
		{http.MethodGet, "/swagger/nothing"},
	}
	requests := make([][2]string, 0, len(unplanned)+len(engine.Routes()))
	requests = append(requests, unplanned...)

	for _, route := range engine.Routes() {
		requests = append(requests, [2]string{route.Method, strings.ReplaceAll(route.Path, "*any", "index.html")})
	}

	require.Greater(t, len(requests), 15, "the routes were listed")

	for _, request := range requests {
		for _, server := range []api{open, behind} {
			for _, more := range [][]string{
				nil, {"Origin", "https://elsewhere.example"}, {"Range", "bytes=999999999-"},
			} {
				response := server.send(t, request[0], request[1], "", more...)
				assert.Equal(t, "no-store", response.Header().Get("Cache-Control"),
					"%v %v answered %d", request, more, response.Code)
			}
		}
	}
}
