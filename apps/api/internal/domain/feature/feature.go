// Package feature holds the switches that turn parts of the app on and off.
package feature

import (
	"slices"
	"time"
	"uuid"
)

// Name is a feature that has a switch.
type Name string

// The features, in the order they are listed.
const (
	AIGrading      Name = "ai_grading"
	GroupTests     Name = "group_tests"
	MockTests      Name = "mock_tests"
	ExamRescue     Name = "exam_rescue"
	BookQuestions  Name = "book_questions"
	SpeedExtension Name = "speed_extension"
	OfflineTicks   Name = "offline_ticks"
	OpenClassLinks Name = "open_class_links"
	CourseMaterial Name = "course_material"
)

// Flag is one switch and the people for whom it is different.
type Flag struct {
	Name       Name
	Enabled    bool
	Exceptions map[uuid.UUID]bool
	// UpdatedAt is nil until somebody changes it.
	UpdatedAt *time.Time
}

// IsOnFor reports whether the feature is on for one person.
func (f Flag) IsOnFor(person uuid.UUID) bool {
	if different, found := f.Exceptions[person]; found {
		return different
	}

	return f.Enabled
}

// All returns every feature, in the order they are listed.
func All() []Name {
	return []Name{
		AIGrading, GroupTests, MockTests, ExamRescue, BookQuestions, SpeedExtension, OfflineTicks, OpenClassLinks,
		CourseMaterial,
	}
}

// IsKnown reports whether there is a feature of this name.
func (n Name) IsKnown() bool { return slices.Contains(All(), n) }

// Default is the switch of a feature that nobody has changed: on, except for AI grading.
func Default(name Name) Flag {
	return Flag{Name: name, Enabled: name != AIGrading, Exceptions: map[uuid.UUID]bool{}, UpdatedAt: nil}
}

// Complete lists every feature in order, taking the default for one that is not among the stored flags.
func Complete(stored []Flag) []Flag {
	names := All()
	flags := make([]Flag, 0, len(names))

	for _, name := range names {
		found := slices.IndexFunc(stored, func(flag Flag) bool { return flag.Name == name })
		if found < 0 {
			flags = append(flags, Default(name))

			continue
		}

		flags = append(flags, stored[found])
	}

	return flags
}
