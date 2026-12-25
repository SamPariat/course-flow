//go:build integration

// cspell:words rolname testpackage

package bootstrap //nolint:testpackage // It uses the harness, which is inside the package.

import (
	"context"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// signInTo is a sign-in sent to the running program. It gives the status, or 0 when the line broke.
func (p *process) signInTo(ctx context.Context, mail string) int {
	body := fmt.Sprintf(`{"email":%q,"password":%q}`, mail, password)

	request, err := http.NewRequestWithContext(ctx, http.MethodPost, "http://"+p.address+"/api/v1/session",
		strings.NewReader(body))
	if err != nil {
		return 0
	}

	request.Header.Set("Origin", "http://localhost:1")
	request.Header.Set("Content-Type", "application/json")

	response, err := http.DefaultClient.Do(request)
	if err != nil {
		return 0
	}

	_, _ = io.Copy(io.Discard, response.Body)
	_ = response.Body.Close()

	return response.StatusCode
}

func countTries(t *testing.T, watcher *pgx.Conn) int {
	t.Helper()

	var found int

	// The table is not there until the program has migrated.
	if err := watcher.QueryRow(t.Context(), "select count(*) from courseflow.wrong_codes").Scan(&found); err != nil {
		return -1
	}

	return found
}

// Sign-ins to addresses nobody has, held up in the database, and then the program is told to stop. Each is answered,
// and counted once for each of its three counts, as a wrong password is.
func TestAStopWithPasswordWorkWaitingAnswersEveryone(t *testing.T) {
	t.Parallel()

	database := emptyDatabase(t)
	api := launch(t, database).up(t)
	system := &system{database: database}
	watcher := system.connect(t)

	const waiting = 20

	statuses := make(chan int, waiting)
	for index := range waiting {
		go func() {
			statuses <- api.signInTo(t.Context(), fmt.Sprintf("canary.nobody%d@example.com", index))
		}()
	}

	require.Eventually(t, func() bool { return countTries(t, watcher) > 0 }, 20*time.Second, time.Millisecond)
	api.signal(t)

	found := map[int]int{}
	for range waiting {
		found[<-statuses]++
	}

	require.True(t, api.exitsWithin(30*time.Second), "%s", api.log)
	assert.Zero(t, api.command.ProcessState.ExitCode(), api.log)
	// Those that arrived after the stop were not taken in, and cost nothing.
	assert.Equal(t, 3*found[http.StatusForbidden], countTries(t, watcher), "%v", found)
	assert.Equal(t, waiting, found[http.StatusForbidden]+found[0], "%v", found)
}

// The time to stop is up while requests still wait for the database. Their callers got no answer and compared nothing.
func TestAStopThatRunsOutOfTimeKeepsNoTry(t *testing.T) {
	t.Parallel()

	database := emptyDatabase(t)
	api := launch(t, database, "SHUTDOWN_TIMEOUT=1s").up(t)
	system := &system{database: database}
	watcher := system.connect(t)

	// Holding the passwords makes each request stop after its tries are counted.
	holding, err := system.connect(t).Begin(t.Context())
	require.NoError(t, err)
	_, err = holding.Exec(t.Context(), "lock table courseflow.passwords")
	require.NoError(t, err)

	const stuck = 6

	for index := range stuck {
		go api.signInTo(context.WithoutCancel(t.Context()), fmt.Sprintf("canary.nobody%d@example.com", index))
	}

	require.Eventually(t, func() bool { return waiting(t, watcher) == stuck }, 20*time.Second, 10*time.Millisecond)
	api.signal(t)
	require.True(t, api.exitsWithin(10*time.Second), "%s", api.log)
	require.NoError(t, holding.Commit(t.Context()))

	assert.Zero(t, countTries(t, watcher))
}

// A database that takes the connection and then says nothing, one that refuses the login, and one where this login may
// read but not make anything.
func TestTheSettingsCommandAgainstADatabaseThatIsNoUse(t *testing.T) {
	t.Parallel()

	system := newSystem(t)
	address, err := url.Parse(system.database)
	require.NoError(t, err)

	system.exec(t, `do $$ begin
		if not exists (select 1 from pg_roles where rolname = 'canary_visitor') then
			create role canary_visitor login password 'canary-password';
		end if;
	end $$`)

	as := func(user, typed string) string {
		other := *address
		other.User = url.UserPassword(user, typed)

		return other.String()
	}

	asleep := *address
	asleep.Host = silent(t)

	run := func(database, command string) (int, string, time.Duration) {
		out := new(lockedBuffer)

		ctx, cancel := context.WithTimeout(t.Context(), 40*time.Second)
		defer cancel()

		begin := time.Now()
		code := NewCLI(
			out,
			[]string{"DATABASE_URL=" + database, "SITE_URL=http://localhost"},
		).Run(ctx, []string{command})

		assert.NotContains(t, out.String(), "canary-password")

		return code, out.String(), time.Since(begin)
	}

	code, said, took := run(asleep.String(), "settings")
	assert.Equal(t, exitFailed, code, said)
	assert.Contains(t, said, "DATABASE_URL")
	assert.InDelta(t, tryWithin.Seconds(), took.Seconds(), 3)

	code, said, took = run(as("canary_visitor", "canary-wrong"), "settings")
	assert.Equal(t, exitFailed, code, said)
	assert.Contains(t, said, "DATABASE_URL")
	assert.Less(t, took, 5*time.Second)

	// The command only connects, as the milestone says. The start then fails at once and says what it was doing.
	code, said, _ = run(as("canary_visitor", "canary-password"), "settings")
	assert.Equal(t, exitOK, code, said)

	code, said, took = run(as("canary_visitor", "canary-password"), "migrate")
	assert.Equal(t, exitFailed, code, said)
	assert.Contains(t, said, "prepare schema")
	assert.Less(t, took, 5*time.Second)
}

// silent takes connections and never says a word, as a database does that is still waking.
func silent(t *testing.T) string {
	t.Helper()

	var listen net.ListenConfig

	listener, err := listen.Listen(t.Context(), "tcp", "127.0.0.1:0")
	require.NoError(t, err)
	t.Cleanup(func() { assert.NoError(t, listener.Close()) })

	go func() {
		var held []net.Conn

		for {
			conn, failed := listener.Accept()
			if failed != nil {
				for _, one := range held {
					_ = one.Close()
				}

				return
			}

			held = append(held, conn)
		}
	}()

	return listener.Addr().String()
}
