package syllabus

import (
	"slices"
	"strings"
	"unicode/utf8"
)

// The most that one change by hand puts in a text.
const (
	longestLabel = 100
	longestShort = 50
	longestText  = 500
)

// wholeChange is the field of what is wrong with a change as a whole.
const wholeChange = "change"

// Why a change by hand is refused.
type Why int

// The reasons.
const (
	// WhyMissing is a text that must be there, or no change at all.
	WhyMissing Why = iota + 1
	// WhyTooLong is a long text, or a syllabus that would hold more than it may.
	WhyTooLong
	// WhyTwice is more than one change at once.
	WhyTwice
	// WhyFormat is a text that cannot be stored, or a direction that is none.
	WhyFormat
	// WhyUnknown is an id that the syllabus does not have.
	WhyUnknown
)

// ChangeError says why a change was not made. Field names the input, and is empty for an unknown id. It never holds a
// value.
type ChangeError struct {
	Field string
	Why   Why
}

// Error implements error.
func (e ChangeError) Error() string { return "syllabus: the change was refused at " + e.Field }

// hand is one change being made to a copy of the units. The first thing wrong with it is kept.
type hand struct {
	editor  *Editor
	units   []Unit
	removed []Topic
	failed  *ChangeError
}

// Apply returns the units with the change made. The units it is given stay as they are. readings are those of the
// syllabus's source, which count among its letters. It answers a ChangeError.
func (e *Editor) Apply(units []Unit, removed []Topic, change *Change, readings ...string) ([]Unit, error) {
	h := &hand{editor: e, units: clone(units), removed: removed, failed: nil}
	works := h.works(change)

	switch len(works) {
	case 0:
		return nil, ChangeError{Field: wholeChange, Why: WhyMissing}
	case 1:
	default:
		return nil, ChangeError{Field: wholeChange, Why: WhyTwice}
	}

	works[0]()

	if h.failed != nil {
		return nil, *h.failed
	}

	if grew(units, h.units, readings) {
		return nil, ChangeError{Field: wholeChange, Why: WhyTooLong}
	}

	return h.units, nil
}

// grew reports whether the change added to something that is then over its limit.
func grew(before, after []Unit, readings []string) bool {
	countsBefore, countsAfter := counts(before, readings), counts(after, readings)

	for index, most := range limits() {
		if countsAfter[index] > most && countsAfter[index] > countsBefore[index] {
			return true
		}
	}

	return false
}

// works lists what the change asks for, one for each field that is set.
func (h *hand) works(change *Change) []func() {
	var works []func()

	add := func(set bool, work func()) {
		if set {
			works = append(works, work)
		}
	}

	add(change.AddUnit != nil, func() { h.addUnit(change.AddUnit) })
	add(change.UpdateUnit != nil, func() { h.updateUnit(change.UpdateUnit) })
	add(change.DeleteUnit != nil, func() { h.deleteUnit(*change.DeleteUnit) })
	add(change.MoveUnit != nil, func() { h.moveUnit(change.MoveUnit) })
	add(change.AddTopic != nil, func() { h.addTopic(change.AddTopic) })
	add(change.UpdateTopic != nil, func() { h.updateTopic(change.UpdateTopic) })
	add(change.DeleteTopic != nil, func() { h.deleteTopic(*change.DeleteTopic) })
	add(change.MoveTopic != nil, func() { h.moveTopic(change.MoveTopic) })
	add(change.MoveTopicToUnit != nil, func() { h.moveTopicToUnit(change.MoveTopicToUnit) })
	add(change.AddSubtopic != nil, func() { h.addSubtopic(change.AddSubtopic) })
	add(change.UpdateSubtopic != nil, func() { h.updateSubtopic(change.UpdateSubtopic) })
	add(change.DeleteSubtopic != nil, func() { h.deleteSubtopic(*change.DeleteSubtopic) })
	add(change.MoveSubtopic != nil, func() { h.moveSubtopic(change.MoveSubtopic) })

	return works
}

func (h *hand) fail(field string, why Why) {
	if h.failed == nil {
		h.failed = &ChangeError{Field: field, Why: why}
	}
}

// words makes single spaces of line breaks and runs of spaces, as the old editor did, drops what is not seen, and
// checks the length.
func (h *hand) words(field, text string, most int) string {
	if strings.ContainsRune(text, 0) {
		h.fail(field, WhyFormat)
	}

	text = collapse(visible(collapse(text), nil))

	switch {
	case utf8.RuneCountInString(text) > most:
		h.fail(field, WhyTooLong)
	default:
	}

	return text
}

func (h *hand) required(field, text string, most int) string {
	text = h.words(field, text, most)
	if text == "" {
		h.fail(field, WhyMissing)
	}

	return text
}

// unit finds a unit, and notes it when there is none.
func (h *hand) unit(id string) int {
	at := slices.IndexFunc(h.units, func(unit Unit) bool { return unit.ID == id })
	if at < 0 {
		h.fail("", WhyUnknown)
	}

	return at
}

// place is where something stands within what holds it.
type place = int

// topic finds a topic, and returns its unit and its place in it.
func (h *hand) topic(id string) (int, place, bool) {
	for index := range h.units {
		at := slices.IndexFunc(h.units[index].Topics, func(topic Topic) bool { return topic.ID == id })
		if at >= 0 {
			return index, at, true
		}
	}

	h.fail("", WhyUnknown)

	return 0, 0, false
}

// subtopic finds a line, and returns its topic and its place in it.
func (h *hand) subtopic(id string) (*Topic, int) {
	for index := range h.units {
		for inner := range h.units[index].Topics {
			topic := &h.units[index].Topics[inner]

			at := slices.IndexFunc(topic.Subtopics, func(line Subtopic) bool { return line.ID == id })
			if at >= 0 {
				return topic, at
			}
		}
	}

	h.fail("", WhyUnknown)

	return nil, -1
}

// move takes one item a place up or down. At the end of the list it stays.
func move[T any](h *hand, field string, items []T, from int, direction Direction) {
	to := from

	switch direction {
	case Up:
		to--
	case Down:
		to++
	default:
		h.fail(field, WhyFormat)
	}

	if from >= 0 && to >= 0 && to < len(items) {
		items[from], items[to] = items[to], items[from]
	}
}

func (h *hand) id(prefix string) string {
	return h.editor.fresh(prefix, idsOf(h.units, h.removed))
}

func (h *hand) addUnit(add *AddUnit) {
	label := h.required("change.addUnit.label", add.Label, longestLabel)
	title := h.words("change.addUnit.title", add.Title, longestText)
	h.units = append(h.units, unitOf(h.id("u-"), label, title, ""))
}

func (h *hand) updateUnit(update *UpdateUnit) {
	at := h.unit(update.ID)
	if at < 0 {
		return
	}

	unit := &h.units[at]

	if update.Label != nil {
		unit.Label = h.required("change.updateUnit.label", *update.Label, longestLabel)
	}

	if update.Title != nil {
		unit.Title = h.words("change.updateUnit.title", *update.Title, longestText)
	}

	if update.Hours != nil {
		unit.Hours = h.words("change.updateUnit.hours", *update.Hours, longestShort)
	}
}

func (h *hand) deleteUnit(id string) {
	if at := h.unit(id); at >= 0 {
		h.units = slices.Delete(h.units, at, at+1)
	}
}

func (h *hand) moveUnit(to *Move) {
	move(h, "change.moveUnit.direction", h.units, h.unit(to.ID), to.Direction)
}

// addTopic gives the topic the id of a removed one with its title and group, so that what students wrote is there
// again.
func (h *hand) addTopic(add *AddTopic) {
	title := h.required("change.addTopic.title", add.Title, longestText)
	group := h.words("change.addTopic.group", add.Group, longestText)

	at := h.unit(add.UnitID)
	if at < 0 {
		return
	}

	unit := &h.units[at]
	added := topicOf(title, "", group)
	added.ID, added.AddedByHand = h.id("t-"), true
	unit.Topics = append(unit.Topics, added)
	newMatcher(nil).revive(h.units[at:at+1], h.notIn(h.removed), len(unit.Topics)-1)
}

// notIn leaves out removed topics whose id is in use.
func (h *hand) notIn(removed []Topic) []Topic {
	used := idsOf(h.units, nil)

	return slices.DeleteFunc(slices.Clone(removed), func(topic Topic) bool { return used[topic.ID] })
}

func (h *hand) updateTopic(update *UpdateTopic) {
	unit, at, found := h.topic(update.ID)
	if !found {
		return
	}

	topic := &h.units[unit].Topics[at]

	if update.Title != nil {
		topic.Title = h.required("change.updateTopic.title", *update.Title, longestText)
	}

	if update.Number != nil {
		topic.Number = h.words("change.updateTopic.number", *update.Number, longestShort)
	}

	if update.Group != nil {
		topic.Group = h.words("change.updateTopic.group", *update.Group, longestText)
	}
}

func (h *hand) deleteTopic(id string) {
	if unit, at, found := h.topic(id); found {
		h.units[unit].Topics = slices.Delete(h.units[unit].Topics, at, at+1)
	}
}

func (h *hand) moveTopic(to *Move) {
	if unit, at, found := h.topic(to.ID); found {
		move(h, "change.moveTopic.direction", h.units[unit].Topics, at, to.Direction)
	}
}

func (h *hand) moveTopicToUnit(to *MoveTopicToUnit) {
	target := h.unit(to.UnitID)
	unit, at, found := h.topic(to.ID)

	if target < 0 || !found {
		return
	}

	topic := h.units[unit].Topics[at]
	h.units[unit].Topics = slices.Delete(h.units[unit].Topics, at, at+1)
	h.units[target].Topics = append(h.units[target].Topics, topic)
}

func (h *hand) addSubtopic(add *AddSubtopic) {
	title := h.required("change.addSubtopic.title", add.Title, longestText)

	if unit, at, found := h.topic(add.TopicID); found {
		topic := &h.units[unit].Topics[at]
		topic.Subtopics = append(topic.Subtopics, lineOf(h.id("s-"), title))
	}
}

func (h *hand) updateSubtopic(update *UpdateSubtopic) {
	title := h.required("change.updateSubtopic.title", update.Title, longestText)

	if topic, at := h.subtopic(update.ID); topic != nil {
		topic.Subtopics[at].Title = title
	}
}

func (h *hand) deleteSubtopic(id string) {
	if topic, at := h.subtopic(id); topic != nil {
		topic.Subtopics = slices.Delete(topic.Subtopics, at, at+1)
	}
}

func (h *hand) moveSubtopic(to *Move) {
	if topic, at := h.subtopic(to.ID); topic != nil {
		move(h, "change.moveSubtopic.direction", topic.Subtopics, at, to.Direction)
	}
}
