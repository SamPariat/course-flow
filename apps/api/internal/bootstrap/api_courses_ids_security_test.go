//go:build integration && devtools

// cspell:words testpackage

package bootstrap //nolint:testpackage // It needs the whole-API harness, which is in this package.

// PostgreSQL takes no zero character in a text. An id with one is an id of nothing, wherever it comes in.

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const zeroed = "os\x00x"

type asking struct {
	document  string
	variables map[string]any
}

// askings has every place where the schema takes an id that is a text.
func askings(version int) map[string]asking {
	course := map[string]any{"c": zeroed}
	subject := map[string]any{"s": zeroed}
	changing := func(change map[string]any) asking {
		return asking{changeDocument, map[string]any{"s": "os", "v": version, "c": change}}
	}
	changingAll := asking{changeDocument, map[string]any{"s": zeroed, "v": 0, "c": map[string]any{"deleteTopic": "a"}}}

	return map[string]asking{
		"course":                       {`query($c: ID!) { course(id: $c) { id } }`, course},
		"course, written in the query": {`{ course(id: "a\u0000b") { id } }`, nil},
		"courseStudents":               {`query($c: ID!) { courseStudents(courseId: $c) { nodes { id } } }`, course},
		"courseEditors":                {`query($c: ID!) { courseEditors(courseId: $c) { __typename } }`, course},
		"courseMaterial":               {`query($c: ID!) { courseMaterial(courseId: $c) { id } }`, course},
		"updateCourse": {
			`mutation($c: ID!) { updateCourse(id: $c, input: {name: "n"}) { id } }`,
			course,
		},
		"updateCourse to a subject": {
			`mutation($s: ID!) { updateCourse(id: "os_full", input: {subjectId: $s}) { id } }`,
			subject,
		},
		"createCourse": {`mutation($s: ID!) {
			createCourse(input: {name: "n", colour: "#123456", subjectId: $s}) { id } }`, subject},
		"updateSubject": {
			`mutation($s: ID!) { updateSubject(id: $s, input: {name: "n", short: "n"}) { id } }`,
			subject,
		},
		"giveCourse": {`mutation($c: ID!) {
			giveCourse(courseId: $c, personIds: ["00000000-0000-4000-8000-000000000000"]) { id } }`, course},
		"takeCourse": {`mutation($c: ID!) {
			takeCourse(courseId: $c, personId: "00000000-0000-4000-8000-000000000000") { id } }`, course},
		"setCourseEditor": {
			`mutation($c: ID!) { setCourseEditor(input: {courseId: $c,
			personId: "00000000-0000-4000-8000-000000000000", material: true, tests: false, grades: false}) { id } }`,
			course,
		},
		"addMaterial": {`mutation($c: ID!) {
			addMaterial(input: {courseId: $c, kind: NOTE, title: "t", markdown: "m"}) { id } }`, course},
		"invitePeople": {`mutation($c: ID!) {
			invitePeople(people: [{email: "someone@example.com", courseIds: [$c]}]) { __typename } }`, course},
		"createClassLink": {`mutation($c: ID!) {
			createClassLink(input: {label: "l", maxUses: 1, validDays: 1, courseIds: [$c]}) { __typename } }`, course},
		"syllabus":        {`query($s: ID!) { syllabus(subjectId: $s) { version } }`, subject},
		"receivedSyllabi": {`query($s: ID!) { receivedSyllabi(subjectId: $s) { id } }`, subject},
		"previewSyllabus": {`query($s: ID!) { previewSyllabus(subjectId: $s, text: "- a") { __typename } }`, subject},
		"importSyllabus": {`mutation($s: ID!) {
			importSyllabus(input: {subjectId: $s, baseVersion: 0, text: "- a"}) { version } }`, subject},
		"importSyllabus, received": {
			`mutation($s: ID!, $v: Int!) {
			importSyllabus(input: {subjectId: "os", baseVersion: $v, receivedId: $s}) { version } }`,
			map[string]any{"s": zeroed, "v": version},
		},
		"removeSyllabus": {`mutation($s: ID!) { removeSyllabus(subjectId: $s, baseVersion: 1) { id } }`, subject},
		"mergeRepeatedTopics": {`mutation($s: ID!) {
			mergeRepeatedTopics(subjectId: $s, baseVersion: 1) { version } }`, subject},
		"undoMerge":       {`mutation($s: ID!) { undoMerge(subjectId: $s, baseVersion: 1) { version } }`, subject},
		"changeSyllabus":  changingAll,
		"updateUnit":      changing(map[string]any{"updateUnit": map[string]any{"id": zeroed, "title": "t"}}),
		"deleteUnit":      changing(map[string]any{"deleteUnit": zeroed}),
		"moveUnit":        changing(map[string]any{"moveUnit": map[string]any{"id": zeroed, "direction": "UP"}}),
		"addTopic":        changing(map[string]any{"addTopic": map[string]any{"unitId": zeroed, "title": "t"}}),
		"updateTopic":     changing(map[string]any{"updateTopic": map[string]any{"id": zeroed, "title": "t"}}),
		"deleteTopic":     changing(map[string]any{"deleteTopic": zeroed}),
		"moveTopic":       changing(map[string]any{"moveTopic": map[string]any{"id": zeroed, "direction": "UP"}}),
		"moveTopicToUnit": changing(map[string]any{"moveTopicToUnit": map[string]any{"id": zeroed, "unitId": zeroed}}),
		"addSubtopic":     changing(map[string]any{"addSubtopic": map[string]any{"topicId": zeroed, "title": "t"}}),
		"updateSubtopic":  changing(map[string]any{"updateSubtopic": map[string]any{"id": zeroed, "title": "t"}}),
		"deleteSubtopic":  changing(map[string]any{"deleteSubtopic": zeroed}),
		"moveSubtopic":    changing(map[string]any{"moveSubtopic": map[string]any{"id": zeroed, "direction": "UP"}}),
	}
}

func TestAnIDWithAZeroCharacterIsNotFound(t *testing.T) {
	t.Parallel()

	story := newOwner(t)
	made := story.imported(t, "Unit 1\n- paging")

	var flag any

	story.owner.data(t, "SetFeatureFlag", map[string]any{"name": "OPEN_CLASS_LINKS", "enabled": true},
		"setFeatureFlag", &flag)

	for name, ask := range askings(made.Version) {
		story.freshAllowances()

		got := story.owner.query(t, ask.document, ask.variables)
		assert.Equal(t, "NOT_FOUND", got.code(t), "%s: %s", name, got.body)
	}

	require.NotContains(t, story.log.String(), "graphql field failed")
}
