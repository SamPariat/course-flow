//go:build integration

package bootstrap

import (
	"context"
	"log/slog"
	"net/http"
	"slices"
	"sync"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/adapters/outbound/postgres"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/platform/logging"
)

// guess is one kind of code, with how a wrong one is sent and how many a caller may send.
type guess struct {
	path, code string
	tries      int
}

func deviceGuess() guess { return guess{path: "/device-links/redeem", code: "ZZZZ-ZZZZ", tries: 20} }

func ownerGuess() guess {
	return guess{path: "/owner/session", code: "canary-wrong-owner-code", tries: 5}
}

func (g guess) send(t *testing.T, who *browser) string {
	t.Helper()

	return outcome(t, who.post(t, g.path, map[string]any{"code": g.code}))
}

// all uses up every try of this kind, each of which is compared.
func (g guess) all(t *testing.T, who *browser) {
	t.Helper()

	for index := range g.tries {
		require.Equal(t, "404 LINK_UNKNOWN", g.send(t, who), "try %d", index+1)
	}
}

func TestEachKindOfCodeHasItsOwnTries(t *testing.T) {
	t.Parallel()

	for name, test := range map[string]struct{ first, other guess }{
		"device codes": {deviceGuess(), ownerGuess()},
		"owner codes":  {ownerGuess(), deviceGuess()},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()

			system := newSystem(t)
			who := system.browserAt("203.0.113.8:4000")

			test.first.all(t, who)
			assert.Equal(t, "429 TOO_MANY_REQUESTS", test.first.send(t, who))

			// The other kind has all of its own, also after a restart, and the first stays used up.
			system.freshAllowances()
			test.other.all(t, who)
			assert.Equal(t, "429 TOO_MANY_REQUESTS", test.other.send(t, who))
			assert.Equal(t, "429 TOO_MANY_REQUESTS", test.first.send(t, who))
		})
	}
}

// Waiting for a try that may come back must not let anybody compare more codes, of either kind.
func TestManyWrongCodesAtOnceAreComparedNoMoreThanThereAreTries(t *testing.T) {
	t.Parallel()

	system := newSystem(t)
	requests := make([]func() answer, 0, 40)
	kinds := []guess{deviceGuess(), ownerGuess()}
	found := make([][]answer, len(kinds))

	var group sync.WaitGroup

	for index, kind := range kinds {
		requests = requests[:0]

		for range 30 {
			who := system.browserAt("203.0.113.9:4000")

			requests = append(requests, func() answer {
				return who.post(t, kind.path, map[string]any{"code": kind.code})
			})
		}

		sent := slices.Clone(requests)

		group.Go(func() { found[index] = atOnce(sent...) })
	}

	group.Wait()

	for index, kind := range kinds {
		assert.Equal(t, map[string]int{"404 LINK_UNKNOWN": kind.tries, "429 TOO_MANY_REQUESTS": 30 - kind.tries},
			tally(t, found[index]), kind.path)
	}
}

// Somebody who leaves while their try waits for another to come back is not waited for.
func TestAWaitForATryEndsWhenTheCallerLeaves(t *testing.T) {
	t.Parallel()

	system := newSystem(t)
	who := system.browserAt("203.0.113.10:4000")
	deviceGuess().all(t, who)

	database, err := postgres.Open(t.Context(), logging.NewSecret(system.database),
		postgres.Limits{MaxConnections: 1}, slog.New(slog.DiscardHandler))
	require.NoError(t, err)
	t.Cleanup(database.Close)

	ctx, leave := context.WithTimeout(t.Context(), 200*time.Millisecond)
	defer leave()

	started := time.Now()
	_, _, err = postgres.NewAttempts(database).Take(ctx, identity.DeviceCodeGuess, "203.0.113.10", time.Now())

	require.ErrorIs(t, err, context.DeadlineExceeded)
	assert.Less(t, time.Since(started), 2*time.Second)
	assert.Equal(t, http.StatusTooManyRequests,
		who.post(t, "/device-links/redeem", map[string]any{"code": "ZZZZ-ZZZZ"}).status)
}
