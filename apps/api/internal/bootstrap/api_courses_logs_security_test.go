//go:build integration && devtools

// cspell:words testpackage

package bootstrap //nolint:testpackage // It needs the whole-API harness, which is in this package.

// The present test of the logs, for what people write in courses. Every value holds "canary".

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestWhatIsWrittenInCoursesStaysOutOfBothLogs(t *testing.T) {
	t.Parallel()

	made, databaseLog := loggedSystem(t)
	story := &journey{system: made}
	story.ownerSignsIn(t)

	student := story.member(t, "canary.student@example.com")
	run := func(who *browser, code, document string, variables map[string]any) {
		t.Helper()

		got := who.query(t, document, variables)
		assert.Equal(t, code, got.code(t), "%s: %s", document, got.body)
	}

	const createCourse = `mutation($n: String!) { createCourse(input: {name: $n, colour: "#123456",
		newSubject: {name: "canary subject", short: "canary"}}) { id } }`

	run(story.owner, "", createCourse, map[string]any{"n": "canary course"})
	// The database refuses the second subject of a short code.
	run(story.owner, "CONFLICT", createCourse, map[string]any{"n": "canary other course"})
	run(student.browser, "NOT_ALLOWED", createCourse, map[string]any{"n": "canary mine"})

	const imports = `mutation($t: String!, $v: Int!) { importSyllabus(input: {subjectId: "os", baseVersion: $v,
		text: $t, label: "canary label", fileName: "canary-file.txt"}) { version units { id } } }`

	var syllabus shownSyllabus

	story.owner.must(t, `query { syllabus(subjectId: "os") { version } }`, nil, "syllabus", &syllabus)
	story.owner.must(t, imports, map[string]any{"t": "Unit 1: canary unit\n- canary topic", "v": syllabus.Version},
		"importSyllabus", &syllabus)
	run(story.owner, "CONFLICT", imports, map[string]any{"t": "Unit 1\n- canary late", "v": 0})
	run(story.owner, "INVALID_INPUT", `{ previewSyllabus(subjectId: "no-such", text: "") { mode } }`, nil)
	run(student.browser, "NOT_ALLOWED", imports, map[string]any{"t": "canary", "v": 0})
	run(story.owner, "NOT_FOUND", changeDocument, map[string]any{
		"s": "os", "v": syllabus.Version,
		"c": map[string]any{"addTopic": map[string]any{"unitId": "canary-unit", "title": "canary title"}},
	})

	const addLink = `mutation($t: String!, $u: String!) { addMaterial(input: {courseId: "os_full", kind: PAGE,
		title: $t, url: $u}) { id } }`

	link := map[string]any{"t": "canary title", "u": "https://example.com/canary-link"}
	run(story.owner, "", addLink, link)
	run(story.owner, "INVALID_INPUT", addLink, map[string]any{"t": "canary", "u": "javascript:canary"})
	run(story.owner, "INVALID_INPUT", addLink, map[string]any{"t": "canary", "u": 7})
	run(student.browser, "NOT_ALLOWED", addLink, link)
	run(story.owner, "", `mutation { addMaterial(input: {courseId: "os_full", kind: NOTE, title: "canary",
		markdown: "canary note words"}) { id } }`, nil)
	run(story.owner, "", `{ courseStudents(courseId: "os_full", search: "canary search") { total } }`, nil)
	run(story.owner, "", `{ people(search: "canary search") { total } }`, nil)

	// The database fails on the rows themselves, which is a fault of ours and is logged.
	for _, table := range []string{"material", "topics", "syllabuses"} {
		column := map[string]string{"material": "title", "topics": "title", "syllabuses": "label"}[table]
		_, err := story.admin.Exec(t.Context(), "alter table courseflow."+table+" add constraint refuses_"+table+
			" check ("+column+" not like '%boom%') not valid")
		require.NoError(t, err)
	}

	run(story.owner, "INTERNAL", addLink, map[string]any{"t": "canary boom", "u": "https://example.com/canary"})
	run(story.owner, "INTERNAL", imports, map[string]any{"t": "Unit 1\n- canary boom", "v": syllabus.Version})

	assert.NotContains(t, strings.ToLower(story.log.String()), "canary", "the API's log")
	assert.Contains(t, story.log.String(), "graphql field failed")

	written := databaseLog()
	require.Contains(t, written, "refuses_material", "the violation happened and was logged")
	require.Contains(t, written, "refuses_topics")
	assert.NotContains(t, strings.ToLower(written), "canary", "the database's log")
}
