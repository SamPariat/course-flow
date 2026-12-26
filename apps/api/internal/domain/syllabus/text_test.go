// cspell:words ΟΔΟΣ οδοσ οδός ǅ ﬁle

package syllabus_test

// cspell:words ufeff Textboo fessment Énergie İstanbul

import (
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/syllabus"
)

func titles(unit *syllabus.Unit) []string {
	out := make([]string, 0, len(unit.Topics))
	for _, topic := range unit.Topics {
		out = append(out, topic.Title)
	}

	return out
}

func TestSpacesAreJavaScriptsNotGos(t *testing.T) {
	t.Parallel()

	// A non-breaking space, a thin space, an ideographic space and a byte order mark are spaces to the old app.
	draft := syllabus.Read("\ufeffUnit\u00a01:\u3000Graphs\u00a0\n\u20091.1\u00a0Paths\u00a0and\u2009walks\ufeff",
		syllabus.ModeLines)

	require.Len(t, draft.Units, 1)
	assert.Equal(t, "Unit 1", draft.Units[0].Label)
	assert.Equal(t, "Graphs", draft.Units[0].Title)
	assert.Equal(t, []string{"Paths and walks"}, titles(&draft.Units[0]))
	assert.Equal(t, "1.1", draft.Units[0].Topics[0].Number)

	// The next-line character is not.
	draft = syllabus.Read("Unit 1\nPaths\u0085walks", syllabus.ModeLines)
	assert.Equal(t, []string{"Paths\u0085walks"}, titles(&draft.Units[0]))
}

func TestLettersOutsideASCIIDoNotMatchTheHeadings(t *testing.T) {
	t.Parallel()

	// The long s and the Kelvin sign are not an s and a k to the old app.
	draft := syllabus.Read("Unit 1\nTextboo\u212a\nA\u017f\u017fessment", syllabus.ModeLines)

	assert.Empty(t, draft.Skipped)
	assert.Len(t, draft.Units[0].Topics, 2)

	draft = syllabus.Read("UNIT 1\nTEXT BOOKS\nOne", syllabus.ModeLines)
	assert.Len(t, draft.Skipped, 2)
}

func TestLengthsAreCountedAsJavaScriptCountsThem(t *testing.T) {
	t.Parallel()

	// A heading before a dash has at most 70 characters, and a face counts as two.
	head := strings.Repeat("\U0001F600", 36)
	draft := syllabus.Read("Unit 1\n"+head+" – one, two", syllabus.ModeParagraph)
	assert.Equal(t, []string{head + " – one", "two"}, titles(&draft.Units[0]))
	assert.Empty(t, draft.Units[0].Topics[0].Group)

	head = strings.Repeat("\U0001F600", 35)
	draft = syllabus.Read("Unit 1\n"+head+" – one, two", syllabus.ModeParagraph)
	assert.Equal(t, []string{"one", "two"}, titles(&draft.Units[0]))
	assert.Equal(t, head, draft.Units[0].Topics[0].Group)

	// A character alone outside the basic plane is long enough to be a heading.
	draft = syllabus.Read("Unit 1\n\U0001F600 – one, two", syllabus.ModeParagraph)
	assert.Equal(t, "\U0001F600", draft.Units[0].Topics[0].Group)
}

func TestMatchingIgnoresCaseAccentsAndQuotes(t *testing.T) {
	t.Parallel()

	for _, pair := range [][2]string{
		{"Énergie “libre”", "energie libre"},
		{"ΟΔΟΣ", "οδος"},
		{"Ǆ ﬁle ²", "dž file 2"},
		{"İstanbul", "istanbul"},
		{"한글", "\u1112\u1161\u11ab\u1100\u1173\u11af"},
		{"A\u00a0–\u00a0B", "a - b"},
	} {
		current := []syllabus.Unit{{ID: "u", Label: "Unit 1", Topics: []syllabus.Topic{{ID: "old", Title: pair[1]}}}}
		next := []syllabus.Unit{{ID: "n", Label: "UNIT 1", Topics: []syllabus.Topic{{ID: "new", Title: pair[0]}}}}

		made := syllabus.NewEditor(counting()).Replace(current, next, nil)

		assert.Equal(t, "old", made[0].Topics[0].ID, pair[0])
	}
}

func TestHostileTextsAreReadQuickly(t *testing.T) {
	t.Parallel()

	const size = 200_000

	fill := func(piece string) string { return strings.Repeat(piece, size/len([]rune(piece))) }

	for name, text := range map[string]string{
		"short lines":       fill("a\n"),
		"unit headings":     fill("unit 1\n"),
		"spaces":            "Unit 1\n" + fill(" ") + "x",
		"open brackets":     "Unit 1\n" + fill("(") + ")",
		"hours that almost": "Unit 1\nx " + fill("(1 ") + ")",
		"commas":            "Unit 1\n" + fill("a,"),
		"sentences":         "Unit 1\n" + fill("A. "),
		"dashes":            "Unit 1\n" + fill("a – "),
		"colons":            "Unit 1\n" + fill("a: "),
		"stops":             "Unit 1\n" + fill("."),
		"wide":              "Unit 1\n" + fill("\U0001F600 - "),
		"numbers":           "Unit 1\n" + fill("1."),
		"nested brackets":   "[" + fill("["),
		"json":              `[{"topics":[` + fill(`"a",`) + `"a"]}]`,
	} {
		for _, mode := range []syllabus.Mode{syllabus.ModeAuto, syllabus.ModeLines, syllabus.ModeParagraph} {
			began := time.Now()

			syllabus.Read(text, mode)

			// Under a tenth of a second by itself. With the race detector, on a busy computer of GitHub's, one took 7
			// seconds. What this is to find takes minutes: work that grows with the square of the length.
			assert.Less(t, time.Since(began), 20*time.Second, "%s %s", name, mode)
			t.Log(name, mode, time.Since(began))
		}
	}
}

func TestTooMuchIsAProblemAndNoUnits(t *testing.T) {
	t.Parallel()

	for name, text := range map[string]string{
		"units":     strings.Repeat("Unit 1\n", syllabus.MostUnits+1),
		"topics":    "Unit 1\n" + strings.Repeat("a\n", syllabus.MostTopics+1),
		"subtopics": "Unit 1\n1. a\n" + strings.Repeat("1.1.1 b\n", syllabus.MostSubtopics+1),
	} {
		draft := syllabus.Read(text, syllabus.ModeLines)

		assert.Equal(t, syllabus.ProblemTooLarge, draft.Problem, name)
		assert.Empty(t, draft.Units, name)
	}

	assert.Empty(t, syllabus.Read(strings.Repeat("Unit 1\n", syllabus.MostUnits), syllabus.ModeLines).Problem)
}

func TestTheLettersOfAllTextsHaveALimit(t *testing.T) {
	t.Parallel()

	// One unit whose label, title, group and topics hold this many characters.
	text := func(letters int) string {
		const each = 500

		topics := []string{}
		for left := letters - len("Unit 1ug"); left > 0; left -= each {
			topics = append(topics, `"`+strings.Repeat("a", min(left, each))+`"`)
		}

		topics[0] = `{"group":"g","title":` + topics[0] + `}`

		return `[{"title":"u","topics":[` + strings.Join(topics, ",") + `]}]`
	}

	full := syllabus.Read(text(syllabus.MostLetters), syllabus.ModeJSON)
	assert.Empty(t, full.Problem)
	require.Len(t, full.Units, 1)

	over := syllabus.Read(text(syllabus.MostLetters+1), syllabus.ModeJSON)
	assert.Equal(t, syllabus.ProblemTooLarge, over.Problem)
	assert.Empty(t, over.Units)
}

func TestZeroCharactersInJSONAreDropped(t *testing.T) {
	t.Parallel()

	draft := syllabus.Read(`[{"title":"a\u0000b","topics":["\u0000"]}]`, syllabus.ModeJSON)

	require.Len(t, draft.Units, 1)
	assert.Equal(t, "ab", draft.Units[0].Title)
	assert.Empty(t, draft.Units[0].Topics)
}
