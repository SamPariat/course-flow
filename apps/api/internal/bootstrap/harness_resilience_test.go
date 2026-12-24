//go:build integration

// cspell:words datname gochecknoglobals testpackage

package bootstrap //nolint:testpackage // It uses the harness, which is inside the package.

import (
	"context"
	"fmt"
	"log/slog"
	"maps"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/adapters/outbound/passwords"
	"github.com/SamPariat/course-flow/apps/api/internal/platform/logging"
)

var callers atomic.Uint32 //nolint:gochecknoglobals // One count of addresses for every test.

// fresh is a browser on an address that no other has, so the limit on requests stays out of the way.
func (s *system) fresh() *browser {
	n := callers.Add(1)

	return s.browserAt(fmt.Sprintf("10.%d.%d.%d:40000", n>>16&0xff, n>>8&0xff, n&0xff))
}

// elsewhere is the same browser seen from a new address.
func (b *browser) elsewhere() *browser {
	other := b.system.fresh()
	maps.Copy(other.cookies, b.cookies)

	return other
}

// atOnce lets every request go at the same moment.
func atOnce(requests ...func() answer) []answer {
	var group sync.WaitGroup

	answers := make([]answer, len(requests))
	start := make(chan struct{})

	for index, request := range requests {
		group.Go(func() {
			<-start

			answers[index] = request()
		})
	}

	close(start)
	group.Wait()

	return answers
}

// rush is how many go at once in a storm.
func rushed(request func(index int) answer) []func() answer {
	requests := make([]func() answer, rush)
	for index := range requests {
		requests[index] = func() answer { return request(index) }
	}

	return requests
}

// sound fails on an answer that is the API's own fault, and on a deadlock it logged.
func (s *system) sound(t *testing.T, answers []answer, what string) {
	t.Helper()

	for _, got := range answers {
		assert.Less(t, got.status, http.StatusInternalServerError, "%s: %s", what, got.body)
		assert.NotContains(t, got.body, "INTERNAL", what)
	}

	for line := range strings.SplitSeq(s.log.String(), "\n") {
		if strings.Contains(line, `40P01`) {
			t.Fatalf("deadlock in %s: %s", what, line)
		}
	}
}

// outcome is an answer in one word: the status, with the refusal's code.
func outcome(t *testing.T, got answer) string {
	t.Helper()

	if got.status == http.StatusNoContent || got.status == http.StatusCreated {
		return strconv.Itoa(got.status)
	}

	return strings.TrimSpace(fmt.Sprintf("%d %s", got.status, got.code(t)))
}

func tally(t *testing.T, answers []answer) map[string]int {
	t.Helper()

	found := map[string]int{}
	for _, got := range answers {
		found[outcome(t, got)]++
	}

	return found
}

// cast is an owner who is signed in, and a way to make people.
type cast struct {
	*journey

	people int
}

func newCast(t *testing.T) *cast {
	t.Helper()

	story := &cast{journey: &journey{system: newSystem(t)}}
	story.ownerSignsIn(t)

	return story
}

type actor struct {
	id, mail string
	browser  *browser
}

func (c *cast) mail() string {
	c.people++

	return fmt.Sprintf("canary.person%04d@gmail.com", c.people)
}

// student is invited by the owner and accepts.
func (c *cast) student(t *testing.T) actor {
	t.Helper()

	made := actor{mail: c.mail(), browser: c.fresh()}
	c.owner = c.owner.elsewhere()
	token := c.invitePerson(t, made.mail, studentName)
	got := made.browser.post(t, "/invites/accept", acceptance(token))
	require.Equal(t, http.StatusNoContent, got.status, got.body)
	made.id = made.browser.viewer(t).ID

	return made
}

func (c *cast) promote(t *testing.T, person actor) {
	t.Helper()

	_, err := c.admin.Exec(t.Context(), "update courseflow.users set role = 'owner' where id = $1", person.id)
	require.NoError(t, err)
}

func (c *cast) signInToken(t *testing.T, person string) string {
	t.Helper()

	var made struct {
		URL string `json:"url"`
	}

	c.owner = c.owner.elsewhere()
	c.owner.data(t, "CreateSignInLink", map[string]any{"personId": person}, "createSignInLink", &made)

	return c.linkToken(t, made.URL)
}

func deviceCode(t *testing.T, who *browser) string {
	t.Helper()

	got := who.elsewhere().post(t, "/device-links", map[string]any{})
	require.Equal(t, http.StatusCreated, got.status, got.body)

	var made struct {
		Code string `json:"code"`
	}

	got.decode(t, &made)

	return made.Code
}

func (c *cast) classToken(t *testing.T, uses int) string {
	t.Helper()

	var made newInvite

	c.owner = c.owner.elsewhere()
	c.owner.data(t, "CreateClassLink", map[string]any{"input": map[string]any{
		"label": "Batch", "maxUses": uses, "validDays": 1, "courseIds": []string{"os_full"},
	}}, "createClassLink", &made)

	return c.linkToken(t, made.URL)
}

// waiting counts the connections that wait for a lock.
func waiting(t *testing.T, watcher *pgx.Conn) int {
	t.Helper()

	var found int

	err := watcher.QueryRow(context.Background(), `select count(*) from pg_stat_activity
		where datname = current_database() and wait_event_type = 'Lock'`).Scan(&found)
	if err != nil {
		return -1
	}

	return found
}

func (s *system) connect(t *testing.T) *pgx.Conn {
	t.Helper()

	connection, err := pgx.Connect(t.Context(), s.database)
	require.NoError(t, err)
	t.Cleanup(func() { assert.NoError(t, connection.Close(context.WithoutCancel(t.Context()))) })

	return connection
}

// lineUpBehind takes a lock, lines the requests up behind it one after another, and lets go.
func (s *system) lineUpBehind(t *testing.T, lock string, requests ...func() answer) []answer {
	t.Helper()

	watcher, holder := s.connect(t), s.connect(t)

	holding, err := holder.Begin(t.Context())
	require.NoError(t, err)
	_, err = holding.Exec(t.Context(), lock)
	require.NoError(t, err)

	answered := make([]chan answer, len(requests))
	for index, request := range requests {
		answered[index] = make(chan answer, 1)

		go func() { answered[index] <- request() }()

		require.Eventually(t, func() bool { return waiting(t, watcher) == index+1 },
			10*time.Second, 10*time.Millisecond, "request %d does not wait", index+1)
	}

	require.NoError(t, holding.Commit(t.Context()))

	answers := make([]answer, len(requests))
	for index := range answered {
		answers[index] = <-answered[index]
	}

	return answers
}

// rewire replaces the handler with one on another address of the database, with other settings or other work for a
// password.
func (s *system) rewire(t *testing.T, database string, hashing passwords.Settings, more ...string) {
	t.Helper()

	config, err := loadConfig(environment(database, more...))
	require.NoError(t, err)

	logger := logging.New(s.log, logging.Options{Service: "api", Release: "test", Level: slog.LevelInfo})
	opened, err := openDatabase(t.Context(), config, logger)
	require.NoError(t, err)
	t.Cleanup(opened.Close)

	s.handler, err = newHandler(config, opened, logger, hashing)
	require.NoError(t, err)
}

// ask reads the session and gives the status, and can be given up.
func (s *system) ask(ctx context.Context, who *browser) int {
	request := httptest.NewRequestWithContext(ctx, http.MethodGet, "/api/v1/session", http.NoBody)
	request.RemoteAddr = who.address
	request.Header.Set(headerSecret, proxySecret)

	for name, value := range who.cookies {
		request.AddCookie(&http.Cookie{Name: name, Value: value}) //nolint:gosec // What a browser sends back.
	}

	recorder := httptest.NewRecorder()
	s.handler.ServeHTTP(recorder, request)

	return recorder.Code
}

// whileLocked lets a request wait in the database, does something to it, and gives its answer.
func (s *system) whileLocked(t *testing.T, then func(), request func() answer) answer {
	t.Helper()

	watcher := s.connect(t)
	holding, err := s.connect(t).Begin(t.Context())
	require.NoError(t, err)
	_, err = holding.Exec(t.Context(), "lock table courseflow.login_sessions")
	require.NoError(t, err)

	done := make(chan answer, 1)

	go func() { done <- request() }()

	require.Eventually(t, func() bool { return waiting(t, watcher) == 1 }, 10*time.Second, 10*time.Millisecond)
	then()

	got := <-done

	require.NoError(t, holding.Commit(t.Context()))

	return got
}
