//go:build integration

// cspell:words testpackage plpgsql errcode

package bootstrap //nolint:testpackage // It uses the harness, which is inside the package.

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"net/url"
	"sync/atomic"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/adapters/outbound/passwords"
	"github.com/SamPariat/course-flow/apps/api/internal/platform/logging"
)

// tap passes everything on to the database. Once armed, it waits for the first message, and then the second, that hold
// the two words it was given. It holds back the database's answer to the second and says so: the database has done it,
// and the API has not heard.
type tap struct {
	first, second string
	armed         atomic.Bool
	reached       chan struct{}
}

func (p *tap) wire(t *testing.T, story *cast) {
	t.Helper()

	address, err := url.Parse(story.database)
	require.NoError(t, err)

	address.Host = p.listen(t, address.Host)
	story.rewire(t, address.String(), cheap())
}

func (p *tap) listen(t *testing.T, target string) string {
	t.Helper()

	var listen net.ListenConfig

	listener, err := listen.Listen(t.Context(), "tcp", "127.0.0.1:0")
	require.NoError(t, err)
	t.Cleanup(func() { assert.NoError(t, listener.Close()) })

	ctx := context.WithoutCancel(t.Context())

	go func() {
		for {
			from, failed := listener.Accept()
			if failed != nil {
				return
			}

			var dial net.Dialer

			to, failed := dial.DialContext(ctx, "tcp", target)
			if failed != nil {
				_ = from.Close()

				continue
			}

			p.join(from, to)
		}
	}()

	return listener.Addr().String()
}

func (p *tap) join(from, to net.Conn) {
	var begun, hold atomic.Bool

	go pipe(to, from, func(sent []byte) {
		if p.armed.Load() && bytes.Contains(sent, []byte(p.first)) {
			begun.Store(true)
		}

		if begun.Load() && bytes.Contains(sent, []byte(p.second)) && p.armed.CompareAndSwap(true, false) {
			hold.Store(true)
		}
	})
	go pipe(from, to, func([]byte) {
		if hold.CompareAndSwap(true, false) {
			p.reached <- struct{}{}

			// Long enough for the caller to be gone.
			time.Sleep(time.Second)
		}
	})
}

// pipe copies one way, showing each piece to seen before it is passed on.
func pipe(to, from net.Conn, seen func([]byte)) {
	defer func() { _ = to.Close() }()

	buffer := make([]byte, 32<<10)

	for {
		read, err := from.Read(buffer)
		if read > 0 {
			seen(buffer[:read])

			if _, failed := to.Write(buffer[:read]); failed != nil {
				return
			}
		}

		if err != nil {
			return
		}
	}
}

// The caller hangs up between the database keeping the count of a try and the API hearing of it. Ten of these and
// the right password is refused for a quarter of an hour.
func TestACallerWhoLeavesAsATryIsCountedGetsItBack(t *testing.T) {
	t.Parallel()

	story := newCast(t)
	student := story.student(t)

	between := &tap{
		first:   "name: AddWrongCode",
		second:  "commit",
		armed:   atomic.Bool{},
		reached: make(chan struct{}, 1),
	}
	status := between.leaveThere(t, story, student.mail)

	require.Equal(t, logging.StatusCallerLeft, status)
	assert.Zero(t, story.tries(t))
}

// leaveThere signs in through the tap, and hangs up when the tap has got there.
func (p *tap) leaveThere(t *testing.T, story *cast, mail string) int {
	t.Helper()
	p.wire(t, story)

	ctx, leave := context.WithCancel(t.Context())
	defer leave()

	p.armed.Store(true)

	go func() {
		<-p.reached
		leave()
	}()

	return story.fresh().postUntil(ctx, t, "/session", map[string]any{"email": mail, "password": password})
}

func TestACallerWhoLeavesWhileAnUnknownAddressIsReadIsNotOurFailure(t *testing.T) {
	t.Parallel()

	story := newCast(t)
	between := &tap{
		first: "name: FindAccount :one", second: "name: FindAccount :one",
		armed: atomic.Bool{}, reached: make(chan struct{}, 1),
	}

	assert.Equal(t, logging.StatusCallerLeft, between.leaveThere(t, story, "canary.nobody@example.com"))
	assert.NotContains(t, story.log.String(), `"level":"ERROR"`)
}

// postUntil sends a request whose caller is there as long as ctx is, and gives the status.
func (b *browser) postUntil(ctx context.Context, t *testing.T, path string, body any) int {
	t.Helper()

	encoded, err := json.Marshal(body)
	require.NoError(t, err)

	request := httptest.NewRequestWithContext(ctx, http.MethodPost, "/api/v1"+path, bytes.NewReader(encoded))
	request.RemoteAddr = b.address
	request.Header.Set(headerSecret, proxySecret)
	request.Header.Set("Origin", siteURL)
	request.Header.Set("Content-Type", "application/json")

	recorder := httptest.NewRecorder()
	b.system.handler.ServeHTTP(recorder, request)

	return recorder.Code
}

func (s *system) tries(t *testing.T) int {
	t.Helper()

	return s.count(t, "select count(*) from courseflow.wrong_codes")
}

// The hash is made cheap enough to be quick and dear enough that a queue forms.
func dear() passwords.Settings {
	return passwords.Settings{MemoryKiB: 19 * 1024, Rounds: 2, Lanes: 1, AtOnce: 2, Wait: time.Minute, Reserve: 0}
}

func TestCallersWhoLeaveWhileWaitingForATurnLoseNeitherTurnsNorTries(t *testing.T) {
	t.Parallel()

	story := newCast(t)
	student := story.student(t)
	story.rewire(t, story.database, dear())

	// Nobody has these addresses, so each is compared as dearly as new hashes are, and all of them are wrong.
	const waiting = 40

	ctx, leave := context.WithCancel(t.Context())
	defer leave()

	requests := make([]func() answer, 0, waiting+1)
	for index := range waiting {
		who := story.fresh()

		requests = append(requests, func() answer {
			status := who.postUntil(ctx, t, "/session",
				map[string]any{"email": fmt.Sprintf("canary.nobody%d@example.com", index), "password": password})

			return answer{status: status, header: nil, body: ""}
		})
	}

	// They leave once each has its three tries counted and is waiting or being compared.
	watcher := story.connect(t)

	requests = append(requests, func() answer {
		assert.Eventually(t, func() bool {
			var taken int

			failed := watcher.QueryRow(t.Context(), "select count(*) from courseflow.wrong_codes").Scan(&taken)

			return failed == nil && taken >= 3*waiting
		}, 20*time.Second, time.Millisecond)
		// Time for the answer to the last count to reach the API: leaving before that is the bug below.
		time.Sleep(100 * time.Millisecond)
		leave()

		return answer{status: 0, header: nil, body: ""}
	})

	wrong, left := 0, 0

	for _, got := range atOnce(requests...)[:waiting] {
		switch got.status {
		case http.StatusForbidden:
			wrong++
		// The 500 is TestACallerWhoLeavesWhileAnUnknownAddressIsReadIsNotOurFailure.
		case logging.StatusCallerLeft, http.StatusInternalServerError:
			left++
		default:
		}
	}

	require.Equal(t, waiting, wrong+left)
	require.Positive(t, left, "nobody left")
	// Those who left while waiting were not compared, and the others were wrong.
	assert.Equal(t, 3*wrong, story.tries(t))

	begin := time.Now()

	story.fresh().entered(t, student.mail)
	assert.Less(t, time.Since(begin), 5*time.Second)
}

func TestTheWindowForWrongPasswordsEnds(t *testing.T) {
	t.Parallel()

	story := newCast(t)
	student := story.student(t)
	who := story.fresh()

	for range 10 {
		require.Equal(t, "403 WRONG_PASSWORD", outcome(t, who.signIn(t, student.mail, wrongPassword)))
	}

	require.Equal(t, "429 TOO_MANY_REQUESTS", outcome(t, who.signIn(t, student.mail, password)))

	story.exec(t, "update courseflow.wrong_codes set at = at - interval '14 minutes 50 seconds'")
	require.Equal(t, "429 TOO_MANY_REQUESTS", outcome(t, who.signIn(t, student.mail, password)))

	story.exec(t, "update courseflow.wrong_codes set at = at - interval '10 seconds'")
	who.entered(t, student.mail)
	assert.Zero(t, story.tries(t), "the old ones are cleared and the right one is given back")
}

// Refused for its status, or because nobody had room to compare it: neither is a wrong guess.
func TestTriesComeBackWhenTheAnswerIsNotWrongPassword(t *testing.T) {
	t.Parallel()

	story := newCast(t)
	student := story.student(t)
	story.exec(t, "update courseflow.users set status = 'suspended' where id = '"+student.id+"'")

	require.Equal(t, "403 SUSPENDED", outcome(t, story.fresh().signIn(t, student.mail, password)))
	assert.Zero(t, story.tries(t))

	story.rewire(t, story.database, passwords.Settings{
		MemoryKiB: 19 * 1024, Rounds: 2, Lanes: 1, AtOnce: 1, Wait: time.Millisecond,
	})

	requests := make([]func() answer, 0, 8)
	for range cap(requests) {
		who := story.fresh()

		requests = append(requests, func() answer { return who.signIn(t, "canary.nobody@example.com", password) })
	}

	found := tally(t, atOnce(requests...))
	require.Positive(t, found["429 TOO_MANY_REQUESTS"], "%v", found)
	assert.Equal(t, 3*found["403 WRONG_PASSWORD"], story.tries(t), "%v", found)
}
