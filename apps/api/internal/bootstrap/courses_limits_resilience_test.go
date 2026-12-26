//go:build integration && devtools

// cspell:words testpackage paralleltest rss

package bootstrap //nolint:testpackage // It uses the harness, which is inside the package.

// A full class, a full library and a full syllabus, on the real program against the 512 MB of the server, and how many
// statements the lists cost.

import (
	"context"
	bin "encoding/binary"
	"io"
	"net"
	"net/url"
	"os/exec"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/syllabus"
)

const (
	classSize = 100
	// What the server has, in kilobytes.
	serverMemory = 512 << 10
)

// pupils are students who have every course, each signed in.
func (j *journey) pupils(t *testing.T, many int) []*browser {
	t.Helper()

	room := &cast{journey: j}
	made := make([]*browser, many)

	for index := range made {
		if index%20 == 0 {
			j.freshAllowances()
		}

		made[index] = room.student(t).browser
	}

	j.freshAllowances()
	j.sql(t, `insert into courseflow.course_members (user_id, course_id)
		select u.id, c.id from courseflow.users u, courseflow.catalog_courses c where u.role = 'student'
		on conflict do nothing`)

	return made
}

// fullLibrary makes 20 courses with 500 published notes between them.
func (j *journey) fullLibrary(t *testing.T) {
	t.Helper()

	j.sql(t, `insert into courseflow.catalog_courses (id, position, name, colour, visibility, subject_id)
		select 'extra_' || n, 100 + n, 'Another course ' || n, '#112233', 'assigned',
			(array['daa','os','adc','se','cn'])[1 + n % 5]
		from generate_series(1, 9) n`)
	j.sql(t, `insert into courseflow.material
			(course_id, kind, title, markdown, published, version, position, updated_at)
		select c.id, 'note', 'A note with a title of an ordinary length ' || n, repeat('words ', 300), true, 1, n, now()
		from courseflow.catalog_courses c, generate_series(1, 25) n`)
}

// memory is the resident size of the program in kilobytes, or 0 when it cannot be read.
func (p *process) memory(ctx context.Context) int {
	out, err := exec.CommandContext(ctx, "ps", "-o", "rss=", "-p", //nolint:gosec // Fixed words and a number.
		strconv.Itoa(p.command.Process.Pid)).Output()
	if err != nil {
		return 0
	}

	size, err := strconv.Atoi(strings.TrimSpace(string(out)))
	if err != nil {
		return 0
	}

	return size
}

type measured struct {
	took    time.Duration
	peak    int
	largest int
	failed  []string
	// early are the failed ones that did not run out of the time a request has.
	early []string
}

// allAtOnce posts one payload for each of them at once, and watches the memory of the program meanwhile.
func (p *process) allAtOnce(t *testing.T, who []*browser, payload map[string]any) measured {
	t.Helper()

	var (
		found measured
		peak  atomic.Int64
		group sync.WaitGroup
		mu    sync.Mutex
	)

	ctx, stop := context.WithCancel(t.Context())
	watched := make(chan struct{})

	go func() {
		defer close(watched)

		for ctx.Err() == nil {
			peak.Store(max(peak.Load(), int64(p.memory(ctx))))
			time.Sleep(20 * time.Millisecond)
		}
	}()

	started := time.Now()

	for _, one := range who {
		group.Go(func() {
			got := p.post(one, payload)
			took := time.Since(started)

			mu.Lock()
			defer mu.Unlock()

			found.largest = max(found.largest, len(got.body))
			if got.status != 200 || strings.Contains(got.body, `"errors"`) {
				what := strconv.Itoa(got.status) + " " + got.body[:min(len(got.body), 200)]
				found.failed = append(found.failed, what)

				if took < requestDeadline {
					found.early = append(found.early, what)
				}
			}
		})
	}

	group.Wait()

	found.took = time.Since(started)

	stop()
	<-watched

	found.peak = int(peak.Load())

	return found
}

func (s *system) savedQuery(t *testing.T, operation string, variables map[string]any) map[string]any {
	t.Helper()

	hash, known := s.saved[operation]
	require.True(t, known, operation)

	return map[string]any{
		"extensions":    map[string]any{"persistedQuery": map[string]any{"version": 1, "sha256Hash": hash}},
		"operationName": operation,
		"variables":     variables,
	}
}

func (m measured) log(t *testing.T, what string) {
	t.Helper()
	t.Logf("%s: %v, at most %d MB resident, largest answer %d KB, %d failed",
		what, m.took.Round(time.Millisecond), m.peak>>10, m.largest>>10, len(m.failed))
}

//nolint:paralleltest // It measures.
func TestAClassOpensAFullLibraryAtOnce(t *testing.T) {
	story := newOwner(t)
	story.fullLibrary(t)
	class := story.pupils(t, classSize)
	api := story.onTheProgram(t)

	got := api.allAtOnce(t, class, story.savedQuery(t, "Library", map[string]any{}))
	got.log(t, "100 Libraries of 500")

	require.Empty(t, got.failed)
	assert.Greater(t, got.largest, 500*100, "not the whole library")
	assert.Less(t, got.peak, serverMemory)
	assert.Less(t, got.took, requestDeadline)
}

// A syllabus at its limits of topics and subtopics, with titles as short as an import of 200,000 characters gives.
func (j *journey) fullSyllabus(t *testing.T, title int) {
	t.Helper()

	j.sql(t, "delete from courseflow.topics where subject_id = 'os'")
	j.sql(t, "delete from courseflow.units where subject_id = 'os'")
	j.sql(t, `insert into courseflow.units (subject_id, id, position, label, title)
		select 'os', 'u' || n, n::int, 'Unit ' || n, 'A unit' from generate_series(1, 100) n`)
	j.sql(t, `insert into courseflow.topics (subject_id, id, unit_id, position, title)
		select 'os', 't' || n, 'u' || (1 + (n - 1) / 20), 1 + (n - 1) % 20, rpad('topic ' || n, $1, ' word')
		from generate_series(1, 2000) n`, title)
	j.sql(t, `insert into courseflow.subtopics (subject_id, id, topic_id, position, title)
		select 'os', 's' || n, 't' || (1 + (n - 1) / 5), 1 + (n - 1) % 5, rpad('line ' || n, $1, ' word')
		from generate_series(1, 10000) n`, title)
}

//nolint:paralleltest // It measures.
func TestAClassReadsTheLargestSyllabusAtOnce(t *testing.T) {
	story := newOwner(t)
	story.fullSyllabus(t, 20)
	class := story.pupils(t, classSize)
	api := story.onTheProgram(t)

	payload := story.savedQuery(t, "Syllabus", map[string]any{"subjectId": "os"})

	one := api.allAtOnce(t, class[:1], payload)
	one.log(t, "one read of the largest syllabus")
	require.Empty(t, one.failed)

	got := api.allAtOnce(t, class, payload)
	got.log(t, "100 reads of the largest syllabus")

	assert.Empty(t, got.failed)
	assert.Less(t, got.peak, serverMemory)
}

// Every limit at once: 100 units, 2,000 topics, 10,000 subtopics, and titles of 500 characters typed by hand.
//
//nolint:paralleltest // It measures.
func TestTheLargestSyllabusWithTheLongestTitlesCanStillBeChanged(t *testing.T) {
	story := newOwner(t)
	story.fullSyllabus(t, 500)
	api := story.onTheProgram(t)
	owner := []*browser{story.owner}

	got := api.allAtOnce(t, owner, story.savedQuery(t, "ChangeSyllabus", map[string]any{
		"subjectId": "os", "baseVersion": 1,
		"change": map[string]any{"updateTopic": map[string]any{"id": "t1", "title": "changed"}},
	}))
	got.log(t, "a change of the largest syllabus with the longest titles")

	require.Empty(t, got.failed)
	assert.Less(t, got.peak, serverMemory)

	got = api.allAtOnce(t, owner, story.savedQuery(t, "Syllabus", map[string]any{"subjectId": "os"}))
	got.log(t, "a read of it")
	require.Empty(t, got.failed)
}

// widestSyllabus gives the full syllabus all the characters that its texts may hold, each of the four bytes that the
// widest take, and most of them in the groups and numbers of its 2,000 topics. The text it was read from, which is
// outside that limit, is as long as an import takes.
func (j *journey) widestSyllabus(t *testing.T) {
	t.Helper()

	const (
		wide = "\U0001D400"
		// Each of the 12,100 titles and labels has one character, and each topic a number at its longest.
		units, topics, subtopics = 100, 2_000, 10_000
		number                   = 50
		group                    = (syllabus.MostLetters - 2*units - topics - subtopics - topics*number) / topics
		rest                     = (syllabus.MostLetters - 2*units - topics - subtopics - topics*number) % topics
		imported                 = 200_000
	)

	j.fullSyllabus(t, 1)
	j.sql(t, "update courseflow.units set label = $1, title = $1 where subject_id = 'os'", wide)
	j.sql(t, `update courseflow.topics set title = $1, number = repeat($1, $2), group_name = repeat($1, $3)
		where subject_id = 'os'`, wide, number, group)
	j.sql(t, "update courseflow.subtopics set title = $1 where subject_id = 'os'", wide)
	j.sql(t, "update courseflow.units set title = repeat($1, $2) where subject_id = 'os' and id = 'u1'", wide, 1+rest)
	j.sql(t, "update courseflow.syllabuses set raw_text = repeat($1, $2) where subject_id = 'os'", wide, imported)

	require.Equal(t, syllabus.MostLetters, j.countRows(t, `select sum(length(held)) from (
		select label || title || hours as held from courseflow.units where subject_id = 'os'
		union all select number || group_name || title from courseflow.topics where subject_id = 'os'
		union all select title from courseflow.subtopics where subject_id = 'os') as texts`))
	require.Equal(t, 1, j.countRows(t,
		"select count(*) from courseflow.syllabuses where subject_id = 'os' and length(raw_text) = $1", imported))
}

// The largest syllabus that the limits allow, asked for by a whole class in the same second.
//
//nolint:paralleltest // It measures.
func TestAClassReadsTheLargestSyllabusWithTheLongestTitles(t *testing.T) {
	story := newOwner(t)
	story.widestSyllabus(t)
	class := story.pupils(t, classSize)
	api := story.onTheProgram(t)

	got := api.allAtOnce(t, class, story.savedQuery(t, "Syllabus", map[string]any{"subjectId": "os"}))
	got.log(t, "100 reads of the largest syllabus with the longest titles")

	// How many are answered in time depends on the computer. The memory may not, and neither may a failure before that.
	assert.Empty(t, got.early)
	assert.Less(t, got.peak, serverMemory)

	after := api.allAtOnce(t, class[:1], story.savedQuery(t, "Syllabus", map[string]any{"subjectId": "os"}))
	assert.Empty(t, after.failed, "it goes on afterwards")
}

// The worst texts that are accepted, from many at once: only two are read at a time.
//
//nolint:paralleltest // It measures.
func TestManyLongSyllabusTextsAtOnce(t *testing.T) {
	story := newOwner(t)
	api := story.onTheProgram(t)

	// 1,900 topics, which is near the most, in nearly the most characters.
	line := "- paging, frames; segmentation: thrashing (and swapping) - locks and the other things of memory\n"
	text := "Unit 1\n" + strings.Repeat(line, 1900)
	payload := story.savedQuery(t, "PreviewSyllabus", map[string]any{
		"subjectId": "os", "text": text, "mode": "AUTO",
	})

	owner := make([]*browser, 40)
	for index := range owner {
		owner[index] = story.owner
	}

	got := api.allAtOnce(t, owner, payload)
	got.log(t, "40 texts of 199,000 characters")

	assert.Empty(t, got.failed)
	assert.Greater(t, got.largest, 100_000, "the text was not read")
	assert.Less(t, got.peak, serverMemory)
}

// meter is a wire that counts the statements the API sends.
type meter struct {
	listener   net.Listener
	statements atomic.Int64
}

// newMeter stands between the API and its database. Its connections are without TLS, as the tests' are.
func newMeter(t *testing.T, target string) *meter {
	t.Helper()

	var listen net.ListenConfig

	listener, err := listen.Listen(t.Context(), "tcp", "127.0.0.1:0")
	require.NoError(t, err)
	t.Cleanup(func() { _ = listener.Close() })

	made := &meter{listener: listener}
	ctx := context.WithoutCancel(t.Context())

	go func() {
		for {
			from, err := listener.Accept()
			if err != nil {
				return
			}

			var dial net.Dialer

			to, err := dial.DialContext(ctx, "tcp", target)
			if err != nil {
				_ = from.Close()

				continue
			}

			go made.count(from, to)
			go func() { _, _ = io.Copy(from, to); _ = from.Close() }()
		}
	}()

	return made
}

// count passes the messages on. The first has no type; each later one has a type and a length. A statement is run by
// "Q" or by "E".
func (m *meter) count(from io.Reader, to io.WriteCloser) {
	defer func() { _ = to.Close() }()

	for head := 4; ; head = 5 {
		start := make([]byte, head)
		if _, err := io.ReadFull(from, start); err != nil {
			return
		}

		if head == 5 && (start[0] == 'Q' || start[0] == 'E') {
			m.statements.Add(1)
		}

		if _, err := to.Write(start); err != nil {
			return
		}

		if _, err := io.CopyN(to, from, int64(bin.BigEndian.Uint32(start[head-4:]))-4); err != nil {
			return
		}
	}
}

// metered gives the API new connections that are counted.
func (j *journey) metered(t *testing.T) *meter {
	t.Helper()

	address, err := url.Parse(j.database)
	require.NoError(t, err)

	made := newMeter(t, address.Host)
	address.Host = made.listener.Addr().String()
	j.rewire(t, address.String(), cheap())

	return made
}

// statementsFor counts what one request sends to the database.
func (m *meter) statementsFor(t *testing.T, request func() answer) int {
	t.Helper()

	before := m.statements.Load()
	got := request()
	require.Empty(t, got.code(t), got.body)

	return int(m.statements.Load() - before)
}

func TestAListDoesNotReadOnceForEachRow(t *testing.T) {
	t.Parallel()

	story := newOwner(t)
	class := story.pupils(t, 1)
	counted := story.metered(t)

	lists := map[string]func() answer{
		"the Library": asks(t, class[0],
			`{ library { id title course { name subject { name courses { id } } } status } }`, nil),
		"a course's material": asks(t, story.owner,
			`{ courseMaterial(courseId: "os_full") { id course { subject { courses { id } } } } }`, nil),
		"a course's students": asks(t, story.owner,
			`{ courseStudents(courseId: "os_full", first: 100) { nodes { id displayName } } }`, nil),
		"the courses": asks(t, story.owner, `{ courses { id subject { courses { id } } } }`, nil),
	}
	add := func(from, to int) {
		story.sql(t, `insert into courseflow.material
				(course_id, kind, title, published, version, position, updated_at)
			select 'os_full', 'note', 'n' || n, true, 1, n, now() from generate_series($1::int, $2::int) n`, from, to)
		story.sql(t, `with made as (
				insert into courseflow.users (email, display_name, email_confirmed)
				select 'canary.row' || n || '@example.com', 'canary', true from generate_series($1::int, $2::int) n
				returning id)
			insert into courseflow.course_members (user_id, course_id) select id, 'os_full' from made`, from, to)
	}

	add(1, 2)

	few := map[string]int{}

	for name, list := range lists {
		list()
		few[name] = counted.statementsFor(t, list)
	}

	add(3, 90)

	for name, list := range lists {
		many := counted.statementsFor(t, list)
		t.Logf("%s: %d statements with 2 rows, %d with 90", name, few[name], many)
		assert.LessOrEqual(t, many, few[name]+2, name)
	}
}

// What it costs to give a course to a class in one go, in statements: each is a round trip to the database.
func TestGivingACourseToAClass(t *testing.T) {
	t.Parallel()

	story := newOwner(t)
	story.sql(t, `insert into courseflow.users (email, display_name, email_confirmed)
		select 'canary.class' || n || '@example.com', 'canary', true from generate_series(1, 501) n`)

	var ids []string

	require.NoError(t, story.admin.QueryRow(t.Context(),
		"select array(select id::text from courseflow.users where role = 'student' order by email)").Scan(&ids))

	give := func(course string, people []string) func() answer {
		return asks(t, story.owner, giveDocument, map[string]any{"c": course, "p": people})
	}

	for course, many := range map[string]int{"cn_full": classSize, "os_full": 500} {
		story.freshAllowances()

		counted := story.metered(t)
		started := time.Now()
		statements := counted.statementsFor(t, give(course, ids[:many]))
		t.Logf("%d people: %d statements in %v", many, statements, time.Since(started).Round(time.Millisecond))

		assert.Equal(t, many, story.countRows(t,
			"select count(*) from courseflow.course_members where course_id = $1", course))
		assert.Equal(t, many, story.countRows(t,
			"select count(*) from courseflow.audit_log where action = 'course.give' and target = $1", course))
	}

	refused := give("adc", ids)()
	assert.Equal(t, "INVALID_INPUT", refused.code(t), refused.body)
	assert.Zero(t, story.countRows(t, "select count(*) from courseflow.course_members where course_id = 'adc'"))
}
