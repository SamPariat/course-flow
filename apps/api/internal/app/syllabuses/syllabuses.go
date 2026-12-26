// Package syllabuses reads and changes the one syllabus of each subject.
package syllabuses

import (
	"time"

	"github.com/SamPariat/course-flow/apps/api/internal/app/view"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/syllabus"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// View is a syllabus as the person asking sees it.
type View struct {
	Syllabus syllabus.Syllabus
	Subject  view.Subject
	// Repeats are the topics that a unit lists more than once.
	Repeats []syllabus.Repeat
}

// ReadSyllabusInput is what ReadSyllabus needs.
type ReadSyllabusInput struct {
	Viewer    access.Viewer
	SubjectID string
}

// ReadSyllabus reads a subject's syllabus.
type ReadSyllabus struct {
	app        ports.AppDatabase
	authorizer ports.Authorizer
}

// NewReadSyllabus returns the use case.
func NewReadSyllabus(app ports.AppDatabase, authorizer ports.Authorizer) *ReadSyllabus {
	return &ReadSyllabus{app: app, authorizer: authorizer}
}

// ListReceivedSyllabiInput is what ListReceivedSyllabi needs.
type ListReceivedSyllabiInput struct {
	Viewer    access.Viewer
	SubjectID string
}

// ListReceivedSyllabi lists the documents that came with CourseFlow for a subject.
type ListReceivedSyllabi struct {
	app        ports.AppDatabase
	authorizer ports.Authorizer
	received   ports.ReceivedSyllabi
}

// NewListReceivedSyllabi returns the use case.
func NewListReceivedSyllabi(
	app ports.AppDatabase,
	authorizer ports.Authorizer,
	received ports.ReceivedSyllabi,
) *ListReceivedSyllabi {
	return &ListReceivedSyllabi{app: app, authorizer: authorizer, received: received}
}

// PreviewSyllabusInput is what PreviewSyllabus needs.
type PreviewSyllabusInput struct {
	Viewer    access.Viewer
	SubjectID string
	Text      string
	// Mode is auto when it is empty.
	Mode syllabus.Mode
}

// PreviewSyllabus shows how a text would be read.
type PreviewSyllabus struct {
	app        ports.AppDatabase
	authorizer ports.Authorizer
}

// NewPreviewSyllabus returns the use case.
func NewPreviewSyllabus(app ports.AppDatabase, authorizer ports.Authorizer) *PreviewSyllabus {
	return &PreviewSyllabus{app: app, authorizer: authorizer}
}

// ImportSyllabusInput is what ImportSyllabus needs.
type ImportSyllabusInput struct {
	Viewer    access.Viewer
	SubjectID string
	// BaseVersion is the version the change was made to, 0 when there is no syllabus.
	BaseVersion int
	// Either ReceivedID or Text.
	ReceivedID *string
	Text       *string
	Mode       syllabus.Mode
	Label      *string
	FileName   *string
}

// ImportSyllabus reads a text or a received document, and saves it.
type ImportSyllabus struct {
	app        ports.AppDatabase
	authorizer ports.Authorizer
	received   ports.ReceivedSyllabi
	ids        syllabus.NewID
	clock      func() time.Time
}

// NewImportSyllabus returns the use case.
func NewImportSyllabus(
	app ports.AppDatabase,
	authorizer ports.Authorizer,
	received ports.ReceivedSyllabi,
	ids syllabus.NewID,
	clock func() time.Time,
) *ImportSyllabus {
	return &ImportSyllabus{app: app, authorizer: authorizer, received: received, ids: ids, clock: clock}
}

// RemoveSyllabusInput is what RemoveSyllabus needs.
type RemoveSyllabusInput struct {
	Viewer    access.Viewer
	SubjectID string
	// BaseVersion is the version the change was made to, 0 when there is no syllabus.
	BaseVersion int
}

// RemoveSyllabus removes a subject's syllabus.
type RemoveSyllabus struct {
	app        ports.AppDatabase
	authorizer ports.Authorizer
	clock      func() time.Time
}

// NewRemoveSyllabus returns the use case.
func NewRemoveSyllabus(app ports.AppDatabase, authorizer ports.Authorizer, clock func() time.Time) *RemoveSyllabus {
	return &RemoveSyllabus{app: app, authorizer: authorizer, clock: clock}
}

// ChangeSyllabusInput is what ChangeSyllabus needs.
type ChangeSyllabusInput struct {
	Viewer    access.Viewer
	SubjectID string
	// BaseVersion is the version the change was made to, 0 when there is no syllabus.
	BaseVersion int
	Change      syllabus.Change
}

// ChangeSyllabus makes one change by hand.
type ChangeSyllabus struct {
	app        ports.AppDatabase
	authorizer ports.Authorizer
	ids        syllabus.NewID
	clock      func() time.Time
}

// NewChangeSyllabus returns the use case.
func NewChangeSyllabus(
	app ports.AppDatabase,
	authorizer ports.Authorizer,
	ids syllabus.NewID,
	clock func() time.Time,
) *ChangeSyllabus {
	return &ChangeSyllabus{app: app, authorizer: authorizer, ids: ids, clock: clock}
}

// MergeRepeatedTopicsInput is what MergeRepeatedTopics needs.
type MergeRepeatedTopicsInput struct {
	Viewer    access.Viewer
	SubjectID string
	// BaseVersion is the version the change was made to, 0 when there is no syllabus.
	BaseVersion int
}

// MergeRepeatedTopics makes the copies of each repeated topic into the first.
type MergeRepeatedTopics struct {
	app        ports.AppDatabase
	authorizer ports.Authorizer
	clock      func() time.Time
}

// NewMergeRepeatedTopics returns the use case.
func NewMergeRepeatedTopics(
	app ports.AppDatabase,
	authorizer ports.Authorizer,
	clock func() time.Time,
) *MergeRepeatedTopics {
	return &MergeRepeatedTopics{app: app, authorizer: authorizer, clock: clock}
}

// UndoMergeInput is what UndoMerge needs.
type UndoMergeInput struct {
	Viewer    access.Viewer
	SubjectID string
	// BaseVersion is the version the change was made to, 0 when there is no syllabus.
	BaseVersion int
}

// UndoMerge takes back the last merge.
type UndoMerge struct {
	app        ports.AppDatabase
	authorizer ports.Authorizer
	clock      func() time.Time
}

// NewUndoMerge returns the use case.
func NewUndoMerge(app ports.AppDatabase, authorizer ports.Authorizer, clock func() time.Time) *UndoMerge {
	return &UndoMerge{app: app, authorizer: authorizer, clock: clock}
}
