//go:build integration && devtools

// cspell:words testpackage tparallel paralleltest

package bootstrap //nolint:testpackage // It uses the harness, which is inside the package.

// Courses, syllabuses and material changed by several people at once.

import (
	"fmt"
	"strconv"
	"sync/atomic"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// heldAt takes a lock, lets the request run until it waits there, does something else, and lets it go on.
func (s *system) heldAt(t *testing.T, lock string, meanwhile func(), request func() answer) answer {
	t.Helper()

	watcher := s.connect(t)
	holding, err := s.connect(t).Begin(t.Context())
	require.NoError(t, err)
	_, err = holding.Exec(t.Context(), lock)
	require.NoError(t, err)

	done := make(chan answer, 1)

	go func() { done <- request() }()

	eventually(t, func() bool { return waiting(t, watcher) == 1 }, "the request does not wait")
	meanwhile()
	require.NoError(t, holding.Commit(t.Context()))

	return <-done
}

// asks prepares one document for the owner or an editor.
func asks(t *testing.T, who *browser, document string, variables map[string]any) func() answer {
	t.Helper()

	return func() answer { return who.query(t, document, variables) }
}

func (s *system) sql(t *testing.T, statement string, args ...any) {
	t.Helper()

	_, err := s.admin.Exec(t.Context(), statement, args...)
	require.NoError(t, err)
}

const (
	giveDocument = `mutation($c: ID!, $p: [UUID!]!) { giveCourse(courseId: $c, personIds: $p) { id } }`
	takeDocument = `mutation($c: ID!, $p: UUID!) { takeCourse(courseId: $c, personId: $p) { id } }`
	editDocument = `mutation($i: CourseEditorInput!) { setCourseEditor(input: $i) { id } }`
	moveCourse   = `mutation($c: ID!, $s: ID!) { updateCourse(id: $c, input: {subjectId: $s}) { id } }`
	addDocument  = `mutation($c: ID!, $t: String!) {
		addMaterial(input: {courseId: $c, kind: NOTE, title: $t, markdown: "words"}) { id } }`
	importDocument = `mutation($s: ID!, $v: Int!, $t: String!) {
		importSyllabus(input: {subjectId: $s, baseVersion: $v, text: $t}) { version } }`
)

func editorInput(course, person string, material bool) map[string]any {
	return map[string]any{"i": map[string]any{
		"courseId": course, "personId": person, "material": material, "tests": false, "grades": false,
	}}
}

func TestTheSameShortCodeAtOnceMakesOneSubject(t *testing.T) {
	t.Parallel()

	story := newOwner(t)

	for round := range 5 {
		story.freshAllowances()

		answers := atOnce(rushed(func(index int) answer {
			short := []string{"Zz", "zZ", "ZZ", "zz"}[index%4] + strconv.Itoa(round)

			return story.owner.query(t, `mutation($n: String!, $s: String!) { createCourse(input:
				{name: $n, colour: "#112233", newSubject: {name: "Twice", short: $s}}) { id } }`,
				map[string]any{"n": "Course " + strconv.Itoa(round), "s": short})
		})...)
		story.sound(t, answers, "create course")
		assert.Equal(t, map[string]int{"200": 1, "200 CONFLICT": rush - 1}, tally(t, answers))
	}

	assert.Equal(t, 5+5, story.countRows(t, "select count(*) from courseflow.subjects"))
	assert.Equal(t, 11+5, story.countRows(t, "select count(*) from courseflow.catalog_courses"))
}

func (s *system) countRows(t *testing.T, statement string, args ...any) int {
	t.Helper()

	var found int

	require.NoError(t, s.admin.QueryRow(t.Context(), statement, args...).Scan(&found))

	return found
}

// The page writes one entry in the audit log for each person who was given the course, or had it taken.
//
// Broken today: both gives read who has the course before either holds the person, so both write an entry.
func TestTwoGivesAtOnceWriteOneAuditEntry(t *testing.T) {
	t.Parallel()

	story := newCast(t)
	student := story.student(t)
	variables := map[string]any{"c": "cn_full", "p": []string{student.id}}
	give := asks(t, story.owner, giveDocument, variables)

	answers := story.lineUpBehind(t, "lock table courseflow.course_members in exclusive mode", give, give)

	story.sound(t, answers, "give")
	assert.Equal(t, map[string]int{"200": 2}, tally(t, answers))
	assert.Equal(t, 1, story.countRows(t,
		"select count(*) from courseflow.audit_log where action = 'course.give' and target = 'cn_full'"))
}

// Broken today: nothing is held between reading who has the course and taking it, so both write an entry.
func TestTwoTakesAtOnceWriteOneAuditEntry(t *testing.T) {
	t.Parallel()

	story := newCast(t)
	student := story.student(t)
	take := asks(t, story.owner, takeDocument, map[string]any{"c": "os_full", "p": student.id})

	answers := story.lineUpBehind(t, "lock table courseflow.course_members in exclusive mode", take, take)

	story.sound(t, answers, "take")
	assert.Equal(t, map[string]int{"200": 2}, tally(t, answers))
	assert.Equal(t, 1, story.countRows(t,
		"select count(*) from courseflow.audit_log where action = 'course.take' and target = 'os_full'"))
}

func TestACourseGivenTakenAndLimitedAtOnce(t *testing.T) {
	t.Parallel()

	story := newCast(t)
	student := story.student(t)

	for range rounds {
		story.freshAllowances()

		answers := atOnce(
			asks(t, story.owner, giveDocument, map[string]any{"c": "cn_full", "p": []string{student.id}}),
			asks(t, story.owner, takeDocument, map[string]any{"c": "cn_full", "p": student.id}),
			asks(t, story.owner, `mutation { updateCourse(id: "cn_full", input: {visibility: ASSIGNED}) { id } }`, nil),
			asks(t, story.owner, `mutation { updateCourse(id: "cn_full", input: {visibility: EVERYONE}) { id } }`, nil),
			asks(t, story.owner, `mutation { updateCourse(id: "cn_full", input: {name: "Networks"}) { id } }`, nil),
		)
		story.sound(t, answers, "give, take and limit")
		assert.Equal(t, map[string]int{"200": 5}, tally(t, answers))
	}

	assert.Equal(t, 1, story.countRows(t,
		"select count(*) from courseflow.catalog_courses where id = 'cn_full' and name = 'Networks'"))
}

func TestAPersonRemovedWhileTheyAreGivenACourseOrMadeEditor(t *testing.T) {
	t.Parallel()

	story := newCast(t)

	for name, deed := range map[string]func(person string) func() answer{
		"give": func(person string) func() answer {
			return asks(t, story.owner, giveDocument, map[string]any{"c": "cn_full", "p": []string{person}})
		},
		"editor": func(person string) func() answer {
			return asks(t, story.owner, editDocument, editorInput("cn_full", person, true))
		},
		"take": func(person string) func() answer {
			return asks(t, story.owner, takeDocument, map[string]any{"c": "os_full", "p": person})
		},
	} {
		for _, removalFirst := range []bool{true, false} {
			story.freshAllowances()

			person := story.student(t).id
			remove := asks(t, story.owner, `mutation($p: UUID!) { removePerson(id: $p) }`,
				map[string]any{"p": person})
			order := []func() answer{deed(person), remove}

			if removalFirst {
				order = []func() answer{remove, deed(person)}
			}

			if name == "take" {
				// Taking a course locks no person, so the two do not line up.
				story.sound(t, atOnce(order...), name)
			} else {
				answers := story.lineUpBehind(t,
					"select 1 from courseflow.users where id = '"+person+"' for update", order...)
				story.sound(t, answers, fmt.Sprintf("%s, removal first %v", name, removalFirst))
			}

			assert.Zero(t, story.countRows(t, `select (select count(*) from courseflow.users where id = $1)
				+ (select count(*) from courseflow.course_members where user_id = $1)
				+ (select count(*) from courseflow.course_editors where user_id = $1)`, person), name)
		}
	}
}

func TestOnlyOneTakesTheLastPlaceAmongTheEditors(t *testing.T) {
	t.Parallel()

	story := newCast(t)
	first, second := story.student(t), story.student(t)
	story.sql(t, `with made as (
			insert into courseflow.users (email, display_name, email_confirmed)
			select 'canary.editor' || n || '@example.com', 'canary', true from generate_series(1, 99) n returning id)
		insert into courseflow.course_editors (user_id, course_id, material, tests, grades)
		select id, 'cn_full', true, false, false from made`)

	for range 5 {
		story.freshAllowances()

		answers := atOnce(
			asks(t, story.owner, editDocument, editorInput("cn_full", first.id, true)),
			asks(t, story.owner, editDocument, editorInput("cn_full", second.id, true)),
		)
		story.sound(t, answers, "the hundredth editor")
		assert.Equal(t, map[string]int{"200": 1, "200 INVALID_INPUT": 1}, tally(t, answers))
		assert.Equal(t, 100, story.countRows(t,
			"select count(*) from courseflow.course_editors where course_id = 'cn_full'"))
		story.sql(t, "delete from courseflow.course_editors where user_id = any($1)", []string{first.id, second.id})
	}
}

func TestOnlyOneTakesTheLastPlaceForMaterial(t *testing.T) {
	t.Parallel()

	story := newOwner(t)

	var deleted struct{ ID string }

	story.owner.must(t, addDocument, map[string]any{"c": "cn_full", "t": "gone"}, "addMaterial", &deleted)
	story.owner.must(t, `mutation($id: UUID!) { deleteMaterial(id: $id) { id } }`,
		map[string]any{"id": deleted.ID}, "deleteMaterial", &struct{}{})
	story.sql(t, `insert into courseflow.material (course_id, kind, title, version, position, updated_at)
		select 'cn_full', 'note', 'n' || n, 1, n, now() from generate_series(1, 499) n`)

	requests := rushed(func(index int) answer {
		return story.owner.query(t, addDocument, map[string]any{"c": "cn_full", "t": strconv.Itoa(index)})
	})
	requests = append(requests, asks(t, story.owner, `mutation($id: UUID!) { restoreMaterial(id: $id) { id } }`,
		map[string]any{"id": deleted.ID}))

	answers := atOnce(requests...)
	story.sound(t, answers, "the five hundredth")
	assert.Equal(t, map[string]int{"200": 1, "200 INVALID_INPUT": rush}, tally(t, answers))
	assert.Equal(t, 500, story.countRows(t,
		"select count(*) from courseflow.material where course_id = 'cn_full' and deleted_at is null"))
}

func TestMaterialPublishedMovedDeletedAndRestoredAtOnce(t *testing.T) {
	t.Parallel()

	story := newOwner(t)
	ids := make([]string, 3)

	for index := range ids {
		var made struct{ ID string }

		story.owner.must(t, addDocument, map[string]any{"c": "cn_full", "t": "n"}, "addMaterial", &made)
		ids[index] = made.ID
	}

	documents := []string{
		`mutation($id: UUID!) { setMaterialPublished(id: $id, published: true) { id } }`,
		`mutation($id: UUID!) { setMaterialPublished(id: $id, published: false) { id } }`,
		`mutation($id: UUID!) { moveMaterial(id: $id, direction: UP) { id } }`,
		`mutation($id: UUID!) { moveMaterial(id: $id, direction: DOWN) { id } }`,
		`mutation($id: UUID!) { deleteMaterial(id: $id) { id } }`,
		`mutation($id: UUID!) { restoreMaterial(id: $id) { id } }`,
		`mutation($id: UUID!) { setMaterialStatus(id: $id, status: COMPLETED) { id } }`,
		`query($id: UUID!) { courseMaterial(courseId: "cn_full", deleted: true) { id } materialItem(id: $id) { id } }`,
	}

	var turn atomic.Int64

	for round := range 30 {
		story.freshAllowances()

		answers := atOnce(rushed(func(index int) answer {
			n := int(turn.Add(1))

			return story.owner.query(t, documents[(n*5+round+index)%len(documents)],
				map[string]any{"id": ids[(n+round)%len(ids)]})
		})...)
		story.sound(t, answers, "material")

		for _, got := range answers {
			assert.Contains(t, []string{"", "NOT_FOUND"}, got.code(t), got.body)
		}

		assert.Zero(t, story.countRows(t, `select count(*) from (select position from courseflow.material
			where course_id = 'cn_full' and deleted_at is null group by position having count(*) > 1) twice`))
		assert.Zero(t, story.countRows(t, `select count(*) from courseflow.material
			where deleted_at is not null and (position is not null)`))
	}
}

func TestOfTwoFirstImportsOneIsKept(t *testing.T) {
	t.Parallel()

	story := newOwner(t)

	for round := range 8 {
		story.freshAllowances()

		var made struct{ Subject shownID }

		story.owner.must(t, `mutation($s: String!) { createCourse(input: {name: "new", colour: "#112233",
			newSubject: {name: "new", short: $s}}) { subject { id } } }`,
			map[string]any{"s": "n" + strconv.Itoa(round)}, "createCourse", &made)

		importing := func(text string) func() answer {
			return asks(t, story.owner, importDocument, map[string]any{"s": made.Subject.ID, "v": 0, "t": text})
		}
		answers := atOnce(importing("Unit 1\n- paging"), importing("Unit 1\n- frames\n- locks"))
		story.sound(t, answers, "first import")
		oneWon(t, answers, "first import")
		assert.Equal(
			t,
			1,
			story.countRows(t, "select count(distinct unit_id) from courseflow.topics where subject_id = $1",
				made.Subject.ID),
		)
	}
}

func TestImportEditMergeUndoAndRemoveOfOneVersionKeepOne(t *testing.T) {
	t.Parallel()

	story := newOwner(t)

	for range 8 {
		story.freshAllowances()

		made := story.imported(t, "Unit 1\n- paging\n- paging\n- frames")
		merged := story.syllabus(t, "mergeRepeatedTopics", `mutation($v: Int!) {
			mergeRepeatedTopics(subjectId: "os", baseVersion: $v) `+shownFields+` }`,
			map[string]any{"v": made.Version})
		version := map[string]any{"v": merged.Version}
		answers := atOnce(
			asks(t, story.owner, importDocument,
				map[string]any{"s": "os", "v": merged.Version, "t": "Unit 1\n- locks"}),
			asks(t, story.owner, changeDocument, map[string]any{
				"s": "os", "v": merged.Version,
				"c": map[string]any{"addTopic": map[string]any{"unitId": merged.Units[0].ID, "title": "heaps"}},
			}),
			asks(t, story.owner, `mutation($v: Int!) { undoMerge(subjectId: "os", baseVersion: $v) { version } }`,
				version),
			asks(t, story.owner,
				`mutation($v: Int!) { removeSyllabus(subjectId: "os", baseVersion: $v) { id } }`, version),
		)
		story.sound(t, answers, "one version")

		assert.Equal(t, map[string]int{"200": 1, "200 CONFLICT": 3}, tally(t, answers))
	}
}

// The owner moves courses of another subject in and out while an editor of the whole subject changes its syllabus.
func TestACourseMovedBetweenSubjectsWhileItsSyllabusChanges(t *testing.T) {
	t.Parallel()

	story := newCast(t)
	editor := story.student(t)
	story.sql(t, `insert into courseflow.course_editors (user_id, course_id, material, tests, grades)
		select $1, id, true, false, false from courseflow.catalog_courses where subject_id = 'os'`, editor.id)
	made := story.imported(t, "Unit 1\n- paging")
	version := made.Version

	for round := range 20 {
		story.freshAllowances()

		subject := []string{"os", "cn"}[round%2]
		answers := atOnce(
			asks(t, story.owner, moveCourse, map[string]any{"c": "cn_full", "s": subject}),
			asks(t, editor.browser, changeDocument, map[string]any{
				"s": "os", "v": version,
				"c": map[string]any{"addTopic": map[string]any{
					"unitId": made.Units[0].ID, "title": "t" + strconv.Itoa(round),
				}},
			}),
		)
		story.sound(t, answers, "move and change")
		require.Empty(t, answers[0].code(t), answers[0].body)
		assert.Contains(t, []string{"", "NOT_ALLOWED", "NOT_FOUND"}, answers[1].code(t), answers[1].body)

		if answers[1].code(t) == "" {
			version++
		}

		assert.Equal(t, version, story.countRows(t,
			"select version from courseflow.syllabuses where subject_id = 'os'"))
	}
}

// The switch is taken after the editor's request was allowed, and before it writes.
//
// Broken today for "move": row level security lets the new order change no row, which passes for success.
//
//nolint:tparallel // Its subtests share one database, and each waits for the only lock there is.
func TestAnEditorWhoLosesTheSwitchBeforeTheWrite(t *testing.T) {
	t.Parallel()

	story := newCast(t)
	editor := story.student(t)
	grant := func() {
		story.sql(t, `insert into courseflow.course_editors (user_id, course_id, material, tests, grades)
			select $1, id, true, false, false from courseflow.catalog_courses where subject_id in ('os', 'cn')
			on conflict do nothing`, editor.id)
	}
	// Only os: they keep cn, so they are still somebody who writes material somewhere.
	revoke := func() {
		story.sql(t, `delete from courseflow.course_editors where user_id = $1
			and course_id in (select id from courseflow.catalog_courses where subject_id = 'os')`, editor.id)
	}

	note := func(published bool) string {
		var made struct{ ID string }

		story.owner.must(t, addDocument, map[string]any{"c": "os_full", "t": "n"}, "addMaterial", &made)

		if published {
			story.sql(t, "update courseflow.material set published = true where id = $1", made.ID)
		}

		return made.ID
	}
	note(true)
	second := note(true)
	gone := note(false)
	story.sql(t, "update courseflow.material set deleted_at = now(), position = null where id = $1", gone)
	topic := story.imported(t, "Unit 1\n- paging\n- frames")

	const byID = `mutation($id: UUID!) { `

	// What is stored, and how many entries the audit log has.
	state := func() [2]string {
		var found [2]string

		require.NoError(t, story.admin.QueryRow(t.Context(), `select
			(select string_agg(concat_ws(',', id, title, published, position, deleted_at is null, version),
				';' order by id)
				from courseflow.material) ||
			(select version::text from courseflow.syllabuses where subject_id = 'os') ||
			(select string_agg(id || (removed_at is null)::text, ';' order by id) from courseflow.topics
				where subject_id = 'os'),
			(select count(*)::text from courseflow.audit_log
				where action like 'material.%' or action like 'syllabus.%')`,
		).Scan(&found[0], &found[1]))

		return found
	}

	for name, deed := range map[string]struct { //nolint:paralleltest // See above.
		lock, document string
		variables      map[string]any
	}{
		"add": {"material", addDocument, map[string]any{"c": "os_full", "t": "late"}},
		"update": {
			"material", byID + `updateMaterial(input: {id: $id, baseVersion: 1, title: "late"}) { id } }`,
			map[string]any{"id": second},
		},
		"unpublish": {
			"material", byID + `setMaterialPublished(id: $id, published: false) { id } }`,
			map[string]any{"id": second},
		},
		"move":    {"material", byID + `moveMaterial(id: $id, direction: UP) { id } }`, map[string]any{"id": second}},
		"delete":  {"material", byID + `deleteMaterial(id: $id) { id } }`, map[string]any{"id": second}},
		"restore": {"material", byID + `restoreMaterial(id: $id) { id } }`, map[string]any{"id": gone}},
		"syllabus": {"syllabuses", changeDocument, map[string]any{
			"s": "os", "v": topic.Version,
			"c": map[string]any{"deleteTopic": topic.Units[0].Topics[1].ID},
		}},
	} {
		t.Run(name, func(t *testing.T) {
			story.freshAllowances()
			grant()

			before := state()
			got := story.heldAt(t, "lock table courseflow."+deed.lock+" in exclusive mode", revoke,
				asks(t, editor.browser, deed.document, deed.variables))

			assert.Contains(t, []string{"NOT_FOUND", "NOT_ALLOWED", "CONFLICT"}, got.code(t), got.body)

			after := state()
			assert.Equal(t, before[0], after[0], "what is stored")
			assert.Equal(t, before[1], after[1], "entries in the audit log")
		})
	}
}

// eventually waits up to 10 seconds, which a busy computer needs.
func eventually(t *testing.T, done func() bool, what string) {
	t.Helper()

	require.Eventually(t, done, 10*time.Second, 10*time.Millisecond, what)
}
