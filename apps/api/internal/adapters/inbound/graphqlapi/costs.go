// cspell:words gqlgen

package graphqlapi

import (
	"github.com/SamPariat/course-flow/apps/api/internal/adapters/inbound/graphqlapi/generated"
	"github.com/SamPariat/course-flow/apps/api/internal/adapters/inbound/graphqlapi/model"
)

// A field costs one and what is selected inside it, which says nothing about how often the inside is answered. These
// few fields say more.
const (
	// coursesPerSubject is about as many as a subject has. A course names its subject and a subject its courses, so
	// without it an operation could walk round and round for little.
	coursesPerSubject = 10
	// readingCost is for the fields that read a whole syllabus text: one request holds one of them, not two.
	readingCost = 150
)

func costs() generated.ComplexityRoot {
	var root generated.ComplexityRoot

	root.Subject.Courses = func(inside int) int { return 1 + coursesPerSubject*inside }
	root.Query.PreviewSyllabus = func(inside int, _, _ string, _ model.SyllabusMode) int { return readingCost + inside }
	root.Mutation.ImportSyllabus = func(inside int, _ model.ImportSyllabusInput) int { return readingCost + inside }

	return root
}
