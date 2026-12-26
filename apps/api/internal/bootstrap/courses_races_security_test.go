//go:build integration && devtools

// cspell:words testpackage

package bootstrap //nolint:testpackage // It needs the whole-API harness, which is in this package.

// Two changes made to the same version at once: one is kept, and the other is told.

import (
	"strconv"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestOfTwoChangesToOneVersionOneIsKept(t *testing.T) {
	t.Parallel()

	story := newOwner(t)
	unit := story.imported(t, "Unit 1\n- paging").Units[0].ID

	var note struct{ ID string }

	story.owner.must(t, `mutation { addMaterial(input: {courseId: "os_full", kind: NOTE, title: "a",
		markdown: "b"}) { id } }`, nil, "addMaterial", &note)

	for round := range rounds {
		story.freshAllowances()

		var current struct{ Version int }

		story.owner.must(t, `{ syllabus(subjectId: "os") { version } }`, nil, "syllabus", &current)

		change := func() answer {
			return story.owner.query(t, changeDocument, map[string]any{
				"s": "os", "v": current.Version,
				"c": map[string]any{"addTopic": map[string]any{"unitId": unit, "title": "t" + strconv.Itoa(round)}},
			})
		}
		oneWon(t, atOnce(change, change), "syllabus")

		var held []struct {
			ID      string
			Version int
		}

		story.owner.must(t, `{ courseMaterial(courseId: "os_full") { id version } }`, nil, "courseMaterial", &held)
		require.Len(t, held, 1)

		edit := func(title string) func() answer {
			return func() answer {
				return story.owner.query(t, `mutation($id: UUID!, $v: Int!, $t: String!) {
					updateMaterial(input: {id: $id, baseVersion: $v, title: $t}) { version } }`,
					map[string]any{"id": note.ID, "v": held[0].Version, "t": title})
			}
		}
		oneWon(t, atOnce(edit("x"+strconv.Itoa(round)), edit("y"+strconv.Itoa(round))), "note")
	}

	story.freshAllowances()
	story.bothInFlight(t, unit, note.ID)
}

// bothInFlight holds the tables back until both requests have started, so that they are certain to overlap.
func (j *journey) bothInFlight(t *testing.T, unit, note string) {
	t.Helper()

	var current struct{ Version int }

	j.owner.must(t, `{ syllabus(subjectId: "os") { version } }`, nil, "syllabus", &current)

	change := func() answer {
		return j.owner.query(t, changeDocument, map[string]any{
			"s": "os", "v": current.Version,
			"c": map[string]any{"addTopic": map[string]any{"unitId": unit, "title": "last"}},
		})
	}
	oneWon(t, j.lineUpBehind(t, "lock table courseflow.topics in exclusive mode", change, change), "syllabus")

	var held []struct{ Version int }

	j.owner.must(t, `{ courseMaterial(courseId: "os_full") { version } }`, nil, "courseMaterial", &held)
	require.Len(t, held, 1)

	edit := func(title string) func() answer {
		return func() answer {
			return j.owner.query(t, `mutation($id: UUID!, $v: Int!, $t: String!) {
				updateMaterial(input: {id: $id, baseVersion: $v, title: $t}) { version } }`,
				map[string]any{"id": note, "v": held[0].Version, "t": title})
		}
	}
	oneWon(t, j.lineUpBehind(t, "lock table courseflow.material in exclusive mode", edit("p"), edit("q")), "note")
}

func oneWon(t *testing.T, answers []answer, what string) {
	t.Helper()

	codes := make([]string, 0, len(answers))
	for _, got := range answers {
		codes = append(codes, got.code(t))
	}

	assert.ElementsMatch(t, []string{"", "CONFLICT"}, codes, what)
}
