package syllabuses

import (
	"context"
	"errors"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/syllabus"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// ReadReceivedSyllabusInput is what ReadReceivedSyllabus needs.
type ReadReceivedSyllabusInput struct {
	Viewer    access.Viewer
	SubjectID string
	// ReceivedID is the Source.ReceivedID of the syllabus, empty for one that was not read from a document.
	ReceivedID string
}

// ReadReceivedSyllabus reads the document that a syllabus was read from, for whoever may read the syllabus.
type ReadReceivedSyllabus struct {
	app        ports.AppDatabase
	authorizer ports.Authorizer
	received   ports.ReceivedSyllabi
}

// NewReadReceivedSyllabus returns the use case.
func NewReadReceivedSyllabus(
	app ports.AppDatabase,
	authorizer ports.Authorizer,
	received ports.ReceivedSyllabi,
) *ReadReceivedSyllabus {
	return &ReadReceivedSyllabus{app: app, authorizer: authorizer, received: received}
}

// Execute returns nil when there is none.
func (u *ReadReceivedSyllabus) Execute(context.Context, ReadReceivedSyllabusInput) (*syllabus.Received, error) {
	return nil, errors.New("not built yet")
}
