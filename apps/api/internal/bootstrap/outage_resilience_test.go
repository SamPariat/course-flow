//go:build integration

// cspell:words datname testpackage

package bootstrap //nolint:testpackage // It uses the harness, which is inside the package.

import (
	"context"
	"io"
	"net"
	"net/http"
	"net/url"
	"sync"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// wire stands between the API and its database, and can be pulled out and put back.
type wire struct {
	listener net.Listener
	target   string

	mu    sync.Mutex
	down  bool
	conns []net.Conn
}

func newWire(t *testing.T, target string) *wire {
	t.Helper()

	var listen net.ListenConfig

	listener, err := listen.Listen(t.Context(), "tcp", "127.0.0.1:0")
	require.NoError(t, err)

	made := &wire{listener: listener, target: target}

	go made.serve(context.WithoutCancel(t.Context()))

	t.Cleanup(func() {
		assert.NoError(t, listener.Close())
		made.pull()
	})

	return made
}

func (w *wire) serve(ctx context.Context) {
	for {
		from, err := w.listener.Accept()
		if err != nil {
			return
		}

		var dial net.Dialer

		to, err := dial.DialContext(ctx, "tcp", w.target)

		w.mu.Lock()
		if err != nil || w.down {
			w.mu.Unlock()

			_ = from.Close()

			continue
		}

		w.conns = append(w.conns, from, to)
		w.mu.Unlock()

		go func() { _, _ = io.Copy(to, from); _ = to.Close() }()
		go func() { _, _ = io.Copy(from, to); _ = from.Close() }()
	}
}

func (w *wire) pull() {
	w.mu.Lock()
	defer w.mu.Unlock()

	w.down = true
	for _, conn := range w.conns {
		_ = conn.Close()
	}

	w.conns = nil
}

func (w *wire) putBack() {
	w.mu.Lock()
	defer w.mu.Unlock()

	w.down = false
}

// behindAWire is the system with its API reaching the database through a wire.
func behindAWire(t *testing.T, more ...string) (*cast, *wire) {
	t.Helper()

	story := newCast(t)

	address, err := url.Parse(story.database)
	require.NoError(t, err)

	between := newWire(t, address.Host)
	address.Host = between.listener.Addr().String()
	story.rewire(t, address.String(), cheap(), more...)

	return story, between
}

func get(t *testing.T, who *browser, path string) answer {
	t.Helper()

	return who.send(t, http.MethodGet, path, nil)
}

func TestTheDatabaseGoesAwayAndComesBack(t *testing.T) {
	t.Parallel()

	story, between := behindAWire(t)
	who := story.owner

	require.NotEmpty(t, who.viewer(t).ID)
	between.pull()

	for range 3 {
		got := get(t, who, "/api/v1/session")
		assert.Equal(t, http.StatusInternalServerError, got.status, got.body)
		assert.Equal(t, "INTERNAL", got.code(t))
		assert.NotEmpty(t, who.cookies, "an outage signs nobody out")
	}

	assert.Equal(t, http.StatusOK, get(t, who, "/healthz").status)
	assert.Equal(t, http.StatusServiceUnavailable, get(t, who, "/readyz").status)

	between.putBack()

	assert.Equal(t, http.StatusOK, get(t, who, "/readyz").status)
	assert.NotEmpty(t, who.viewer(t).ID)
}

// The connection drops while a request waits in the database.
func TestTheDatabaseDropsARequestHalfWay(t *testing.T) {
	t.Parallel()

	story, between := behindAWire(t)
	answers := story.whileLocked(t, between.pull, func() answer { return get(t, story.owner, "/api/v1/session") })

	assert.Equal(t, http.StatusInternalServerError, answers.status, answers.body)
	between.putBack()
	assert.NotEmpty(t, story.owner.viewer(t).ID)
}

func TestATransactionThatTheDatabaseEndsIsAnswered(t *testing.T) {
	t.Parallel()

	story := newCast(t)
	answered := story.whileLocked(t, func() {
		_, err := story.admin.Exec(t.Context(), `select pg_terminate_backend(pid) from pg_stat_activity
			where datname = current_database() and wait_event_type = 'Lock'`)
		assert.NoError(t, err)
	}, func() answer { return get(t, story.owner, "/api/v1/session") })

	assert.Equal(t, http.StatusInternalServerError, answered.status, answered.body)
	assert.NotEmpty(t, story.owner.viewer(t).ID)
}

func TestACallerWhoGivesUpFreesTheConnection(t *testing.T) {
	t.Parallel()

	story := newCast(t)
	story.rewire(t, story.database, cheap(), "DATABASE_POOL=1")

	holding, err := story.connect(t).Begin(t.Context())
	require.NoError(t, err)
	_, err = holding.Exec(t.Context(), "lock table courseflow.login_sessions")
	require.NoError(t, err)

	watcher := story.connect(t)
	ctx, leave := context.WithCancel(t.Context())
	done := make(chan int, 1)

	go func() { done <- story.ask(ctx, story.owner) }()

	require.Eventually(t, func() bool { return waiting(t, watcher) == 1 }, 10*time.Second, 10*time.Millisecond)
	leave()
	assert.Equal(t, 499, <-done)
	require.NoError(t, holding.Commit(t.Context()))
	assert.NotEmpty(t, story.owner.viewer(t).ID)
}

func TestOneConnectionIsEnoughForEverything(t *testing.T) {
	t.Parallel()

	story := newCast(t)
	story.rewire(t, story.database, cheap(), "DATABASE_POOL=1")

	student := story.student(t)
	token := story.classToken(t, 100)

	requests := make([]func() answer, 0, 30)

	for range 10 {
		mail := story.mail()
		who := story.fresh()
		// One for each: a new code ends the one before.
		code := deviceCode(t, story.student(t).browser)

		requests = append(requests,
			func() answer { return who.post(t, "/invites/accept", joining(token, mail)) },
			func() answer { return story.fresh().post(t, "/device-links/redeem", map[string]any{"code": code}) },
			func() answer { return student.browser.elsewhere().run(t, "Viewer", nil) })
	}

	answers := atOnce(requests...)
	story.sound(t, answers, "one connection")
	assert.Equal(t, map[string]int{"204": 20, "200": 10}, tally(t, answers))
}

// The database takes the request and says nothing: a lock here, a lost network or a paused project in life. The API
// gives up on writing the answer after 30 seconds, so the work should have been given up by then.
func TestARequestIsGivenUpWhenTheDatabaseDoesNotAnswer(t *testing.T) {
	t.Parallel()

	story := newCast(t)
	// With one connection, the next request is answered only if this one gave it back.
	story.rewire(t, story.database, cheap(), "DATABASE_POOL=1")

	holding, err := story.connect(t).Begin(t.Context())
	require.NoError(t, err)
	_, err = holding.Exec(t.Context(), "lock table courseflow.login_sessions")
	require.NoError(t, err)

	done := make(chan int, 1)

	go func() { done <- story.ask(t.Context(), story.owner) }()

	select {
	case status := <-done:
		assert.Equal(t, http.StatusInternalServerError, status)
		assert.Contains(t, story.log.String(), `"level":"ERROR"`)
		require.NoError(t, holding.Commit(t.Context()))
		assert.Equal(t, http.StatusOK, story.ask(t.Context(), story.owner))
	case <-time.After(35 * time.Second):
		t.Error("still waiting after 35 seconds")
		require.NoError(t, holding.Commit(t.Context()))
		<-done
	}
}

// Every connection taken: the process is alive, and says it is not ready.
func TestAFullPoolIsAliveButNotReady(t *testing.T) {
	t.Parallel()

	story := newCast(t)
	story.rewire(t, story.database, cheap(), "DATABASE_POOL=1")

	holding, err := story.connect(t).Begin(t.Context())
	require.NoError(t, err)
	_, err = holding.Exec(t.Context(), "lock table courseflow.login_sessions")
	require.NoError(t, err)

	watcher := story.connect(t)
	done := make(chan int, 1)

	go func() { done <- story.ask(t.Context(), story.owner) }()

	require.Eventually(t, func() bool { return waiting(t, watcher) == 1 }, 10*time.Second, 10*time.Millisecond)
	assert.Equal(t, http.StatusOK, get(t, story.fresh(), "/healthz").status)
	assert.Equal(t, http.StatusServiceUnavailable, get(t, story.fresh(), "/readyz").status)
	require.NoError(t, holding.Commit(t.Context()))
	assert.Equal(t, http.StatusOK, <-done)
}
