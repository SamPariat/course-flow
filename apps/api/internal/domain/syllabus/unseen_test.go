// cspell:words bcesses ufeff adeads

package syllabus_test

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/syllabus"
)

// A zero width space, a tag that spells a letter unseen and a soft hyphen.
const stray = "\u200b\U000E0067\u00ad"

// allTexts are the labels, titles, groups and numbers of a draft, in order.
func allTexts(units []syllabus.Unit) []string {
	var out []string

	for _, unit := range units {
		out = append(out, unit.Label, unit.Title, unit.Hours)

		for _, topic := range unit.Topics {
			out = append(out, topic.Number, topic.Group, topic.Title)

			for _, line := range topic.Subtopics {
				out = append(out, line.Title)
			}
		}
	}

	return out
}

func TestReadingDropsWhatNobodySees(t *testing.T) {
	t.Parallel()

	lines := stray + "Unit 1: Pro" + stray + "cesses\n" +
		"1.1 Thr" + stray + "eads\n" +
		stray + "\n" +
		"- \u200d\u2800\n" +
		"1.1.1 " + stray + "\n" +
		"1.1.2 Fibres\n" +
		"- Lo\u2028cks " + stray + "\n"

	draft := syllabus.Read(lines, syllabus.ModeLines)

	require.Empty(t, draft.Problem)
	assert.Equal(t, []string{"Unit 1", "Processes", "", "1.1", "", "Threads", "Fibres", "", "", "- Lo cks"},
		allTexts(draft.Units))

	json := `{"units":[{"label":"\u200b","title":"Pro\u200bcesses","hours":"\u200d","topics":[` +
		`"\u200b\udb40\udc67", "\u200d", {"title":"\ufeffThr\u00adeads","group":"\u200b","number":"1\u200b.1",` +
		`"subtopics":["\u2063","Fib\u2028res"]}]}]}`

	for name, text := range map[string]string{"plain": json, "after a stray one": "\u200b" + json} {
		draft = syllabus.Read(text, syllabus.ModeAuto)

		require.Empty(t, draft.Problem, name)
		assert.Equal(
			t,
			[]string{"Unit 1", "Processes", "", "1.1", "", "Threads", "Fib res"},
			allTexts(draft.Units),
			name,
		)
	}

	// What scripts and emoji need stays.
	kept := "क्\u200dष می\u200cنا \u2764\ufe0f"
	draft = syllabus.Read("- "+kept, syllabus.ModeLines)

	assert.Contains(t, allTexts(draft.Units), kept)
	assert.Empty(t, syllabus.Read(strings.Repeat(stray+"\n", 3), syllabus.ModeParagraph).Units[0].Topics)
}

func TestAChangeByHandDropsWhatNobodySees(t *testing.T) {
	t.Parallel()

	units, err := syllabus.NewEditor(counting()).Apply(sample(), nil, &syllabus.Change{AddTopic: &syllabus.AddTopic{
		UnitID: "u1", Title: stray + "Pag" + stray + "ing \u200d", Group: "\u2800 " + stray,
	}})
	require.NoError(t, err)

	added := units[0].Topics[len(units[0].Topics)-1]
	assert.Equal(t, "Paging", added.Title)
	assert.Empty(t, added.Group)

	for name, change := range map[string]*syllabus.Change{
		"a new topic":   {AddTopic: &syllabus.AddTopic{UnitID: "u1", Title: stray}},
		"a topic":       {UpdateTopic: &syllabus.UpdateTopic{ID: "t1", Title: new("\u200d\u2800")}},
		"a new line":    {AddSubtopic: &syllabus.AddSubtopic{TopicID: "t1", Title: stray}},
		"a new unit":    {AddUnit: &syllabus.AddUnit{Label: stray}},
		"a unit's name": {UpdateUnit: &syllabus.UpdateUnit{ID: "u1", Label: new(stray)}},
	} {
		_, err = syllabus.NewEditor(counting()).Apply(sample(), nil, change)

		var refused syllabus.ChangeError

		require.ErrorAs(t, err, &refused, name)
		assert.Equal(t, syllabus.WhyMissing, refused.Why, name)
	}
}
