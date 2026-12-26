//go:build integration && devtools

// cspell:words testpackage datname

package bootstrap //nolint:testpackage // It uses the harness, which is inside the package.

// The database going away, a caller who leaves, a database that does not answer, and the program stopping, while a
// syllabus is written. It is all there afterwards, or none of it.

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// The most topics a syllabus may have.
const everyTopic = 2000

func manyTopics() string {
	lines := make([]string, 0, everyTopic+1)
	lines = append(lines, "Unit 1")

	for n := range everyTopic {
		lines = append(lines, "- heap number "+strconv.Itoa(n))
	}

	return strings.Join(lines, "\n")
}

// ownerBehindAWire is an owner whose API reaches its database through a wire.
func ownerBehindAWire(t *testing.T) (*cast, *wire, string) {
	t.Helper()

	story := newCast(t)

	address, err := url.Parse(story.database)
	require.NoError(t, err)

	between := newWire(t, address.Host)
	address.Host = between.listener.Addr().String()
	story.rewire(t, address.String(), cheap())

	return story, between, address.String()
}

// stored is what the database has of the os syllabus: its version, its topics, those not removed, and the entries in
// the audit log.
type stored struct{ version, topics, live, audit int }

func (s *system) stored(t *testing.T) stored {
	t.Helper()

	var found stored

	require.NoError(t, s.admin.QueryRow(t.Context(), `select
		coalesce((select version from courseflow.syllabuses where subject_id = 'os'), 0),
		(select count(*) from courseflow.topics where subject_id = 'os'),
		(select count(*) from courseflow.topics where subject_id = 'os' and removed_at is null),
		(select count(*) from courseflow.audit_log where action like 'syllabus.%')`).
		Scan(&found.version, &found.topics, &found.live, &found.audit))

	return found
}

func (j *journey) replacing(t *testing.T, version int, text string) func() answer {
	t.Helper()

	return asks(t, j.owner, importDocument, map[string]any{"s": "os", "v": version, "t": text})
}

// abandoned is a request whose caller gives up after a while, or goes on for ever with no limit.
func (b *browser) abandoned(ctx context.Context, t *testing.T, document string, variables map[string]any) answer {
	t.Helper()

	body, err := json.Marshal(map[string]any{"query": document, "variables": variables})
	require.NoError(t, err)

	request := httptest.NewRequestWithContext(ctx, http.MethodPost, "/api/graphql", bytes.NewReader(body))
	request.RemoteAddr = b.address
	request.Header.Set(headerSecret, proxySecret)
	request.Header.Set("Origin", siteURL)
	request.Header.Set("Content-Type", "application/json")

	for name, value := range b.cookies {
		request.AddCookie(&http.Cookie{Name: name, Value: value}) //nolint:gosec // What a browser sends back.
	}

	recorder := httptest.NewRecorder()
	b.system.handler.ServeHTTP(recorder, request)

	return answer{status: recorder.Code, body: recorder.Body.String()}
}

// The connection is cut after every row was written and before the commit.
func TestTheDatabaseGoingAwayDuringASaveLeavesNothing(t *testing.T) {
	t.Parallel()

	story, between, _ := ownerBehindAWire(t)
	before := story.stored(t)

	for name, request := range map[string]func() answer{
		"an import of everything": story.replacing(t, before.version, manyTopics()),
		"a removal": asks(t, story.owner,
			`mutation($v: Int!) { removeSyllabus(subjectId: "os", baseVersion: $v) { id } }`,
			map[string]any{"v": before.version}),
	} {
		story.freshWire(t, between)

		got := story.heldAt(t, "lock table courseflow.audit_log in exclusive mode", between.pull, request)
		assert.Equal(t, "INTERNAL", got.code(t), "%s: %s", name, got.body)
		assert.Equal(t, before, story.stored(t), name)

		between.putBack()
	}

	story.freshWire(t, between)

	got := story.replacing(t, before.version, manyTopics())()
	require.Empty(t, got.code(t), got.body)
	assert.Equal(t, everyTopic, story.stored(t).live)
}

// freshWire waits until the API reaches its database again.
func (c *cast) freshWire(t *testing.T, between *wire) {
	t.Helper()

	between.putBack()
	eventually(t, func() bool { return get(t, c.owner, "/api/v1/session").status == http.StatusOK },
		"the API does not come back")
}

// Cut at whatever it happens to be doing, again and again.
func TestAnImportCutAtAnyMomentIsAllThereOrNotAtAll(t *testing.T) {
	t.Parallel()

	story, between, through := ownerBehindAWire(t)
	text := manyTopics()
	first := story.stored(t)

	require.Empty(t, story.replacing(t, first.version, "Unit 1\n- paging")().code(t))

	cut := 0

	for wait := range 25 {
		// New connections, so that one that was cut is not tried again, and new allowances.
		between.putBack()
		story.rewire(t, through, cheap())

		before := story.stored(t)

		done := make(chan answer, 1)
		request := story.replacing(t, before.version, text)

		go func() { done <- request() }()

		time.Sleep(time.Duration(wait*6) * time.Millisecond)
		between.pull()

		got := <-done

		between.putBack()

		// The server ends the transaction of a connection that is gone by itself; wait for the lock it held.
		eventually(t, func() bool { return story.openTransactions(t) == 0 }, "a transaction is left open")

		after := story.stored(t)
		if after == before {
			cut++

			assert.NotEmpty(t, got.code(t), "nothing was saved, and the answer says it was")

			continue
		}

		assert.Equal(t, before.version+1, after.version)
		assert.Equal(t, everyTopic, after.live)
		assert.Equal(t, before.audit+1, after.audit)
		story.rewire(t, through, cheap())
		require.Empty(t, story.replacing(t, after.version, "Unit 1\n- paging")().code(t))
	}

	assert.Positive(t, cut, "no import was cut short")
}

func TestACallerWhoLeavesDuringASaveLeavesNothingAndHoldsNothing(t *testing.T) {
	t.Parallel()

	story := newOwner(t)
	before := story.stored(t)
	variables := map[string]any{"s": "os", "v": before.version, "t": manyTopics()}
	ctx, leave := context.WithCancel(t.Context())

	got := story.heldAt(t, "lock table courseflow.audit_log in exclusive mode", func() {
		leave()

		watcher := story.connect(t)
		eventually(t, func() bool { return waiting(t, watcher) == 0 }, "the statement is not cancelled")
	}, func() answer { return story.owner.abandoned(ctx, t, importDocument, variables) })

	assert.NotEmpty(t, got.code(t), got.body)
	assert.Equal(t, before, story.stored(t))

	again := story.owner.query(t, importDocument, variables)
	require.Empty(t, again.code(t), again.body)
}

// Two syllabus texts are read at once. Who comes third waits, and is told to come back when the wait is too long.
func TestTheThirdSyllabusTextWaitsItsTurn(t *testing.T) {
	t.Parallel()

	story := newOwner(t)
	version := story.stored(t).version

	const preview = `{ previewSyllabus(subjectId: "os", text: "Unit 1\n- paging") { units { label } } }`

	watcher := story.connect(t)
	holding, err := story.connect(t).Begin(t.Context())
	require.NoError(t, err)
	_, err = holding.Exec(t.Context(), "lock table courseflow.audit_log in exclusive mode")
	require.NoError(t, err)

	imports := make(chan answer, 2)

	for _, subject := range []string{"os", "cn"} {
		request := asks(t, story.owner, importDocument,
			map[string]any{"s": subject, "v": version, "t": "Unit 1\n- paging"})

		go func() { imports <- request() }()
	}

	eventually(t, func() bool { return waiting(t, watcher) == 2 }, "both imports wait for the database")

	// It gives up after half a second, as the deadline of a request would make it.
	short, cancel := context.WithTimeout(t.Context(), 500*time.Millisecond)
	defer cancel()

	refused := story.owner.abandoned(short, t, preview, nil)
	assert.Equal(t, "TOO_MANY_REQUESTS", refused.code(t), refused.body)

	// What reads no syllabus text does not wait.
	assert.Empty(t, story.owner.query(t, `{ syllabus(subjectId: "adc") { version } }`, nil).code(t))

	third := make(chan answer, 1)
	request := asks(t, story.owner, preview, nil)

	go func() { third <- request() }()

	select {
	case got := <-third:
		t.Fatalf("the third did not wait: %s", got.body)
	case <-time.After(300 * time.Millisecond):
	}

	require.NoError(t, holding.Commit(t.Context()))

	for _, got := range []answer{<-imports, <-imports, <-third} {
		assert.Empty(t, got.code(t), got.body)
	}
}

// A database that takes the statement and does not answer is given up on before the server stops writing.
func TestADatabaseThatDoesNotAnswerIsGivenUpAfterTheDeadline(t *testing.T) {
	t.Parallel()

	story := newOwner(t)
	before := story.stored(t)

	var took time.Duration

	got := story.heldAt(t, "lock table courseflow.audit_log in exclusive mode", func() {
		started := time.Now()

		watcher := story.connect(t)
		require.Eventually(t, func() bool { return waiting(t, watcher) == 0 }, 40*time.Second, 100*time.Millisecond)

		took = time.Since(started)
	}, story.replacing(t, before.version, "Unit 1\n- paging"))

	assert.Equal(t, "INTERNAL", got.code(t), got.body)
	assert.InDelta(t, requestDeadline.Seconds(), took.Seconds(), 3)
	assert.Equal(t, before, story.stored(t))
}

// savedImport is the import as the website asks for it: the program takes nothing else.
func (s *system) savedImport(t *testing.T, version int, text string) map[string]any {
	t.Helper()

	hash, known := s.saved["ImportSyllabus"]
	require.True(t, known)

	return map[string]any{
		"extensions":    map[string]any{"persistedQuery": map[string]any{"version": 1, "sha256Hash": hash}},
		"operationName": "ImportSyllabus",
		"variables": map[string]any{"input": map[string]any{
			"subjectId": "os", "baseVersion": version, "text": text,
		}},
	}
}

// onTheProgram runs the real program on the test's database, and posts to it as the owner.
func (j *journey) onTheProgram(t *testing.T, more ...string) *process {
	t.Helper()

	return launch(t, j.database, append([]string{
		"SITE_URL=" + siteURL, "SITE_PROXY_SECRET=" + proxySecret, "COOKIE_SECURE=true",
	}, more...)...).up(t)
}

type sent struct {
	status int
	body   string
}

func (p *process) post(who *browser, payload map[string]any) sent {
	body, err := json.Marshal(payload)
	if err != nil {
		return sent{body: err.Error()}
	}

	request, err := http.NewRequestWithContext(context.Background(), http.MethodPost,
		"http://"+p.address+"/api/graphql", bytes.NewReader(body))
	if err != nil {
		return sent{body: err.Error()}
	}

	request.Header.Set(headerSecret, proxySecret)
	request.Header.Set("Origin", siteURL)
	request.Header.Set("Content-Type", "application/json")

	for name, value := range who.cookies {
		request.AddCookie(&http.Cookie{Name: name, Value: value}) //nolint:gosec // What a browser sends back.
	}

	response, err := http.DefaultClient.Do(request)
	if err != nil {
		return sent{body: err.Error()}
	}

	defer func() { _ = response.Body.Close() }()

	read, err := io.ReadAll(response.Body)
	if err != nil {
		return sent{status: response.StatusCode, body: err.Error()}
	}

	return sent{status: response.StatusCode, body: string(read)}
}

type stopped struct {
	timeout string
	kill    bool
	saved   bool
}

// during sends an import to the program, and stops it while the import waits for the database.
func (j *journey) during(t *testing.T, api *process, stop stopped, payload map[string]any) sent {
	t.Helper()

	watcher := j.connect(t)
	holding, err := j.connect(t).Begin(t.Context())
	require.NoError(t, err)
	_, err = holding.Exec(t.Context(), "lock table courseflow.audit_log in exclusive mode")
	require.NoError(t, err)

	done := make(chan sent, 1)

	go func() { done <- api.post(j.owner, payload) }()

	eventually(t, func() bool { return waiting(t, watcher) == 1 }, "the import does not wait")

	if stop.kill {
		require.NoError(t, api.command.Process.Kill())
	} else {
		api.signal(t)
	}

	if stop.saved {
		eventually(t, func() bool { return strings.Contains(api.log.String(), "shutting down") }, "no stop")
		require.NoError(t, holding.Commit(t.Context()))
	}

	require.True(t, api.exitsWithin(15*time.Second), "%s", api.log)

	got := <-done

	if !stop.saved {
		require.NoError(t, holding.Commit(t.Context()))
	}

	eventually(t, func() bool { return j.openTransactions(t) == 0 }, "a transaction is left open")

	return got
}

func (j *journey) openTransactions(t *testing.T) int {
	t.Helper()

	return j.countRows(t, `select count(*) from pg_stat_activity where datname = current_database()
		and state <> 'idle' and pid <> pg_backend_pid()`)
}

func TestStoppingTheProgramDuringAnImport(t *testing.T) {
	t.Parallel()

	for name, stop := range map[string]stopped{
		"a stop lets it finish":      {timeout: "20s", saved: true},
		"a stop that runs out":       {timeout: "1s"},
		"the program is killed hard": {timeout: "20s", kill: true},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()

			story := newOwner(t)
			api := story.onTheProgram(t, "SHUTDOWN_TIMEOUT="+stop.timeout)
			before := story.stored(t)
			got := story.during(t, api, stop, story.savedImport(t, before.version, manyTopics()))
			after := story.stored(t)

			assert.Equal(t, stop.saved, strings.Contains(got.body, `"importSyllabus":{`), got.body)

			if stop.saved {
				assert.Equal(t, everyTopic, after.live)
			} else {
				assert.Equal(t, before, after)
			}

			next := story.savedImport(t, after.version, "Unit 1\n- paging")
			again := story.onTheProgram(t).post(story.owner, next)
			assert.Contains(t, again.body, `"version":`+strconv.Itoa(after.version+1))
		})
	}
}
