package httpapi_test

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/adapters/inbound/httpapi"
	"github.com/SamPariat/course-flow/apps/api/internal/app/health"
	"github.com/SamPariat/course-flow/apps/api/internal/platform/logging"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

var errDatabase = errors.New("canary: password authentication failed for owner")

type fakeDatabase struct {
	err   error
	panic bool
}

func (*fakeDatabase) Name() string { return "database" }

func (f *fakeDatabase) Check(context.Context) error {
	if f.panic {
		panic("canary: a student's answer")
	}

	return f.err
}

const site = "https://courseflow.example"

type api struct {
	handler http.Handler
	log     *bytes.Buffer
}

func newAPI(t *testing.T, probes ...ports.HealthProbe) api {
	t.Helper()

	return newAPIFor(t, httpapi.Site{URL: site, SecureCookies: true}, probes...)
}

func newAPIFor(t *testing.T, website httpapi.Site, probes ...ports.HealthProbe) api {
	t.Helper()

	log := new(bytes.Buffer)
	logger := logging.New(log, logging.Options{Service: "api", Release: "test", Level: slog.LevelInfo})
	now := time.Date(2026, time.December, 23, 9, 0, 0, 0, time.UTC)

	handler, err := httpapi.NewRouter(&httpapi.Dependencies{
		Logger:         logger,
		Now:            func() time.Time { return now },
		Readiness:      health.NewCheckReadiness(logger, probes...),
		TrustedProxies: nil,
		Release:        "abc1234",
		Site:           website,
	})
	require.NoError(t, err)

	return api{handler: handler, log: log}
}

func (a api) send(t *testing.T, method, path, body string, headers ...string) *httptest.ResponseRecorder {
	t.Helper()

	request := httptest.NewRequestWithContext(t.Context(), method, path, strings.NewReader(body))
	// What a browser on the site sends with everything that changes something.
	request.Header.Set("Origin", site)
	request.Header.Set("Content-Type", "application/json")

	for index := 0; index+1 < len(headers); index += 2 {
		request.Header.Set(headers[index], headers[index+1])
	}

	response := httptest.NewRecorder()
	a.handler.ServeHTTP(response, request)

	return response
}

func (a api) logged(t *testing.T) []map[string]any {
	t.Helper()

	var lines []map[string]any

	for text := range bytes.Lines(a.log.Bytes()) {
		var line map[string]any
		require.NoError(t, json.Unmarshal(text, &line), "every line is JSON: %s", text)
		lines = append(lines, line)
	}

	return lines
}

func problem(t *testing.T, response *httptest.ResponseRecorder) httpapi.Problem {
	t.Helper()

	var body httpapi.Problem
	require.NoError(t, json.Unmarshal(response.Body.Bytes(), &body))

	return body
}

func TestHealth(t *testing.T) {
	t.Parallel()

	broken := newAPI(t, &fakeDatabase{err: errDatabase, panic: false})

	assert.Equal(
		t,
		http.StatusOK,
		broken.send(t, http.MethodGet, "/healthz", "").Code,
		"running, even without a database",
	)

	response := broken.send(t, http.MethodGet, "/readyz", "")
	assert.Equal(t, http.StatusServiceUnavailable, response.Code)
	assert.JSONEq(t, `{"status":"UNAVAILABLE","checks":{"database":false}}`, response.Body.String())
	assert.Len(t, broken.logged(t), 1, "the reason is logged; the health checks themselves are not")

	working := newAPI(t, &fakeDatabase{err: nil, panic: false})
	assert.Equal(t, http.StatusOK, working.send(t, http.MethodGet, "/readyz", "").Code)
}

func TestStatusNamesTheBuild(t *testing.T) {
	t.Parallel()

	response := newAPI(t).send(t, http.MethodGet, "/api/v1/status", "")
	assert.Equal(t, http.StatusOK, response.Code)
	assert.JSONEq(t, `{"status":"ok","release":"abc1234"}`, response.Body.String())
	assert.Equal(t, "no-store", response.Header().Get("Cache-Control"))
}

func TestUnknownAddresses(t *testing.T) {
	t.Parallel()

	server := newAPI(t)
	if !swaggerServed {
		response := server.send(t, http.MethodGet, "/swagger/index.html", "")
		assert.Equal(t, http.StatusNotFound, response.Code, "Swagger is for developers")
	}

	for _, request := range [][2]string{
		{http.MethodGet, "/api/v1/client-logs"},
		{http.MethodPost, "/healthz"},
		{http.MethodGet, "/../../etc/passwd"},
	} {
		response := server.send(t, request[0], request[1], "")
		assert.Equal(t, http.StatusNotFound, response.Code, request)
		assert.Equal(t, "NOT_FOUND", problem(t, response).Code)
	}

	assert.NotContains(t, server.log.String(), "passwd", "addresses nobody planned for are not repeated in the log")
}

func TestRequestID(t *testing.T) {
	t.Parallel()

	server := newAPI(t)

	kept := server.send(t, http.MethodGet, "/healthz", "", "X-Request-ID", "01JFQ6V8Z3K9T2M4")
	assert.Equal(t, "01JFQ6V8Z3K9T2M4", kept.Header().Get("X-Request-ID"))

	for _, bad := range []string{"", "short", strings.Repeat("a", 65), "has spaces in it", `"},{"level":"INFO"`} {
		replaced := server.send(t, http.MethodGet, "/healthz", "", "X-Request-ID", bad).Header().Get("X-Request-ID")
		assert.NotEqual(t, bad, replaced)
		assert.Regexp(t, `^[A-Z2-7]{26}$`, replaced)
	}
}

func TestCrashIsAnswered(t *testing.T) {
	t.Parallel()

	server := newAPI(t, &fakeDatabase{err: nil, panic: true})
	response := server.send(t, http.MethodGet, "/readyz", "")

	assert.Equal(t, http.StatusInternalServerError, response.Code)
	assert.Equal(t, "INTERNAL", problem(t, response).Code)
	assert.NotEmpty(t, problem(t, response).RequestID)

	lines := server.logged(t)
	require.Len(t, lines, 1)
	assert.Equal(t, "panic", lines[0]["msg"])
	assert.Contains(t, lines[0]["stack"], "router_test.go")
	assert.NotContains(t, server.log.String(), "canary", "a crash can carry someone's data")
}

func TestClientLogs(t *testing.T) {
	t.Parallel()

	server := newAPI(t)
	response := server.send(t, http.MethodPost, "/api/v1/client-logs", `{"release":"web1","entries":[
		{"level":"error","event":"request_failed","requestId":"abc12345","operation":"TickLecture",
		 "route":"/topics/view","status":503,"errorCode":"UNAVAILABLE"},
		{"level":"warn","event":"render_failed","errorType":"TypeError","stack":"at Today"}]}`)
	require.Equal(t, http.StatusNoContent, response.Code, response.Body.String())

	lines := server.logged(t)
	require.Len(t, lines, 3)
	assert.Equal(t, "ERROR", lines[0]["level"])
	assert.Equal(t, "web", lines[0]["source"])
	assert.Equal(t, "abc12345", lines[0]["failed_request_id"])
	assert.InDelta(t, 503, lines[0]["failed_status"], 0)
	assert.Equal(t, "WARN", lines[1]["level"])
	assert.Equal(t, "/api/v1/client-logs", lines[2]["route"])
}

func TestClientLogsRefusesBadInput(t *testing.T) {
	t.Parallel()

	const entry = `{"level":"error","event":"script_failed"}`

	const (
		badRequest = http.StatusBadRequest
		notValid   = http.StatusUnprocessableEntity
		tooLarge   = http.StatusRequestEntityTooLarge
	)

	batch := func(entries ...string) string {
		return `{"release":"w","entries":[` + strings.Join(entries, ",") + `]}`
	}

	for name, test := range map[string]struct {
		body   string
		status int
		field  string
	}{
		"empty":            {body: "", status: badRequest, field: ""},
		"not json":         {body: "level=error", status: badRequest, field: ""},
		"cut short":        {body: `{"release":"w","entries":[`, status: badRequest, field: ""},
		"wrong type":       {body: `{"release":1,"entries":[]}`, status: badRequest, field: ""},
		"two values":       {body: batch(entry) + "{}", status: badRequest, field: ""},
		"unknown field":    {body: `{"release":"w","admin":true}`, status: badRequest, field: ""},
		"nothing in it":    {body: `{}`, status: notValid, field: "release"},
		"no entries":       {body: batch(), status: notValid, field: "entries"},
		"too many entries": {body: batch(slices.Repeat([]string{entry}, 21)...), status: notValid, field: "entries"},
		"made-up level": {
			body:   batch(`{"level":"info","event":"script_failed"}`),
			status: notValid, field: "entries[0].level",
		},
		"query in route": {
			body:   batch(entry, `{"level":"warn","event":"script_failed","route":"/a?id=1"}`),
			status: notValid, field: "entries[1].route",
		},
		"too large": {body: `{"release":"` + strings.Repeat("a", 33<<10) + `"}`, status: tooLarge, field: ""},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()

			server := newAPI(t)
			response := server.send(t, http.MethodPost, "/api/v1/client-logs", test.body)
			require.Equal(t, test.status, response.Code, response.Body.String())

			refused := problem(t, response)
			if test.field != "" {
				require.NotEmpty(t, refused.Fields)
				assert.Equal(t, test.field, refused.Fields[0].Field)
			}

			assert.Len(t, server.logged(t), 1, "only the request itself is logged")
		})
	}
}

func TestAFloodFromOneAddressIsSlowedDown(t *testing.T) {
	t.Parallel()

	server := newAPI(t)
	statuses := make(map[int]int)

	// A made-up forwarding header must not buy a fresh allowance.
	send := func(address string) *httptest.ResponseRecorder {
		return server.send(t, http.MethodGet, "/api/v1/status", "", "X-Forwarded-For", address)
	}

	for index := range 609 {
		statuses[send(fmt.Sprintf("203.0.113.%d", index%200)).Code]++
	}

	last := send("198.51.100.1")
	statuses[last.Code]++

	assert.Equal(t, map[int]int{http.StatusOK: 600, http.StatusTooManyRequests: 10}, statuses)
	assert.Equal(t, "1", last.Header().Get("Retry-After"))
	assert.Equal(t, "TOO_MANY_REQUESTS", problem(t, last).Code)
}

// Anybody may send reports from the browser, so each address has far fewer of them.
func TestReportsFromTheBrowserHaveASmallerAllowance(t *testing.T) {
	t.Parallel()

	server := newAPI(t)
	statuses := make(map[int]int)

	var last *httptest.ResponseRecorder

	for range 12 {
		last = server.send(t, http.MethodPost, "/api/v1/client-logs", "{}")
		statuses[last.Code]++
	}

	assert.Equal(t, map[int]int{http.StatusUnprocessableEntity: 10, http.StatusTooManyRequests: 2}, statuses)
	assert.Equal(t, "2", last.Header().Get("Retry-After"), "30 a minute is one every two seconds")
	assert.Equal(t, http.StatusOK, server.send(t, http.MethodGet, "/api/v1/status", "").Code,
		"the rest of the API still answers")
}

// Gin cannot read the address of a link-local caller with a zone, or of a unix socket. They are counted all the same,
// together.
func TestCallersWithoutAReadableAddressShareOneAllowance(t *testing.T) {
	t.Parallel()

	server := newAPI(t)
	send := func(from string) int {
		request := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/api/v1/status", nil)
		request.RemoteAddr = from
		response := httptest.NewRecorder()
		server.handler.ServeHTTP(response, request)

		return response.Code
	}

	statuses := make(map[int]int)
	for range 600 {
		statuses[send("[fe80::1%en0]:4000")]++
	}

	assert.Equal(t, map[int]int{http.StatusOK: 600}, statuses)
	assert.Equal(t, http.StatusTooManyRequests, send("[fe80::2%en0]:4000"))
	assert.Equal(t, http.StatusTooManyRequests, send("@"))
}
