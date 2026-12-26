package syllabus

import (
	"slices"
	"unicode/utf8"
)

// Editor changes the units of a syllabus. It makes the ids of what is new.
type Editor struct {
	newID NewID
}

// NewEditor returns one that takes new ids from newID.
func NewEditor(newID NewID) *Editor {
	return &Editor{newID: newID}
}

// clone copies the units down to their subtopics, so that changing the copy leaves the first as it was.
func clone(units []Unit) []Unit {
	out := slices.Clone(units)

	for index := range out {
		out[index].Flags = slices.Clone(out[index].Flags)
		out[index].Topics = slices.Clone(out[index].Topics)

		for inner := range out[index].Topics {
			topic := &out[index].Topics[inner]
			topic.Flags = slices.Clone(topic.Flags)
			topic.Subtopics = slices.Clone(topic.Subtopics)
		}
	}

	return out
}

// idsOf returns every id in use.
func idsOf(units []Unit, removed []Topic) map[string]bool {
	ids := map[string]bool{}

	note := func(topic *Topic) {
		ids[topic.ID] = true
		for _, line := range topic.Subtopics {
			ids[line.ID] = true
		}
	}

	for index := range units {
		ids[units[index].ID] = true
		for inner := range units[index].Topics {
			note(&units[index].Topics[inner])
		}
	}

	for index := range removed {
		note(&removed[index])
	}

	return ids
}

// Draft gives ids to the units of a draft, none of which the syllabus or its removed topics use.
func (e *Editor) Draft(units, current []Unit, removed []Topic) []Unit {
	out := clone(units)
	e.renew(out, idsOf(current, removed), func(string) bool { return true })

	return out
}

// Received keeps the ids of a received document, except those that the syllabus or a removed topic uses, and the
// taken ones, which a topic somewhere has or once had. Replace then gives back those of what is matched.
func (e *Editor) Received(units, current []Unit, removed []Topic, taken []string) []Unit {
	out := clone(units)
	used := idsOf(current, removed)

	for _, id := range taken {
		used[id] = true
	}

	unfree := idsOf(out, removed)
	for id := range used {
		unfree[id] = true
	}

	e.renew(out, unfree, func(id string) bool { return used[id] })

	return out
}

// Replace is the old app's reconcileIds: units, topics and subtopics that are in both keep their ids, so that what
// students wrote stays with them. A topic that finds nothing in current takes the id of a removed one with the same
// title and group, if exactly one fits.
func (e *Editor) Replace(current, next []Unit, removed []Topic) []Unit {
	m := newMatcher(current)
	out := clone(next)
	matched := make([]bool, len(out))

	for index := range out {
		unit := &out[index]
		matched[index] = m.unit(unit)

		found := ""
		if matched[index] {
			found = unit.ID
		}

		for inner := range unit.Topics {
			m.topic(&unit.Topics[inner], found)
		}
	}

	e.separate(out, matched, m, idsOf(out, removed))
	m.revive(out, removed, 0)

	return out
}

// separate gives a new id to what did not match and has an id that was just handed to a matched item.
func (e *Editor) separate(units []Unit, matched []bool, m *matcher, taken map[string]bool) {
	handed := func(id string) bool { return m.usedUnits[id] || m.usedTopics[id] }

	for index := range units {
		if !matched[index] && handed(units[index].ID) {
			units[index].ID = e.fresh("u-", taken)
		}

		for inner := range units[index].Topics {
			if topic := &units[index].Topics[inner]; !m.matched[topic] && handed(topic.ID) {
				topic.ID = e.fresh("t-", taken)
			}
		}
	}
}

// fresh makes an id that is not taken, and takes it.
func (e *Editor) fresh(prefix string, taken map[string]bool) string {
	for {
		if id := e.newID(prefix); !taken[id] {
			taken[id] = true

			return id
		}
	}
}

// renew replaces the ids for which replace says so.
func (e *Editor) renew(units []Unit, taken map[string]bool, replace func(string) bool) {
	renew := func(id *string, prefix string) {
		if replace(*id) {
			*id = e.fresh(prefix, taken)
		}
	}

	for index := range units {
		renew(&units[index].ID, "u-")

		for inner := range units[index].Topics {
			topic := &units[index].Topics[inner]
			renew(&topic.ID, "t-")

			for last := range topic.Subtopics {
				renew(&topic.Subtopics[last].ID, "s-")
			}
		}
	}
}

// counts are the numbers of units, topics and subtopics, and of characters in all their texts and the readings.
func counts(units []Unit, readings []string) [4]int {
	out := [4]int{len(units), 0, 0, 0}
	letters := func(flags []Flag, texts ...string) {
		for _, text := range texts {
			out[3] += utf8.RuneCountInString(text)
		}

		for _, flag := range flags {
			out[3] += utf8.RuneCountInString(flag.Text)
		}
	}

	letters(nil, readings...)

	for index := range units {
		unit := &units[index]
		out[1] += len(unit.Topics)
		letters(unit.Flags, unit.Label, unit.Title, unit.Hours)

		for inner := range unit.Topics {
			topic := &unit.Topics[inner]
			out[2] += len(topic.Subtopics)
			letters(topic.Flags, topic.Number, topic.Title, topic.Group)

			for _, line := range topic.Subtopics {
				letters(line.Flags, line.Title)
			}
		}
	}

	return out
}

// limits are the most of each of the counts.
func limits() [4]int { return [4]int{MostUnits, MostTopics, MostSubtopics, MostLetters} }
