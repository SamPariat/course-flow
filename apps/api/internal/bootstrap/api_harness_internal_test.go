//go:build integration

// cspell:words postgrestest gochecknoglobals

package bootstrap

import (
	"bytes"
	"context"
	"encoding/json"
	"log/slog"
	"maps"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/adapters/outbound/passwords"
	"github.com/SamPariat/course-flow/apps/api/internal/adapters/outbound/postgres"
	"github.com/SamPariat/course-flow/apps/api/internal/adapters/outbound/postgres/postgrestest"
	"github.com/SamPariat/course-flow/apps/api/internal/platform/logging"
)

// Everything marked "canary" must stay out of the log.
const (
	siteURL     = "https://courseflow.example"
	ownerCode   = "canary-owner-code-0123456789"
	proxySecret = "canary-proxy-secret-0123456789abcdef"
	// password is what everybody in these tests has, unless a test says otherwise.
	password     = "canary passphrase 7431" //nolint:gosec // Made up for the tests.
	headerSecret = "X-Site-Proxy-Secret"    //nolint:gosec // The header's name.
)

// cheap is what a password costs in the tests that sign in often. Only a test can ask for it: the program passes
// passwords.DefaultSettings, and no setting changes that.
func cheap() passwords.Settings {
	return passwords.Settings{MemoryKiB: 64, Rounds: 1, Lanes: 1, AtOnce: 2, Wait: time.Minute, Reserve: 0}
}

// environment is what the API of these tests is started with. A later entry takes the place of an earlier one.
func environment(database string, more ...string) []string {
	return append([]string{
		"DATABASE_URL=" + database,
		"SITE_URL=" + siteURL,
		"OWNER_SETUP_CODE=" + ownerCode,
		"SITE_PROXY_SECRET=" + proxySecret,
	}, more...)
}

// system is the API as bootstrap wires it, on a real database.
type system struct {
	handler http.Handler
	admin   *pgx.Conn
	// database is the address, for a second connection.
	database string
	log      *lockedBuffer
	saved    map[string]string
	// freshAllowances builds the handler again, so that a long test is not held to the limit on requests. Only
	// between requests.
	freshAllowances func()

	mu       sync.Mutex
	secrets  []string
	browsers int
}

// shared is the server the tests of this package share.
//
//nolint:gochecknoglobals // newSystem takes nothing but the test and settings, and TestMain stops the server.
var shared = postgrestest.NewServer()

func TestMain(m *testing.M) {
	m.Run()

	// The program that the tests of the running process built.
	if binary.path != "" {
		_ = os.RemoveAll(filepath.Dir(binary.path))
	}

	if err := shared.Close(); err != nil {
		panic(err)
	}
}

func newSystem(t *testing.T, more ...string) *system {
	t.Helper()

	address := shared.Database(t).Reveal()
	config, err := loadConfig(environment(address, more...))
	require.NoError(t, err)

	log := new(lockedBuffer)
	logger := logging.New(log, logging.Options{Service: "api", Release: "test", Level: slog.LevelDebug})

	database, err := openDatabase(t.Context(), config, logger)
	require.NoError(t, err)
	t.Cleanup(database.Close)
	require.NoError(t, postgres.NewMigrator(database, logger).Up(t.Context()))

	handler, err := newHandler(config, database, logger, cheap())
	require.NoError(t, err)

	admin, err := pgx.Connect(t.Context(), address)
	require.NoError(t, err)
	t.Cleanup(func() { assert.NoError(t, admin.Close(context.WithoutCancel(t.Context()))) })

	made := &system{
		handler: handler, admin: admin, database: address, log: log, saved: savedOperations(t),
		secrets: []string{ownerCode, proxySecret, password, "$argon2id$"},
	}
	made.freshAllowances = func() {
		rebuilt, failed := newHandler(config, database, logger, cheap())
		require.NoError(t, failed)

		made.handler = rebuilt
	}

	return made
}

// savedOperations finds the hash of each operation the website was built with, by its name.
func savedOperations(t *testing.T) map[string]string {
	t.Helper()

	file, err := os.ReadFile("../adapters/inbound/graphqlapi/operations.json")
	require.NoError(t, err)

	var documents map[string]string
	require.NoError(t, json.Unmarshal(file, &documents))

	named := regexp.MustCompile(`(?:query|mutation) (\w+)`)
	hashes := map[string]string{}

	for hash, document := range documents {
		found := named.FindStringSubmatch(document)
		require.NotNil(t, found, document)
		hashes[found[1]] = hash
	}

	return hashes
}

// secret notes something that the log must not hold.
func (s *system) secret(values ...string) {
	s.mu.Lock()
	defer s.mu.Unlock()

	s.secrets = append(s.secrets, values...)
}

// browser is one browser on one address, with its cookies.
type browser struct {
	system  *system
	address string
	cookies map[string]string
}

// browser is a new one, on an address of its own.
func (s *system) browser() *browser {
	s.mu.Lock()
	defer s.mu.Unlock()

	s.browsers++

	return s.browserAt("192.0.2." + strconv.Itoa(s.browsers) + ":50000")
}

func (s *system) browserAt(address string) *browser {
	return &browser{system: s, address: address, cookies: map[string]string{}}
}

// copyOf is a second browser with the same cookies, such as a stolen one.
func (b *browser) copyOf() *browser {
	other := b.system.browser()
	other.cookies = maps.Clone(b.cookies)

	return other
}

type answer struct {
	status int
	header http.Header
	body   string
}

func (a answer) decode(t *testing.T, into any) {
	t.Helper()
	require.NoError(t, json.Unmarshal([]byte(a.body), into), "%d %s", a.status, a.body)
}

type graphqlError struct {
	Extensions errorExtensions `json:"extensions"`
}

type errorExtensions struct {
	Code string `json:"code"`
}

// code is the refusal's, or empty.
func (a answer) code(t *testing.T) string {
	t.Helper()

	if a.body == "" {
		return ""
	}

	var shape struct {
		Code   string         `json:"code"`
		Errors []graphqlError `json:"errors"`
	}

	a.decode(t, &shape)

	if len(shape.Errors) > 0 {
		return shape.Errors[0].Extensions.Code
	}

	return shape.Code
}

// send is a request as a page of the site makes it, through the website's host. Headers replace those, and an empty one
// is left out.
func (b *browser) send(t *testing.T, method, path string, body any, headers ...string) answer {
	t.Helper()

	encoded := []byte{}

	if body != nil {
		var err error

		encoded, err = json.Marshal(body)
		require.NoError(t, err)
	}

	request := httptest.NewRequestWithContext(t.Context(), method, path, bytes.NewReader(encoded))
	request.RemoteAddr = b.address
	request.Header.Set(headerSecret, proxySecret)

	if method != http.MethodGet {
		request.Header.Set("Origin", siteURL)
		request.Header.Set("Content-Type", "application/json")
	}

	for index := 0; index+1 < len(headers); index += 2 {
		request.Header.Del(headers[index])

		if headers[index+1] != "" {
			request.Header.Set(headers[index], headers[index+1])
		}
	}

	for name, value := range b.cookies {
		request.AddCookie(&http.Cookie{Name: name, Value: value}) //nolint:gosec // What a browser sends back.
	}

	recorder := httptest.NewRecorder()
	b.system.handler.ServeHTTP(recorder, request)

	response := recorder.Result()
	b.keep(t, response.Cookies())

	return answer{status: recorder.Code, header: response.Header, body: recorder.Body.String()}
}

// keep stores and drops cookies as a browser does, and checks that each is locked down.
func (b *browser) keep(t *testing.T, cookies []*http.Cookie) {
	t.Helper()

	for _, cookie := range cookies {
		if cookie.MaxAge < 0 {
			delete(b.cookies, cookie.Name)

			continue
		}

		assert.True(t, cookie.Secure && cookie.HttpOnly && cookie.SameSite == http.SameSiteLaxMode &&
			cookie.Path == "/" && cookie.Domain == "" && strings.HasPrefix(cookie.Name, "__Host-"),
			"the cookie %s is not locked down", cookie.Name)

		b.cookies[cookie.Name] = cookie.Value
		b.system.secret(cookie.Value)
	}
}

func (b *browser) post(t *testing.T, path string, body any) answer {
	t.Helper()

	return b.send(t, http.MethodPost, "/api/v1"+path, body)
}

// run asks for a saved operation, as the website does.
func (b *browser) run(t *testing.T, operation string, variables map[string]any) answer {
	t.Helper()

	hash, known := b.system.saved[operation]
	require.True(t, known, "no saved operation %s", operation)

	return b.send(t, http.MethodPost, "/api/graphql", map[string]any{
		"extensions":    map[string]any{"persistedQuery": map[string]any{"version": 1, "sha256Hash": hash}},
		"variables":     variables,
		"operationName": operation,
	})
}

// data runs an operation that must work, and reads one of its fields.
func (b *browser) data(t *testing.T, operation string, variables map[string]any, field string, into any) {
	t.Helper()

	answered := b.run(t, operation, variables)
	require.Equal(t, http.StatusOK, answered.status, answered.body)

	var shape struct {
		Data   map[string]json.RawMessage `json:"data"`
		Errors []any                      `json:"errors"`
	}

	answered.decode(t, &shape)
	require.Empty(t, shape.Errors, answered.body)
	require.NoError(t, json.Unmarshal(shape.Data[field], into))
}

type viewer struct {
	ID          string `json:"id"`
	DisplayName string `json:"displayName"`
	Email       string `json:"email"`
	Role        string `json:"role"`
}

func (b *browser) viewer(t *testing.T) viewer {
	t.Helper()

	var found viewer

	b.data(t, "Viewer", nil, "viewer", &found)

	return found
}

func (b *browser) signedOut(t *testing.T) {
	t.Helper()

	answered := b.run(t, "Viewer", nil)
	assert.Equal(t, http.StatusUnauthorized, answered.status)
	assert.Equal(t, "SIGNED_OUT", answered.code(t))
}

// linkToken takes the secret of a link from after the #.
func (s *system) linkToken(t *testing.T, link string) string {
	t.Helper()

	before, token, found := strings.Cut(link, "#")
	require.True(t, found)
	require.Equal(t, siteURL+"/join", before)
	s.secret(token)

	return token
}

// acceptance is what the button behind a personal invite or a sign-in link sends.
func acceptance(token string) map[string]any {
	return map[string]any{"token": token, "password": password, "displayName": studentName, "timeZone": "UTC"}
}

// joining is what the page behind a class link sends.
func joining(token, mail string) map[string]any {
	all := acceptance(token)
	all["email"] = mail

	return all
}

// signIn types an address and a password on the sign-in page.
func (b *browser) signIn(t *testing.T, mail, typed string) answer {
	t.Helper()

	return b.post(t, "/session", map[string]any{"email": mail, "password": typed})
}

// entered signs in, which has to work.
func (b *browser) entered(t *testing.T, mail string) {
	t.Helper()

	got := b.signIn(t, mail, password)
	require.Equal(t, http.StatusNoContent, got.status, got.body)
}

func (b *browser) changePassword(t *testing.T, current, wanted string) answer {
	t.Helper()

	return b.send(t, http.MethodPut, "/api/v1/password",
		map[string]any{"currentPassword": current, "newPassword": wanted})
}

func (b *browser) deleteAccount(t *testing.T, typed string) answer {
	t.Helper()

	return b.send(t, http.MethodDelete, "/api/v1/account", map[string]any{"password": typed})
}

type lockedBuffer struct {
	mu     sync.Mutex
	buffer bytes.Buffer
}

func (b *lockedBuffer) Write(data []byte) (int, error) {
	b.mu.Lock()
	defer b.mu.Unlock()

	return b.buffer.Write(data)
}

func (b *lockedBuffer) String() string {
	b.mu.Lock()
	defer b.mu.Unlock()

	return b.buffer.String()
}
