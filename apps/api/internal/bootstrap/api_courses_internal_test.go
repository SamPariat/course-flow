//go:build integration && devtools

// cspell:words testpackage Postgre

package bootstrap

// What the fields of courses, syllabuses and material answer, through the whole API on a real database.

import (
	"strconv"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

type fieldError struct {
	Field string `json:"field"`
	Rule  string `json:"rule"`
}

type namedError struct {
	Extensions namedFields `json:"extensions"`
}

type namedFields struct {
	Fields []fieldError `json:"fields"`
}

// fields are the ones a refusal names.
func (a answer) fields(t *testing.T) []fieldError {
	t.Helper()

	var shape struct {
		Errors []namedError `json:"errors"`
	}

	a.decode(t, &shape)
	require.NotEmpty(t, shape.Errors, a.body)

	return shape.Errors[0].Extensions.Fields
}

type shownSyllabus struct {
	Version int
	Units   []shownUnit
	Repeats []shownRepeat
}

type shownUnit struct {
	ID     string
	Topics []shownTopic
}

type shownTopic struct {
	ID, Title, Name string
	Subtopics       []shownTitle
}

type shownTitle struct{ Title string }

type shownRepeat struct{ Keep shownID }

type shownID struct{ ID string }

const shownFields = `{ version units { id topics { id title name subtopics { title } } } repeats { keep { id } } }`

func (j *journey) syllabus(t *testing.T, field, document string, variables map[string]any) shownSyllabus {
	t.Helper()

	var found shownSyllabus

	j.owner.must(t, document, variables, field, &found)

	return found
}

func (j *journey) imported(t *testing.T, text string) shownSyllabus {
	t.Helper()

	var current struct{ Version int }

	j.owner.must(t, `query($s: ID!) { syllabus(subjectId: $s) { version } }`, map[string]any{"s": "os"},
		"syllabus", &current)

	return j.syllabus(t, "importSyllabus",
		`mutation($s: ID!, $v: Int!, $t: String!) { importSyllabus(input: {subjectId: $s, baseVersion: $v, text: $t}) `+
			shownFields+` }`, map[string]any{"s": "os", "v": current.Version, "t": text})
}

func (j *journey) changed(t *testing.T, version int, change map[string]any) shownSyllabus {
	t.Helper()

	return j.syllabus(t, "changeSyllabus", changeDocument,
		map[string]any{"s": "os", "v": version, "c": change})
}

const changeDocument = `mutation($s: ID!, $v: Int!, $c: SyllabusChangeInput!) {
	changeSyllabus(subjectId: $s, baseVersion: $v, change: $c) ` + shownFields + ` }`

func newOwner(t *testing.T) *journey {
	t.Helper()

	story := &journey{system: newSystem(t)}
	story.ownerSignsIn(t)

	return story
}

// The reader makes a topic or a subtopic without a title of a line that is only punctuation, as the old app does.
func TestASyllabusKeepsTitlesThatAreEmpty(t *testing.T) {
	t.Parallel()

	story := newOwner(t)
	made := story.imported(t, "Unit 1\n- .\n- paging\n  - .")
	require.Len(t, made.Units, 1)
	require.Len(t, made.Units[0].Topics, 2)
	assert.Empty(t, made.Units[0].Topics[0].Title)
	require.Len(t, made.Units[0].Topics[1].Subtopics, 1)
	assert.Empty(t, made.Units[0].Topics[1].Subtopics[0].Title)

	read := story.syllabus(t, "syllabus", `{ syllabus(subjectId: "os") `+shownFields+` }`, nil)
	assert.Equal(t, made, read)
}

func TestAChangeIsExactlyOne(t *testing.T) {
	t.Parallel()

	story := newOwner(t)
	made := story.imported(t, "Unit 1\n- paging")

	for rule, change := range map[string]map[string]any{
		"required": {},
		"unique":   {"deleteUnit": made.Units[0].ID, "deleteTopic": made.Units[0].Topics[0].ID},
	} {
		got := story.owner.query(t, changeDocument, map[string]any{"s": "os", "v": made.Version, "c": change})
		assert.Equal(t, "INVALID_INPUT", got.code(t), got.body)
		assert.Equal(t, []fieldError{{Field: "change", Rule: rule}}, got.fields(t))
	}

	// Null is not a field that is set.
	after := story.changed(t, made.Version, map[string]any{
		"deleteUnit": nil, "addTopic": map[string]any{"unitId": made.Units[0].ID, "title": "frames"},
	})
	assert.Len(t, after.Units[0].Topics, 2)
}

// What a student wrote hangs on an id, so one that was merged away is never given to a topic again, not even by the
// document that first had it.
func TestAMergedIDIsNotGivenAwayByImportingTheDocumentAgain(t *testing.T) {
	t.Parallel()

	const importing = `mutation($v: Int!) {
		importSyllabus(input: {subjectId: "os", baseVersion: $v, receivedId: "os-pdf"}) ` + shownFields + ` }`

	story := newOwner(t)
	made := story.syllabus(t, "syllabus", `{ syllabus(subjectId: "os") `+shownFields+` }`, nil)
	first, second := made.Units[0].Topics[0], made.Units[0].Topics[1]
	require.Equal(t, []string{"os-pdf-u1-t1", "os-pdf-u1-t2"}, []string{first.ID, second.ID})

	renamed := story.changed(t, made.Version, map[string]any{"updateTopic": map[string]any{
		"id": second.ID, "title": first.Title,
	}})
	merged := story.syllabus(t, "mergeRepeatedTopics", `mutation($v: Int!) {
		mergeRepeatedTopics(subjectId: "os", baseVersion: $v) `+shownFields+` }`, map[string]any{"v": renamed.Version})
	again := story.syllabus(t, "importSyllabus", importing, map[string]any{"v": merged.Version})

	for _, unit := range again.Units {
		for _, topic := range unit.Topics {
			assert.NotEqual(t, second.ID, topic.ID)
		}
	}

	var became string

	require.NoError(t, story.admin.QueryRow(t.Context(), `select coalesce(merged_into, '') from courseflow.topics
		where subject_id = 'os' and id = $1`, second.ID).Scan(&became))
	assert.Equal(t, first.ID, became)
}

// A topic that others were merged into can itself be merged. Undoing that second merge leaves the first as it was.
func TestAMergeOnAMergeIsUndoneAloneInPostgreSQL(t *testing.T) {
	t.Parallel()

	story := newOwner(t)
	made := story.imported(t, "Unit 1\n- paging\n- paging\n- frames")
	require.Len(t, made.Units[0].Topics, 3)
	require.Len(t, made.Repeats, 1)

	unit := made.Units[0].ID
	first, copied := made.Units[0].Topics[0].ID, made.Units[0].Topics[1].ID
	merge := func(version int) shownSyllabus {
		return story.syllabus(t, "mergeRepeatedTopics", `mutation($v: Int!) {
			mergeRepeatedTopics(subjectId: "os", baseVersion: $v) `+shownFields+` }`, map[string]any{"v": version})
	}
	once := merge(made.Version)
	require.Len(t, once.Units[0].Topics, 2)

	// A third of the same name, moved above the first, which it then takes in.
	added := story.changed(t, once.Version, map[string]any{"addTopic": map[string]any{
		"unitId": unit, "title": "paging",
	}})
	above := added.Units[0].Topics[2].ID
	moved := added

	for range 2 {
		moved = story.changed(t, moved.Version, map[string]any{"moveTopic": map[string]any{
			"id": above, "direction": "UP",
		}})
	}

	require.Equal(t, above, moved.Units[0].Topics[0].ID)

	twice := merge(moved.Version)
	require.Len(t, twice.Units[0].Topics, 2)

	mergedInto := func(id string) string {
		var found string

		require.NoError(t, story.admin.QueryRow(t.Context(), `select coalesce(merged_into, '')
			from courseflow.topics where subject_id = 'os' and id = $1`, id).Scan(&found))

		return found
	}
	assert.Equal(t, above, mergedInto(first))

	undo := `mutation($v: Int!) { undoMerge(subjectId: "os", baseVersion: $v) ` + shownFields + ` }`
	undone := story.syllabus(t, "undoMerge", undo, map[string]any{"v": twice.Version})
	assert.Equal(t, moved.Units, undone.Units)
	assert.Equal(t, twice.Version+1, undone.Version)
	assert.Empty(t, mergedInto(first))
	assert.Empty(t, mergedInto(above))
	assert.Equal(t, first, mergedInto(copied), "the first merge stays")

	// Only the last merge can be taken back.
	got := story.owner.query(t, undo, map[string]any{"v": undone.Version})
	assert.Equal(t, "CONFLICT", got.code(t), got.body)
}

// The most that a syllabus holds goes in and comes back out, within the limits on cost, size and time.
func TestAWholeSyllabusFits(t *testing.T) {
	t.Parallel()

	story := newOwner(t)
	text := new(strings.Builder)

	for unit := range 20 {
		_, err := text.WriteString("Unit " + strconv.Itoa(unit+1) + "\n")
		require.NoError(t, err)

		for topic := range 100 {
			_, err = text.WriteString("- topic " + strconv.Itoa(unit*100+topic) + " of memory management\n")
			require.NoError(t, err)
		}
	}

	made := story.imported(t, text.String())
	require.Len(t, made.Units, 20)

	whole := story.syllabus(t, "syllabus", `{ syllabus(subjectId: "os") `+shownFields+` }`, nil)
	topics := 0

	for _, unit := range whole.Units {
		topics += len(unit.Topics)
	}

	assert.Equal(t, 2000, topics)

	// Longer in bytes than in characters: 200,000 of four bytes each.
	var draft struct{ Mode string }

	story.owner.must(t, `query($t: String!) { previewSyllabus(subjectId: "os", text: $t) { mode } }`,
		map[string]any{"t": strings.Repeat("𝔸", 200_000)}, "previewSyllabus", &draft)
	assert.NotEmpty(t, draft.Mode)
}

// listed is a person, an invite or a line of an upload.
type listed struct {
	ID      string
	Courses []namedCourse
}

type namedCourse struct {
	ID      string
	Can     permissions
	Subject namedSubject
}

type namedSubject struct {
	ID      string
	Courses []shownID
}

func TestTheOwnersListsNameCoursesWithTheirSubjects(t *testing.T) {
	t.Parallel()

	story := newOwner(t)
	who := story.member(t, "canary.listed@example.com")
	story.invitePerson(t, "canary.waiting@example.com", "")

	const fields = `{ id can { manage } subject { id courses { id } } }`

	check := func(courses []namedCourse) {
		require.Len(t, courses, 1)
		assert.Equal(t, "os_full", courses[0].ID)
		assert.True(t, courses[0].Can.Manage)
		assert.Equal(t, "os", courses[0].Subject.ID)
		assert.Len(t, courses[0].Subject.Courses, 3)
	}

	var people struct{ Nodes []listed }

	story.owner.must(t, `{ people { nodes { id courses `+fields+` } } }`, nil, "people", &people)

	for _, person := range people.Nodes {
		if person.ID == who.id {
			check(person.Courses)
		}
	}

	var invites []listed

	story.owner.must(t, `{ invites { state courses `+fields+` } }`, nil, "invites", &invites)
	require.NotEmpty(t, invites)

	for _, invite := range invites {
		check(invite.Courses)
	}

	var rows []listed

	story.owner.must(t, `{ previewPeopleUpload(csv: "email,courses\ncanary.row@example.com,os_full") {
		courses `+fields+` } }`, nil, "previewPeopleUpload", &rows)
	require.Len(t, rows, 1)
	check(rows[0].Courses)
}

func TestLimitsOnListsNameTheirField(t *testing.T) {
	t.Parallel()

	story := newOwner(t)
	got := story.owner.query(t, `mutation { giveCourse(courseId: "os_full", personIds: []) { id } }`, nil)
	assert.Equal(t, []fieldError{{Field: "personIds", Rule: "required"}}, got.fields(t), got.body)

	_, err := story.admin.Exec(t.Context(), `with made as (
			insert into courseflow.users (email, display_name, email_confirmed)
			select 'canary.' || n || '@example.com', 'canary', true from generate_series(1, 100) n returning id
		)
		insert into courseflow.course_editors (user_id, course_id, tests) select id, 'os_full', true from made`)
	require.NoError(t, err)

	who := story.member(t, "canary.late@example.com")
	got = story.owner.query(t, `mutation($p: UUID!) { setCourseEditor(input: {courseId: "os_full", personId: $p,
		material: true, tests: false, grades: false}) { id } }`, map[string]any{"p": who.id})
	assert.Equal(t, []fieldError{{Field: "personId", Rule: "max"}}, got.fields(t), got.body)
}

func TestTheLibraryIsBehindItsFlag(t *testing.T) {
	t.Parallel()

	story := newOwner(t)
	who := story.member(t, "canary.reader@example.com")

	var done any

	story.owner.data(t, "SetFeatureFlag", map[string]any{"name": "COURSE_MATERIAL", "enabled": false},
		"setFeatureFlag", &done)

	for _, document := range []string{
		`{ library { id } }`,
		`{ libraryMaterial(id: "00000000-0000-0000-0000-000000000000") { id } }`,
		`mutation { setMaterialStatus(id: "00000000-0000-0000-0000-000000000000", status: COMPLETED) { id } }`,
	} {
		got := who.query(t, document, nil)
		assert.Equal(t, "FEATURE_OFF", got.code(t), "%s: %s", document, got.body)
	}
}

// A list holds no text of a note: a long list of long notes is asked for often, and one note's text once.
func TestANoteHasItsTextOnItsOwnAndNotInAList(t *testing.T) {
	t.Parallel()

	story := newOwner(t)

	var done any

	story.owner.data(t, "SetFeatureFlag", map[string]any{"name": "COURSE_MATERIAL", "enabled": true},
		"setFeatureFlag", &done)

	var added writtenNote

	story.owner.must(t, `mutation { addMaterial(input: {courseId: "os_full", kind: NOTE, title: "a",
		markdown: "the text"}) { id markdown } }`, nil, "addMaterial", &added)
	assert.Equal(t, "the text", added.Markdown)

	var published writtenNote

	story.owner.must(t, `mutation($id: UUID!) { setMaterialPublished(id: $id, published: true) { markdown } }`,
		map[string]any{"id": added.ID}, "setMaterialPublished", &published)
	assert.Equal(t, "the text", published.Markdown)

	for field, document := range map[string]string{
		"courseMaterial": `{ courseMaterial(courseId: "os_full") { markdown } }`,
		"library":        `{ library { markdown } }`,
	} {
		got := story.owner.query(t, document, nil)
		assert.JSONEq(t, `{"data":{"`+field+`":[{"markdown":null}]}}`, got.body)
	}

	for field, document := range map[string]string{
		"libraryMaterial": `query($id: UUID!) { libraryMaterial(id: $id) { markdown } }`,
		"materialItem":    `query($id: UUID!) { materialItem(id: $id) { markdown } }`,
	} {
		var read writtenNote

		story.owner.must(t, document, map[string]any{"id": added.ID}, field, &read)
		assert.Equal(t, "the text", read.Markdown, field)
	}
}

type writtenNote struct{ ID, Markdown string }
