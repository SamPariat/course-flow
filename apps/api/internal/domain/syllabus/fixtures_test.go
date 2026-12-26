package syllabus_test

import (
	"bufio"
	"compress/gzip"
	"encoding/json"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/syllabus"
)

// The fixtures hold the old app's answers. Each file has a fixed number of cases, so none can go missing unnoticed.
const (
	parserCases  = 54
	jsonCases    = 13
	replaceCases = 400
	repeatsCases = 211
)

type fixture[I, E any] struct {
	Name     string `json:"name"`
	Input    I      `json:"input"`
	Expected E      `json:"expected"`
}

// fixtures is where the old app's answers are.
const fixtures = "../../../../../tests/fixtures"

func cases[I, E any](t *testing.T, name string, want int) []fixture[I, E] {
	t.Helper()

	path := filepath.Join(fixtures, name+".jsonl.gz")
	file, err := os.Open(path) //nolint:gosec // the path is made of constants and a name written in this file
	require.NoError(t, err)

	t.Cleanup(func() { assert.NoError(t, file.Close()) })

	unzipped, err := gzip.NewReader(file)
	require.NoError(t, err)

	lines := bufio.NewScanner(unzipped)
	lines.Buffer(nil, 1<<22)

	var all []fixture[I, E]

	for lines.Scan() {
		var one fixture[I, E]

		decoder := json.NewDecoder(strings.NewReader(lines.Text()))
		decoder.DisallowUnknownFields()
		require.NoError(t, decoder.Decode(&one), name)

		all = append(all, one)
	}

	require.NoError(t, lines.Err())
	require.Len(t, all, want)

	return all
}

// The shape in which the old app wrote a draft.
type (
	oldSubtopic struct {
		Title string `json:"title"`
	}
	oldTopic struct {
		Title     string        `json:"title"`
		Number    string        `json:"number,omitempty"`
		Group     string        `json:"group,omitempty"`
		Subtopics []oldSubtopic `json:"subtopics,omitempty"`
	}
	oldUnit struct {
		Label  string     `json:"label"`
		Title  string     `json:"title"`
		Hours  string     `json:"hours,omitempty"`
		Flags  []string   `json:"flags,omitempty"`
		Topics []oldTopic `json:"topics,omitempty"`
	}
	oldSkipped struct {
		Text   string `json:"text"`
		Reason string `json:"reason"`
	}
	oldDraft struct {
		Units   []oldUnit    `json:"units,omitempty"`
		Skipped []oldSkipped `json:"skipped,omitempty"`
		Notes   []string     `json:"notes,omitempty"`
	}
)

// sentence is the one mapping from the codes to the sentences of the old app.
func sentence(t *testing.T, code string) string {
	t.Helper()

	sentences := map[string]string{
		string(syllabus.FlagNoUnitHeadings): "The text has no “Unit” headings, so everything was put in one unit. " +
			"Use the editor to split it.",
		string(syllabus.FlagNoTopics):         "No topics were found under this unit.",
		string(syllabus.SkipNotContent):       "Readings, outcomes or similar: not course content",
		string(syllabus.SkipPartOfNotContent): "Part of readings, outcomes or similar",
		string(syllabus.SkipBeforeFirstUnit):  "Before the first unit",
		"split_from_paragraphs": "Topics were split from paragraphs at full stops and commas; headings before a " +
			"colon or a dash became group labels. Check the result against your syllabus before importing.",
	}
	require.Contains(t, sentences, code)

	return sentences[code]
}

func asOld(t *testing.T, draft *syllabus.Draft) oldDraft {
	t.Helper()

	var old oldDraft

	for _, unit := range draft.Units {
		require.Empty(t, unit.ID)

		made := oldUnit{Label: unit.Label, Title: unit.Title, Hours: unit.Hours}
		for _, flag := range unit.Flags {
			made.Flags = append(made.Flags, sentence(t, string(flag.Code)))
		}

		for _, topic := range unit.Topics {
			require.Empty(t, topic.ID)

			one := oldTopic{Title: topic.Title, Number: topic.Number, Group: topic.Group}
			for _, sub := range topic.Subtopics {
				require.Empty(t, sub.ID)

				one.Subtopics = append(one.Subtopics, oldSubtopic{Title: sub.Title})
			}

			made.Topics = append(made.Topics, one)
		}

		old.Units = append(old.Units, made)
	}

	for _, line := range draft.Skipped {
		old.Skipped = append(old.Skipped, oldSkipped{Text: line.Text, Reason: sentence(t, string(line.Reason))})
	}

	if draft.SplitFromParagraphs {
		old.Notes = []string{sentence(t, "split_from_paragraphs")}
	}

	return old
}

func asJSON(t *testing.T, value any) string {
	t.Helper()

	text, err := json.Marshal(value)
	require.NoError(t, err)

	return string(text)
}

func TestReadingATextGivesWhatTheOldAppGave(t *testing.T) {
	t.Parallel()

	type input struct {
		Text string        `json:"text"`
		Mode syllabus.Mode `json:"mode"`
	}

	type expected struct {
		Detected syllabus.Mode `json:"detected"`
		Draft    oldDraft      `json:"draft"`
	}

	for _, one := range cases[input, expected](t, "syllabus-parser", parserCases) {
		t.Run(one.Name, func(t *testing.T) {
			t.Parallel()

			assert.Equal(t, one.Expected.Detected, syllabus.DetectMode(one.Input.Text))

			draft := syllabus.Read(one.Input.Text, one.Input.Mode)
			assert.Empty(t, draft.Problem)
			assert.Equal(t, one.Input.Mode, draft.Mode)
			assert.JSONEq(t, asJSON(t, one.Expected.Draft), asJSON(t, asOld(t, &draft)))
		})
	}
}

func TestReadingJSONGivesWhatTheOldAppGave(t *testing.T) {
	t.Parallel()

	type input struct {
		Text string `json:"text"`
	}

	type expected struct {
		Draft *oldDraft `json:"draft"`
	}

	// The old app said no with its own sentence or the browser's. These are the codes for them.
	problems := map[string]syllabus.Problem{
		"units-missing":    syllabus.ProblemJSONWithoutUnits,
		"units-not-a-list": syllabus.ProblemJSONWithoutUnits,
		"number":           syllabus.ProblemJSONWithoutUnits,
		"nothing":          syllabus.ProblemJSONWithoutUnits,
		"broken":           syllabus.ProblemJSONUnreadable,
		"not-json":         syllabus.ProblemJSONUnreadable,
	}

	for _, one := range cases[input, expected](t, "syllabus-json", jsonCases) {
		t.Run(one.Name, func(t *testing.T) {
			t.Parallel()

			draft := syllabus.Read(one.Input.Text, syllabus.ModeJSON)
			assert.Equal(t, syllabus.ModeJSON, draft.Mode)

			if one.Expected.Draft == nil {
				require.Contains(t, problems, one.Name)
				assert.Equal(t, problems[one.Name], draft.Problem)
				assert.Empty(t, draft.Units)

				return
			}

			assert.Empty(t, draft.Problem)
			assert.JSONEq(t, asJSON(t, one.Expected.Draft), asJSON(t, asOld(t, &draft)))
		})
	}
}

type (
	fixtureSubtopic struct {
		ID    string `json:"id"`
		Title string `json:"title"`
	}
	fixtureTopic struct {
		ID        string            `json:"id"`
		Title     string            `json:"title"`
		Group     string            `json:"group"`
		Subtopics []fixtureSubtopic `json:"subtopics"`
	}
	fixtureUnit struct {
		ID     string         `json:"id"`
		Label  string         `json:"label"`
		Title  string         `json:"title"`
		Topics []fixtureTopic `json:"topics"`
	}
)

func unitsOf(units []fixtureUnit) []syllabus.Unit {
	made := make([]syllabus.Unit, 0, len(units))

	for _, unit := range units {
		one := syllabus.Unit{ID: unit.ID, Label: unit.Label, Title: unit.Title}

		for _, topic := range unit.Topics {
			inner := syllabus.Topic{ID: topic.ID, Title: topic.Title, Group: topic.Group}
			for _, sub := range topic.Subtopics {
				inner.Subtopics = append(inner.Subtopics, syllabus.Subtopic{ID: sub.ID, Title: sub.Title})
			}

			one.Topics = append(one.Topics, inner)
		}

		made = append(made, one)
	}

	return made
}

// counting makes the ids "u-1", "t-2" and so on.
func counting() syllabus.NewID {
	made := 0

	return func(prefix string) string {
		made++

		return prefix + "new" + strconv.Itoa(made)
	}
}

// An id is null where the old app made one up on the spot.
type (
	topicIDsOf struct {
		ID        *string   `json:"id"`
		Subtopics []*string `json:"subtopics"`
	}
	unitIDsOf struct {
		ID     *string      `json:"id"`
		Topics []topicIDsOf `json:"topics"`
	}
)

// idsIn returns every id of the units.
func idsIn(units []syllabus.Unit) map[string]bool {
	known := map[string]bool{}

	for index := range units {
		known[units[index].ID] = true

		for _, topic := range units[index].Topics {
			known[topic.ID] = true
			for _, sub := range topic.Subtopics {
				known[sub.ID] = true
			}
		}
	}

	return known
}

// keptIDs writes the ids of units as the old app's answer does: those it did not know are null.
func keptIDs(units []syllabus.Unit, known map[string]bool) []unitIDsOf {
	seen := func(id string) *string {
		if !known[id] {
			return nil
		}

		return &id
	}
	got := make([]unitIDsOf, 0, len(units))

	for index := range units {
		topics := make([]topicIDsOf, 0, len(units[index].Topics))

		for _, topic := range units[index].Topics {
			subtopics := make([]*string, 0, len(topic.Subtopics))
			for _, sub := range topic.Subtopics {
				subtopics = append(subtopics, seen(sub.ID))
			}

			topics = append(topics, topicIDsOf{ID: seen(topic.ID), Subtopics: subtopics})
		}

		got = append(got, unitIDsOf{ID: seen(units[index].ID), Topics: topics})
	}

	return got
}

func TestReplacingKeepsTheIdsTheOldAppKept(t *testing.T) {
	t.Parallel()

	type input struct {
		Current []fixtureUnit `json:"current"`
		Next    []fixtureUnit `json:"next"`
	}

	for _, one := range cases[input, []unitIDsOf](t, "syllabus-replace", replaceCases) {
		t.Run(one.Name, func(t *testing.T) {
			t.Parallel()

			current, next := unitsOf(one.Input.Current), unitsOf(one.Input.Next)
			made := syllabus.NewEditor(counting()).Replace(current, next, nil)
			known := idsIn(append(current, next...))

			assert.JSONEq(t, asJSON(t, one.Expected), asJSON(t, keptIDs(made, known)))
		})
	}
}

type repeatedGroup struct {
	Keep  string   `json:"keep"`
	Extra []string `json:"extra"`
}

func topicNames(units []syllabus.Unit) [][]string {
	names := make([][]string, 0, len(units))

	for index := range units {
		inUnit := make([]string, 0, len(units[index].Topics))
		for _, topic := range units[index].Topics {
			inUnit = append(inUnit, syllabus.TopicName(&topic))
		}

		names = append(names, inUnit)
	}

	return names
}

func repeatedGroups(units []syllabus.Unit) []repeatedGroup {
	found := syllabus.Repeats(units)
	groups := make([]repeatedGroup, 0, len(found))

	for index := range found {
		repeat := &found[index]

		made := repeatedGroup{Keep: repeat.Keep.ID, Extra: []string{}}
		for _, extra := range repeat.Extra {
			made.Extra = append(made.Extra, extra.ID)
		}

		groups = append(groups, made)
	}

	return groups
}

func TestRepeatsAndNamesAreTheOldApps(t *testing.T) {
	t.Parallel()

	type input struct {
		Units []fixtureUnit `json:"units"`
	}

	type expected struct {
		Names    [][]string      `json:"names"`
		Repeated []repeatedGroup `json:"repeated"`
	}

	for _, one := range cases[input, expected](t, "syllabus-repeats", repeatsCases) {
		t.Run(one.Name, func(t *testing.T) {
			t.Parallel()

			units := unitsOf(one.Input.Units)

			assert.Equal(t, one.Expected.Names, topicNames(units))
			assert.Equal(t, one.Expected.Repeated, repeatedGroups(units))
		})
	}
}
