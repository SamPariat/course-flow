//go:build integration && devtools

// cspell:words testpackage

package bootstrap //nolint:testpackage // It needs the whole-API harness, which is in this package.

// Every change of courses, syllabuses and material, made and refused, with words of the writer in it. None of them may
// be in the API's log, the database's log or the audit log. Every value holds "canary".

import (
	"strconv"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestEveryNewOperationLeavesNoWordsBehind(t *testing.T) {
	t.Parallel()

	made, databaseLog := loggedSystem(t)
	story := &journey{system: made}
	story.ownerSignsIn(t)

	student := story.member(t, "canary.student@example.com")

	story.owner.data(t, "SetFeatureFlag", map[string]any{"name": "COURSE_MATERIAL", "enabled": true},
		"setFeatureFlag", new(any))

	sent := 0
	run := func(who *browser, document string, variables map[string]any) answer {
		t.Helper()

		sent++
		if sent%30 == 0 {
			story.freshAllowances()
		}

		return who.query(t, document, variables)
	}
	// The owner's must work, and the student's must not.
	both := func(document string, variables map[string]any) {
		t.Helper()

		refused := run(student.browser, document, variables)
		assert.NotEmpty(t, refused.code(t), "%s: %s", document, refused.body)

		got := run(story.owner, document, variables)
		assert.Empty(t, got.code(t), "%s: %s", document, got.body)
	}

	var note, link struct{ ID string }

	story.owner.must(t, `mutation { addMaterial(input: {courseId: "os_full", kind: NOTE, title: "canary title",
		markdown: "canary words"}) { id } }`, nil, "addMaterial", &note)
	story.owner.must(t, addLinkTo, map[string]any{"t": "canary link", "u": "https://canary.example.com/canary"},
		"addMaterial", &link)

	id := map[string]any{"i": note.ID}

	const update = `mutation($i: UUID!) { updateMaterial(input: {id: $i, baseVersion: 1, title: "canary new",
		markdown: "canary newer words"}) { id } }`

	both(update, id)
	// Too old now.
	assert.Equal(t, "CONFLICT", run(story.owner, update, id).code(t))
	run(story.owner, `mutation($i: UUID!) { updateMaterial(input: {id: $i, baseVersion: 2,
		url: "https://example.com/canary"}) { id } }`, id)
	run(story.owner, `mutation($i: UUID!) { updateMaterial(input: {id: $i, baseVersion: 2, kind: PDF,
		title: "canary"}) { id } }`, id)

	both(`mutation($i: UUID!) { setMaterialPublished(id: $i, published: true) { id } }`, id)

	const status = `mutation($i: UUID!) { setMaterialStatus(id: $i, status: IN_PROGRESS) { id } }`

	assert.Empty(t, run(student.browser, status, id).code(t))
	// A draft is in nobody's library.
	assert.Equal(t, "NOT_FOUND", run(story.owner, status, map[string]any{"i": link.ID}).code(t))
	both(`mutation($i: UUID!) { moveMaterial(id: $i, direction: DOWN) { id } }`, id)
	both(`mutation($i: UUID!) { setMaterialPublished(id: $i, published: false) { id } }`, id)
	both(`mutation($i: UUID!) { deleteMaterial(id: $i) { id } }`, id)
	run(story.owner, update, id)
	run(story.owner, `{ courseMaterial(courseId: "os_full", deleted: true) { title } }`, nil)
	both(`mutation($i: UUID!) { restoreMaterial(id: $i) { id } }`, id)

	version := func() map[string]any {
		found, err := strconv.Atoi(story.versionOf(t, "os"))
		require.NoError(t, err)

		return map[string]any{"v": found}
	}

	story.owner.must(t, `mutation($v: Int!) { importSyllabus(input: {subjectId: "os", baseVersion: $v,
		text: "Unit 1: canary unit\n- canary topic\n- canary topic", label: "canary label",
		fileName: "canary.txt"}) { version } }`,
		map[string]any{"v": atoi(t, story.versionOf(t, "os"))}, "importSyllabus", new(any))

	changing := func(change string) {
		t.Helper()

		both(`mutation($v: Int!) { changeSyllabus(subjectId: "os", baseVersion: $v, change: {`+change+`})
			{ version } }`, version())
		run(story.owner, `mutation($v: Int!) { changeSyllabus(subjectId: "os", baseVersion: 9999, change: {`+
			change+`}) { version } }`, nil)
	}

	changing(`addUnit: {label: "canary label", title: "canary unit title"}`)
	run(story.owner, `mutation { changeSyllabus(subjectId: "os", baseVersion: 1,
		change: {addUnit: {label: "canary"}, deleteUnit: "canary"}) { version } }`, nil)
	run(story.owner, changeDocument, map[string]any{
		"s": "os", "v": atoi(t, story.versionOf(t, "os")),
		"c": map[string]any{"updateTopic": map[string]any{"id": "canary-id", "title": "canary title"}},
	})
	run(story.owner, changeDocument, map[string]any{
		"s": "os", "v": atoi(t, story.versionOf(t, "os")),
		"c": map[string]any{"addUnit": map[string]any{"label": strings.Repeat("canary", 100)}},
	})

	both(`mutation($v: Int!) { mergeRepeatedTopics(subjectId: "os", baseVersion: $v) { version } }`, version())
	both(`mutation($v: Int!) { undoMerge(subjectId: "os", baseVersion: $v) { version } }`, version())
	both(`mutation($v: Int!) { removeSyllabus(subjectId: "os", baseVersion: $v) { id } }`, version())

	both(`mutation { updateCourse(id: "os_full", input: {name: "canary renamed"}) { id } }`, nil)
	both(`mutation { updateSubject(id: "os", input: {name: "canary subject", short: "canary"}) { id } }`, nil)
	// The database refuses the short code of another subject.
	assert.Equal(t, "CONFLICT", run(story.owner,
		`mutation { updateSubject(id: "cn", input: {name: "canary other", short: "CANARY"}) { id } }`, nil).code(t))

	person := map[string]any{"p": student.id}
	run(story.owner, `mutation($p: UUID!) { takeCourse(courseId: "os_full", personId: $p) { id } }`, person)
	run(story.owner, `mutation($p: UUID!) { giveCourse(courseId: "os_full", personIds: [$p]) { id } }`, person)
	run(story.owner, setEditor, map[string]any{"c": "os_full", "p": student.id, "m": true})
	run(story.owner, `{ courseEditors(courseId: "os_full") { person { email } } }`, nil)
	run(story.owner, `{ courseStudents(courseId: "os_full", search: "canary\ncanary") { total } }`, nil)

	// Requests that GraphQL itself cannot read, with the words in them.
	run(story.owner, `mutation { updateCourse(id: "os_full", input: {canary: "canary"}) { id } }`, nil)
	run(story.owner, `{ course(id: canary) { canary } }`, nil)
	run(story.owner, `{ course(id: "canary`, nil)
	run(story.owner, `query($n: Int!) { courseStudents(courseId: "os_full", first: $n) { total } }`,
		map[string]any{"n": "canary"})

	assert.NotContains(t, strings.ToLower(story.log.String()), "canary", "the API's log")
	assert.NotContains(t, strings.ToLower(databaseLog()), "canary", "the database's log")

	var audited, telling int

	require.NoError(t, story.admin.QueryRow(t.Context(), `select count(*),
		count(*) filter (where lower(target || ' ' || details::text) like '%canary%') from courseflow.audit_log`).
		Scan(&audited, &telling))
	require.Positive(t, audited)
	assert.Zero(t, telling, "the audit log holds somebody's words")
}

func atoi(t *testing.T, text string) int {
	t.Helper()

	number, err := strconv.Atoi(text)
	require.NoError(t, err)

	return number
}
