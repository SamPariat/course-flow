// cspell:words labhn gcndn

package syllabus_test

import (
	"slices"
	"strconv"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/syllabus"
)

func sample() []syllabus.Unit {
	return []syllabus.Unit{
		{ID: "u1", Label: "Unit 1", Title: "One", Hours: "8 hrs", Topics: []syllabus.Topic{
			{ID: "t1", Title: "Paths", Number: "1.1", Group: "Graphs", Subtopics: []syllabus.Subtopic{
				{ID: "s1", Title: "a"}, {ID: "s2", Title: "b"},
			}},
			{ID: "t2", Title: "Trees"},
		}},
		{ID: "u2", Label: "Unit 2"},
	}
}

func apply(t *testing.T, change *syllabus.Change) []syllabus.Unit {
	t.Helper()

	before := sample()
	after, err := syllabus.NewEditor(counting()).Apply(before, nil, change)
	require.NoError(t, err)
	assert.Equal(t, sample(), before, "what was there is left as it was")

	return after
}

// order writes the ids of units, their topics and their subtopics.
func order(units []syllabus.Unit) string {
	out := make([]string, 0, len(units))

	for index := range units {
		ids := make([]string, 1, 1+len(units[index].Topics))
		ids[0] = units[index].ID

		for _, topic := range units[index].Topics {
			ids = append(ids, topicIDs(&topic))
		}

		out = append(out, strings.Join(ids, " "))
	}

	return strings.Join(out, "|")
}

func topicIDs(topic *syllabus.Topic) string {
	ids := make([]string, 1, 1+len(topic.Subtopics))
	ids[0] = topic.ID

	for _, line := range topic.Subtopics {
		ids = append(ids, line.ID)
	}

	return strings.Join(ids, "+")
}

func TestEveryChangeByHand(t *testing.T) {
	t.Parallel()

	down := func(id string) *syllabus.Move { return &syllabus.Move{ID: id, Direction: syllabus.Down} }
	up := func(id string) *syllabus.Move { return &syllabus.Move{ID: id, Direction: syllabus.Up} }

	for name, one := range map[string]struct {
		change syllabus.Change
		want   string
	}{
		"add unit": {
			syllabus.Change{AddUnit: &syllabus.AddUnit{Label: "Unit 3"}},
			"u1 t1+s1+s2 t2|u2|u-new1",
		},
		"delete unit":        {syllabus.Change{DeleteUnit: new("u1")}, "u2"},
		"move unit down":     {syllabus.Change{MoveUnit: down("u1")}, "u2|u1 t1+s1+s2 t2"},
		"move unit at end":   {syllabus.Change{MoveUnit: up("u1")}, "u1 t1+s1+s2 t2|u2"},
		"delete topic":       {syllabus.Change{DeleteTopic: new("t1")}, "u1 t2|u2"},
		"move topic":         {syllabus.Change{MoveTopic: down("t1")}, "u1 t2 t1+s1+s2|u2"},
		"move topic at end":  {syllabus.Change{MoveTopic: down("t2")}, "u1 t1+s1+s2 t2|u2"},
		"delete subtopic":    {syllabus.Change{DeleteSubtopic: new("s1")}, "u1 t1+s2 t2|u2"},
		"move subtopic":      {syllabus.Change{MoveSubtopic: up("s2")}, "u1 t1+s2+s1 t2|u2"},
		"move subtopic ends": {syllabus.Change{MoveSubtopic: down("s2")}, "u1 t1+s1+s2 t2|u2"},
		"to another unit": {
			syllabus.Change{MoveTopicToUnit: &syllabus.MoveTopicToUnit{ID: "t1", UnitID: "u2"}},
			"u1 t2|u2 t1+s1+s2",
		},
		"to the same unit": {
			syllabus.Change{MoveTopicToUnit: &syllabus.MoveTopicToUnit{ID: "t1", UnitID: "u1"}},
			"u1 t2 t1+s1+s2|u2",
		},
		"add subtopic": {
			syllabus.Change{AddSubtopic: &syllabus.AddSubtopic{TopicID: "t2", Title: "c"}},
			"u1 t1+s1+s2 t2+s-new1|u2",
		},
		"add topic": {
			syllabus.Change{AddTopic: &syllabus.AddTopic{UnitID: "u2", Title: "Flows"}},
			"u1 t1+s1+s2 t2|u2 t-new1",
		},
	} {
		assert.Equal(t, one.want, order(apply(t, &one.change)), name)
	}
}

func TestChangingWordsByHandMakesOneSpaceOfMany(t *testing.T) {
	t.Parallel()

	messy := "  two\r\n\u00a0 words "

	after := apply(t, &syllabus.Change{UpdateUnit: &syllabus.UpdateUnit{ID: "u1", Label: &messy, Hours: new(" ")}})
	assert.Equal(t, "two words", after[0].Label)
	assert.Equal(t, "One", after[0].Title, "what is left out stays")
	assert.Empty(t, after[0].Hours)

	after = apply(t, &syllabus.Change{UpdateTopic: &syllabus.UpdateTopic{
		ID: "t1", Title: &messy, Number: new(""), Group: new(""),
	}})
	topic := after[0].Topics[0]
	assert.Equal(t, "two words", topic.Title)
	assert.Empty(t, topic.Number)
	assert.Empty(t, topic.Group)

	after = apply(t, &syllabus.Change{UpdateSubtopic: &syllabus.UpdateSubtopic{ID: "s1", Title: messy}})
	assert.Equal(t, "two words", after[0].Topics[0].Subtopics[0].Title)

	after = apply(t, &syllabus.Change{AddTopic: &syllabus.AddTopic{UnitID: "u2", Title: messy, Group: messy}})
	assert.Equal(t, syllabus.Topic{ID: "t-new1", Title: "two words", Group: "two words", AddedByHand: true},
		after[1].Topics[0])
}

func TestATopicAddedByHandTakesBackTheIdOfARemovedOne(t *testing.T) {
	t.Parallel()

	removed := []syllabus.Topic{
		{ID: "gone", Title: "Network flow", Subtopics: []syllabus.Subtopic{{ID: "old-line", Title: "cuts"}}},
		{ID: "twice-1", Title: "Matching"},
		{ID: "twice-2", Title: "matching"},
		{ID: "grouped", Title: "Colouring", Group: "Graphs"},
	}
	add := func(title, group string) string {
		after, err := syllabus.NewEditor(counting()).Apply(sample(), removed,
			&syllabus.Change{AddTopic: &syllabus.AddTopic{UnitID: "u2", Title: title, Group: group}})
		require.NoError(t, err)

		return after[1].Topics[0].ID
	}

	assert.Equal(t, "gone", add("network  FLOW", ""))
	assert.Equal(t, "t-new1", add("Matching", ""), "two fit, so neither")
	assert.Equal(t, "t-new1", add("Colouring", ""), "another group")
	assert.Equal(t, "grouped", add("colouring", "Graphs"))
}

func TestReplacingTakesBackTheIdsOfRemovedTopics(t *testing.T) {
	t.Parallel()

	removed := []syllabus.Topic{
		{ID: "gone", Title: "Flows", Subtopics: []syllabus.Subtopic{{ID: "old-line", Title: "Cuts"}}},
	}
	next := []syllabus.Unit{{ID: "n", Label: "Unit 9", Topics: []syllabus.Topic{
		{ID: "t2", Title: "Flows", Subtopics: []syllabus.Subtopic{{ID: "x", Title: "cuts"}}},
		{ID: "t3", Title: "Flows"},
	}}}

	made := syllabus.NewEditor(counting()).Replace(sample(), next, removed)

	assert.Equal(t, "gone", made[0].Topics[0].ID)
	assert.Equal(t, "old-line", made[0].Topics[0].Subtopics[0].ID)
	assert.Equal(t, "t3", made[0].Topics[1].ID, "one removed topic comes back once")
}

func TestAReceivedDocumentDoesNotTakeAnIdThatIsUsed(t *testing.T) {
	t.Parallel()

	removed := []syllabus.Topic{{ID: "old", Title: "Something else"}}
	received := []syllabus.Unit{{ID: "u1", Label: "Unit 7", Topics: []syllabus.Topic{
		{ID: "t1", Title: "Not paths"}, {ID: "old", Title: "Nor this"}, {ID: "free", Title: "Free"},
	}}}
	editor := syllabus.NewEditor(counting())

	made := editor.Replace(sample(), editor.Received(received, sample(), removed, nil), removed)

	assert.NotEqual(t, "u1", made[0].ID)
	assert.NotEqual(t, "t1", made[0].Topics[0].ID)
	assert.NotEqual(t, "old", made[0].Topics[1].ID)
	assert.Equal(t, "free", made[0].Topics[2].ID)
}

func TestAChangeThatCannotBeMade(t *testing.T) {
	t.Parallel()

	long := strings.Repeat("é", 501)
	blank := " \u00a0"

	for name, one := range map[string]struct {
		change syllabus.Change
		field  string
		why    syllabus.Why
	}{
		"nothing": {syllabus.Change{}, "change", syllabus.WhyMissing},
		"two":     {syllabus.Change{DeleteUnit: new("u1"), DeleteTopic: new("t1")}, "change", syllabus.WhyTwice},
		"no label": {
			syllabus.Change{AddUnit: &syllabus.AddUnit{Label: blank}},
			"change.addUnit.label", syllabus.WhyMissing,
		},
		"no title": {
			syllabus.Change{UpdateTopic: &syllabus.UpdateTopic{ID: "t1", Title: &blank}},
			"change.updateTopic.title", syllabus.WhyMissing,
		},
		"long": {
			syllabus.Change{AddSubtopic: &syllabus.AddSubtopic{TopicID: "t1", Title: long}},
			"change.addSubtopic.title", syllabus.WhyTooLong,
		},
		"zero character": {
			syllabus.Change{AddUnit: &syllabus.AddUnit{Label: "a\x00"}},
			"change.addUnit.label", syllabus.WhyFormat,
		},
		"unit unknown":     {syllabus.Change{DeleteUnit: new("t1")}, "", syllabus.WhyUnknown},
		"topic unknown":    {syllabus.Change{DeleteTopic: new("u1")}, "", syllabus.WhyUnknown},
		"subtopic unknown": {syllabus.Change{DeleteSubtopic: new("t1")}, "", syllabus.WhyUnknown},
		"target unknown": {
			syllabus.Change{MoveTopicToUnit: &syllabus.MoveTopicToUnit{ID: "t1", UnitID: "u9"}},
			"", syllabus.WhyUnknown,
		},
		"direction": {
			syllabus.Change{MoveUnit: &syllabus.Move{ID: "u1"}},
			"change.moveUnit.direction", syllabus.WhyFormat,
		},
	} {
		_, err := syllabus.NewEditor(counting()).Apply(sample(), nil, &one.change)

		var refused syllabus.ChangeError

		require.ErrorAs(t, err, &refused, name)
		assert.Equal(t, syllabus.ChangeError{Field: one.field, Why: one.why}, refused, name)
	}
}

func TestAChangeOverTheLimits(t *testing.T) {
	t.Parallel()

	full := make([]syllabus.Unit, syllabus.MostUnits)
	for index := range full {
		full[index].ID = "u" + strings.Repeat("x", index+1)
	}

	_, err := syllabus.NewEditor(counting()).Apply(full, nil,
		&syllabus.Change{AddUnit: &syllabus.AddUnit{Label: "One more"}})

	var refused syllabus.ChangeError

	require.ErrorAs(t, err, &refused)
	assert.Equal(t, syllabus.ChangeError{Field: "change", Why: syllabus.WhyTooLong}, refused)

	// What does not add can still be done to one that is too large.
	_, err = syllabus.NewEditor(counting()).Apply(append(slices.Clone(full), syllabus.Unit{ID: "over"}), nil,
		&syllabus.Change{DeleteUnit: new("over")})
	require.NoError(t, err)
}

// lettered is a syllabus whose texts hold this many characters: every kind of text once, and titles for the rest.
func lettered(letters int) []syllabus.Unit {
	const each = 500

	note := []syllabus.Flag{{Code: syllabus.FlagNote, Text: "n"}}
	unit := syllabus.Unit{ID: "u1", Label: "l", Title: "ab", Hours: "h", Flags: note}
	unit.Topics = []syllabus.Topic{{
		ID: "t1", Number: "1", Group: "g", Title: "c", Flags: note,
		Subtopics: []syllabus.Subtopic{{ID: "s1", Title: "d", Flags: note}},
	}}

	for left := letters - len("labhn1gcndn"); left > 0; left -= each {
		title := strings.Repeat("\u00e9", min(left, each))
		unit.Topics = append(unit.Topics, syllabus.Topic{ID: "t" + strconv.Itoa(left+1), Title: title})
	}

	return []syllabus.Unit{unit}
}

func TestAChangeOverTheLettersOfAllTexts(t *testing.T) {
	t.Parallel()

	grow := func(title string) *syllabus.Change {
		return &syllabus.Change{UpdateSubtopic: &syllabus.UpdateSubtopic{ID: "s1", Title: title}}
	}

	// Characters, not bytes.
	full, err := syllabus.NewEditor(counting()).Apply(lettered(syllabus.MostLetters-1), nil, grow("d\u00e9"))
	require.NoError(t, err, "at the limit")

	for name, change := range map[string]*syllabus.Change{
		"a unit":   {AddUnit: &syllabus.AddUnit{Label: "e"}},
		"a label":  {UpdateUnit: &syllabus.UpdateUnit{ID: "u1", Label: new("ll")}},
		"hours":    {UpdateUnit: &syllabus.UpdateUnit{ID: "u1", Hours: new("hh")}},
		"a topic":  {AddTopic: &syllabus.AddTopic{UnitID: "u1", Title: "e"}},
		"a group":  {UpdateTopic: &syllabus.UpdateTopic{ID: "t1", Group: new("gg")}},
		"a number": {UpdateTopic: &syllabus.UpdateTopic{ID: "t1", Number: new("11")}},
		"a line":   grow("d\u00e9f"),
	} {
		_, err = syllabus.NewEditor(counting()).Apply(full, nil, change)

		var refused syllabus.ChangeError

		require.ErrorAs(t, err, &refused, name)
		assert.Equal(t, syllabus.ChangeError{Field: "change", Why: syllabus.WhyTooLong}, refused, name)
	}

	// The readings of the document it was read from count too.
	_, err = syllabus.NewEditor(counting()).Apply(lettered(syllabus.MostLetters-1), nil, grow("d\u00e9"), "r")
	require.Error(t, err)

	// What adds no letters can still be done to one that is over.
	over := lettered(syllabus.MostLetters + 10)

	for name, change := range map[string]*syllabus.Change{
		"the same length": grow("e"),
		"a label":         {UpdateUnit: &syllabus.UpdateUnit{ID: "u1", Label: new("m")}},
		"a removal":       {DeleteTopic: new("t1")},
	} {
		_, err = syllabus.NewEditor(counting()).Apply(over, nil, change)
		require.NoError(t, err, name)
	}
}

func TestMergingKeepsTheFirstAndItsLines(t *testing.T) {
	t.Parallel()

	units := []syllabus.Unit{{ID: "u1", Topics: []syllabus.Topic{
		{ID: "a", Title: "Deadlock prevention", Subtopics: []syllabus.Subtopic{{ID: "1", Title: "x"}}},
		{ID: "b", Title: "Other"},
		{ID: "c", Title: "prevention", Group: "Deadlocks", Subtopics: []syllabus.Subtopic{
			{ID: "2", Title: "x"}, {ID: "3", Title: "y"},
		}},
	}}}

	merged, into := syllabus.MergeRepeats(units)

	assert.Equal(t, map[string]string{"c": "a"}, into)
	assert.Equal(t, "u1 a+1+3 b", order(merged))
	assert.Len(t, units[0].Topics, 3, "what was there is left as it was")
}

func TestRandomIdsDiffer(t *testing.T) {
	t.Parallel()

	first, second := syllabus.RandomID("t-"), syllabus.RandomID("t-")

	assert.NotEqual(t, first, second)
	assert.Regexp(t, `^t-[0-9a-f]{12}$`, first)
}
