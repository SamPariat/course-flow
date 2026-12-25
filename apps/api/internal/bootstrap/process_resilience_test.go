//go:build integration

// cspell:words datname gochecknoglobals testpackage usetesting

package bootstrap //nolint:testpackage // It uses the harness, which is inside the package.

import (
	"bufio"
	"context"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// binary builds the program once for all these tests.
var binary = struct { //nolint:gochecknoglobals // Built once for every test.
	once sync.Once
	path string
	out  []byte
	err  error
}{}

func build(t *testing.T) string {
	t.Helper()

	binary.once.Do(func() {
		// Not t.TempDir, which goes when the first test that built it ends.
		dir, err := os.MkdirTemp("", "resilience-api-") //nolint:usetesting // See above.
		if err != nil {
			binary.err = err

			return
		}

		binary.path = filepath.Join(dir, "api")
		binary.out, binary.err = exec.CommandContext( //nolint:gosec // Fixed words and a folder of our own.
			context.WithoutCancel(t.Context()),
			"go", "build", "-o", binary.path, "../../cmd/api").CombinedOutput()
	})
	require.NoError(t, binary.err, string(binary.out))

	return binary.path
}

// process is the real program, running.
type process struct {
	command *exec.Cmd
	address string
	log     *lockedBuffer
	exited  chan struct{}
}

func freePort(t *testing.T) int {
	t.Helper()

	var listen net.ListenConfig

	listener, err := listen.Listen(t.Context(), "tcp", "127.0.0.1:0")
	require.NoError(t, err)

	address, ok := listener.Addr().(*net.TCPAddr)
	require.True(t, ok)
	require.NoError(t, listener.Close())

	return address.Port
}

func launch(t *testing.T, database string, more ...string) *process {
	t.Helper()

	port := freePort(t)
	made := &process{
		address: "127.0.0.1:" + strconv.Itoa(port), log: new(lockedBuffer), exited: make(chan struct{}),
	}
	made.command = exec.CommandContext(context.WithoutCancel(t.Context()), build(t)) //nolint:gosec // Our own build.

	made.command.Env = append([]string{
		"DATABASE_URL=" + database,
		"PORT=" + strconv.Itoa(port),
		"SITE_URL=http://localhost:1",
		"COOKIE_SECURE=false",
		"OWNER_SETUP_CODE=" + ownerCode,
	}, more...)
	made.command.Stdout, made.command.Stderr = made.log, made.log
	require.NoError(t, made.command.Start())

	go func() {
		_ = made.command.Wait()
		close(made.exited)
	}()

	t.Cleanup(func() {
		_ = made.command.Process.Kill()
		<-made.exited
	})

	return made
}

func (p *process) up(t *testing.T) *process {
	t.Helper()
	require.Eventually(t, func() bool { return p.status(t, "/healthz") == http.StatusOK },
		20*time.Second, 20*time.Millisecond, "%s", p.log)

	return p
}

func (p *process) status(t *testing.T, path string) int {
	t.Helper()

	request, err := http.NewRequestWithContext(t.Context(), http.MethodGet, "http://"+p.address+path, http.NoBody)
	require.NoError(t, err)

	response, err := http.DefaultClient.Do(request)
	if err != nil {
		return 0
	}

	assert.NoError(t, response.Body.Close())

	return response.StatusCode
}

func (p *process) signal(t *testing.T) {
	t.Helper()
	require.NoError(t, p.command.Process.Signal(syscall.SIGTERM))
}

func (p *process) exitsWithin(limit time.Duration) bool {
	select {
	case <-p.exited:
		return true
	case <-time.After(limit):
		return false
	}
}

// dial writes what a client has to say so far, and leaves the line open.
func (p *process) dial(t *testing.T, said string) net.Conn {
	t.Helper()

	var dialer net.Dialer

	conn, err := dialer.DialContext(t.Context(), "tcp", p.address)
	require.NoError(t, err)
	t.Cleanup(func() { _ = conn.Close() })
	require.NoError(t, conn.SetDeadline(time.Now().Add(45*time.Second)))

	_, err = io.WriteString(conn, said)
	require.NoError(t, err)

	return conn
}

const (
	batch     = `{"release":"a","entries":[{"level":"warn","event":"script_failed"}]}`
	logsStart = "POST /api/v1/client-logs HTTP/1.1\r\nHost: a\r\nOrigin: http://localhost:1\r\n" +
		"Content-Type: application/json\r\nExpect: 100-continue\r\nContent-Length: "
)

// underWay is a request that the API has begun to read: it has said "100 Continue".
func (p *process) underWay(t *testing.T) (net.Conn, *bufio.Reader) {
	t.Helper()

	conn := p.dial(t, logsStart+strconv.Itoa(len(batch))+"\r\n\r\n")
	reader := bufio.NewReader(conn)
	line, err := reader.ReadString('\n')
	require.NoError(t, err)
	require.Contains(t, line, "100 Continue")

	_, err = reader.ReadString('\n')
	require.NoError(t, err)

	return conn, reader
}

func statusLine(t *testing.T, reader *bufio.Reader) string {
	t.Helper()

	line, err := reader.ReadString('\n')
	require.NoError(t, err)

	return strings.TrimSpace(line)
}

func emptyDatabase(t *testing.T) string {
	t.Helper()

	return shared.Empty(t).Reveal()
}

// lockedSessions makes every request that has a session wait, until the returned function is called.
func lockedSessions(t *testing.T, database string) *pgx.Conn {
	t.Helper()

	system := &system{database: database}
	holding, err := system.connect(t).Begin(t.Context())
	require.NoError(t, err)
	_, err = holding.Exec(t.Context(), "lock table courseflow.login_sessions")
	require.NoError(t, err)

	return system.connect(t)
}

const stuckRequest = "GET /api/v1/session HTTP/1.1\r\nHost: a\r\nCookie: courseflow=anything\r\n\r\n"

func TestAStopLetsARequestFinish(t *testing.T) {
	t.Parallel()

	api := launch(t, emptyDatabase(t)).up(t)
	conn, reader := api.underWay(t)

	api.signal(t)
	require.Eventually(t, func() bool { return strings.Contains(api.log.String(), "shutting down") },
		10*time.Second, 10*time.Millisecond)

	_, err := io.WriteString(conn, batch)
	require.NoError(t, err)
	assert.Equal(t, "HTTP/1.1 204 No Content", statusLine(t, reader))
	assert.True(t, api.exitsWithin(10*time.Second))
	assert.Zero(t, api.command.ProcessState.ExitCode(), api.log)
}

func TestTheTimeLimitEndsAStopThoughARequestWaitsForTheDatabase(t *testing.T) {
	t.Parallel()

	database := emptyDatabase(t)
	api := launch(t, database, "SHUTDOWN_TIMEOUT=1s").up(t)
	watcher := lockedSessions(t, database)

	api.dial(t, stuckRequest)
	require.Eventually(t, func() bool { return waiting(t, watcher) == 1 }, 10*time.Second, 10*time.Millisecond)

	api.signal(t)
	assert.True(t, api.exitsWithin(10*time.Second), "still running 10 seconds after a 1 second limit:\n%s", api.log)
}

func TestASecondSignalEndsAStopAtOnce(t *testing.T) {
	t.Parallel()

	api := launch(t, emptyDatabase(t), "SHUTDOWN_TIMEOUT=2m").up(t)
	api.underWay(t)

	api.signal(t)
	require.Eventually(t, func() bool { return strings.Contains(api.log.String(), "shutting down") },
		10*time.Second, 10*time.Millisecond)
	api.signal(t)
	assert.True(t, api.exitsWithin(5*time.Second), "still running after a second signal")
}

func TestAStopWhileAMigrationWaitsItsTurn(t *testing.T) {
	t.Parallel()

	database := emptyDatabase(t)
	system := &system{database: database}
	holding := system.connect(t)
	_, err := holding.Exec(t.Context(), "select pg_advisory_lock(7203114250)")
	require.NoError(t, err)

	watcher := system.connect(t)
	api := launch(t, database)
	require.Eventually(t, func() bool { return waiting(t, watcher) == 1 }, 20*time.Second, 10*time.Millisecond)

	api.signal(t)
	assert.True(t, api.exitsWithin(10*time.Second), "%s", api.log)
}

func TestTwoProgramsStartAtOnceOnAnEmptyDatabaseOnAPoolOfOne(t *testing.T) {
	t.Parallel()

	database := emptyDatabase(t)
	first, second := launch(t, database, "DATABASE_POOL=1"), launch(t, database, "DATABASE_POOL=1")
	first.up(t)
	second.up(t)

	assert.Equal(t, 4, strings.Count(first.log.String()+second.log.String(), `"migration applied"`))
}

// The database may still be waking up, which is why opening it connects to nothing.
func TestTheProgramStaysUpWhileTheDatabaseIsNotThereYet(t *testing.T) {
	t.Parallel()

	api := launch(t, "postgres://owner:password@127.0.0.1:1/db?sslmode=disable")

	assert.False(t, api.exitsWithin(5*time.Second), "%s", api.log)
}

func TestHeadersThatAreTooLargeAreRefused(t *testing.T) {
	t.Parallel()

	api := launch(t, emptyDatabase(t)).up(t)
	conn := api.dial(t, "GET /healthz HTTP/1.1\r\nHost: a\r\nX-Big: "+strings.Repeat("a", 24<<10)+"\r\n\r\n")

	assert.Contains(t, statusLine(t, bufio.NewReader(conn)), "431")
}

// Headers must come within 5 seconds, and the whole request within 30.
func TestASlowClientIsCutOff(t *testing.T) {
	t.Parallel()

	api := launch(t, emptyDatabase(t)).up(t)

	for name, sent := range map[string]struct {
		said  string
		limit time.Duration
	}{
		"headers that never end": {"GET /healthz HTTP/1.1\r\nHost: a\r\n", 5 * time.Second},
		"a body that never ends": {logsStart + "500\r\n\r\n{", 30 * time.Second},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()

			begin := time.Now()
			_, err := io.ReadAll(api.dial(t, sent.said))

			require.NoError(t, err, "the API did not close the connection")
			assert.InDelta(t, sent.limit.Seconds(), time.Since(begin).Seconds(), 3)
			assert.Equal(t, http.StatusOK, api.status(t, "/healthz"))
		})
	}
}

func TestAClientWhoLeavesHalfWayIsNotOurFailure(t *testing.T) {
	t.Parallel()

	api := launch(t, emptyDatabase(t)).up(t)
	conn, _ := api.underWay(t)
	require.NoError(t, conn.Close())

	require.Eventually(t, func() bool { return strings.Contains(api.log.String(), `"route":"/api/v1/client-logs"`) },
		10*time.Second, 10*time.Millisecond)
	assert.NotContains(t, api.log.String(), `"level":"ERROR"`)
}
