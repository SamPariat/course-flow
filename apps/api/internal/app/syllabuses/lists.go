package syllabuses

import (
	"slices"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/syllabus"
)

// The store and the parser give an empty list as nil. The contract promises lists, so what leaves a use case has them.

// list is a copy that is empty and not nil when there is nothing.
func list[T any](given []T) []T {
	return append(make([]T, 0, len(given)), given...)
}

func unitLists(given []syllabus.Unit) []syllabus.Unit {
	units := list(given)

	for index := range units {
		units[index].Flags = list(units[index].Flags)
		units[index].Topics = list(units[index].Topics)

		for inner := range units[index].Topics {
			topicLists(&units[index].Topics[inner])
		}
	}

	return units
}

func topicLists(topic *syllabus.Topic) {
	topic.Flags = list(topic.Flags)
	topic.Subtopics = list(topic.Subtopics)

	for index := range topic.Subtopics {
		topic.Subtopics[index].Flags = list(topic.Subtopics[index].Flags)
	}
}

func repeatLists(units []syllabus.Unit) []syllabus.Repeat {
	repeats := list(syllabus.Repeats(units))

	for index := range repeats {
		topicLists(&repeats[index].Keep)
		repeats[index].Extra = slices.Clone(repeats[index].Extra)

		for inner := range repeats[index].Extra {
			topicLists(&repeats[index].Extra[inner])
		}
	}

	return repeats
}
