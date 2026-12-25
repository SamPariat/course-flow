// Package study handles what a student has for themselves: subjects, topics, notes, study material and marks.
package study

import (
	"time"
	"uuid"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	rules "github.com/SamPariat/course-flow/apps/api/internal/domain/study"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// ListMySubjectsInput is what ListMySubjects needs.
type ListMySubjectsInput struct {
	Viewer access.Viewer
}

// ListMySubjects lists the subjects that the person has, in their order.
type ListMySubjects struct {
	deps
}

// NewListMySubjects returns the use case.
func NewListMySubjects(
	app ports.AppDatabase, authorizer ports.Authorizer, received ports.ReceivedSyllabi, clock func() time.Time,
) *ListMySubjects {
	return &ListMySubjects{deps: newDeps(app, authorizer, received, clock)}
}

// ReadMySubjectInput is what ReadMySubject needs.
type ReadMySubjectInput struct {
	Viewer access.Viewer
	ID     string
}

// ReadMySubject reads one of them.
type ReadMySubject struct {
	deps
}

// NewReadMySubject returns the use case.
func NewReadMySubject(
	app ports.AppDatabase, authorizer ports.Authorizer, received ports.ReceivedSyllabi, clock func() time.Time,
) *ReadMySubject {
	return &ReadMySubject{deps: newDeps(app, authorizer, received, clock)}
}

// ReadSubjectInput is what ReadSubject needs.
type ReadSubjectInput struct {
	Viewer access.Viewer
	ID     string
}

// ReadSubject reads a subject under its shared name, also one of the person's own.
type ReadSubject struct {
	deps
}

// NewReadSubject returns the use case.
func NewReadSubject(
	app ports.AppDatabase, authorizer ports.Authorizer, received ports.ReceivedSyllabi, clock func() time.Time,
) *ReadSubject {
	return &ReadSubject{deps: newDeps(app, authorizer, received, clock)}
}

// ReadStudyTopicInput is what ReadStudyTopic needs.
type ReadStudyTopicInput struct {
	Viewer access.Viewer
	ID     string
}

// ReadStudyTopic reads one topic with everything the person wrote about it.
type ReadStudyTopic struct {
	deps
}

// NewReadStudyTopic returns the use case.
func NewReadStudyTopic(
	app ports.AppDatabase, authorizer ports.Authorizer, received ports.ReceivedSyllabi, clock func() time.Time,
) *ReadStudyTopic {
	return &ReadStudyTopic{deps: newDeps(app, authorizer, received, clock)}
}

// ListNotedTopicsInput is what ListNotedTopics needs.
type ListNotedTopicsInput struct {
	Viewer access.Viewer
}

// ListNotedTopics lists every topic with a note, by subject and in the order of the syllabus.
type ListNotedTopics struct {
	deps
}

// NewListNotedTopics returns the use case.
func NewListNotedTopics(
	app ports.AppDatabase, authorizer ports.Authorizer, received ports.ReceivedSyllabi, clock func() time.Time,
) *ListNotedTopics {
	return &ListNotedTopics{deps: newDeps(app, authorizer, received, clock)}
}

// ReadTopicStatesInput is what ReadTopicStates needs.
type ReadTopicStatesInput struct {
	Viewer     access.Viewer
	SubjectIDs []string
}

// ReadTopicStates reads what the person recorded about every topic of some subjects.
type ReadTopicStates struct {
	deps
}

// NewReadTopicStates returns the use case.
func NewReadTopicStates(
	app ports.AppDatabase, authorizer ports.Authorizer, received ports.ReceivedSyllabi, clock func() time.Time,
) *ReadTopicStates {
	return &ReadTopicStates{deps: newDeps(app, authorizer, received, clock)}
}

// AddSubjectInput is what AddSubject needs.
type AddSubjectInput struct {
	Viewer access.Viewer
	Name   string
	Short  string
}

// AddSubject adds a subject of the person's own, or brings a shared one back that they deleted.
type AddSubject struct {
	deps
}

// NewAddSubject returns the use case.
func NewAddSubject(
	app ports.AppDatabase, authorizer ports.Authorizer, received ports.ReceivedSyllabi, clock func() time.Time,
) *AddSubject {
	return &AddSubject{deps: newDeps(app, authorizer, received, clock)}
}

// RenameSubjectInput is what RenameSubject needs.
type RenameSubjectInput struct {
	Viewer access.Viewer
	ID     string
	Name   string
	Short  string
}

// RenameSubject renames a subject for the person alone.
type RenameSubject struct {
	deps
}

// NewRenameSubject returns the use case.
func NewRenameSubject(
	app ports.AppDatabase, authorizer ports.Authorizer, received ports.ReceivedSyllabi, clock func() time.Time,
) *RenameSubject {
	return &RenameSubject{deps: newDeps(app, authorizer, received, clock)}
}

// MoveSubjectInput is what MoveSubject needs.
type MoveSubjectInput struct {
	Viewer    access.Viewer
	ID        string
	Direction rules.Direction
}

// MoveSubject moves a subject one place in the person's list.
type MoveSubject struct {
	deps
}

// NewMoveSubject returns the use case.
func NewMoveSubject(
	app ports.AppDatabase, authorizer ports.Authorizer, received ports.ReceivedSyllabi, clock func() time.Time,
) *MoveSubject {
	return &MoveSubject{deps: newDeps(app, authorizer, received, clock)}
}

// DeleteSubjectInput is what DeleteSubject needs.
type DeleteSubjectInput struct {
	Viewer access.Viewer
	ID     string
}

// DeleteSubject deletes a subject for the person, with everything they have in it.
type DeleteSubject struct {
	deps
}

// NewDeleteSubject returns the use case.
func NewDeleteSubject(
	app ports.AppDatabase, authorizer ports.Authorizer, received ports.ReceivedSyllabi, clock func() time.Time,
) *DeleteSubject {
	return &DeleteSubject{deps: newDeps(app, authorizer, received, clock)}
}

// SetTopicStatusInput is what SetTopicStatus needs.
type SetTopicStatusInput struct {
	Viewer access.Viewer
	ID     string
	Status rules.Status
}

// SetTopicStatus says how far the person is with a topic.
type SetTopicStatus struct {
	deps
}

// NewSetTopicStatus returns the use case.
func NewSetTopicStatus(
	app ports.AppDatabase, authorizer ports.Authorizer, received ports.ReceivedSyllabi, clock func() time.Time,
) *SetTopicStatus {
	return &SetTopicStatus{deps: newDeps(app, authorizer, received, clock)}
}

// SetTopicPriorityInput is what SetTopicPriority needs.
type SetTopicPriorityInput struct {
	Viewer   access.Viewer
	ID       string
	Priority rules.Priority
}

// SetTopicPriority says how much a topic matters.
type SetTopicPriority struct {
	deps
}

// NewSetTopicPriority returns the use case.
func NewSetTopicPriority(
	app ports.AppDatabase, authorizer ports.Authorizer, received ports.ReceivedSyllabi, clock func() time.Time,
) *SetTopicPriority {
	return &SetTopicPriority{deps: newDeps(app, authorizer, received, clock)}
}

// SetTopicEstimateInput is what SetTopicEstimate needs.
type SetTopicEstimateInput struct {
	Viewer  access.Viewer
	ID      string
	Minutes int
}

// SetTopicEstimate says how long the person expects a topic to take.
type SetTopicEstimate struct {
	deps
}

// NewSetTopicEstimate returns the use case.
func NewSetTopicEstimate(
	app ports.AppDatabase, authorizer ports.Authorizer, received ports.ReceivedSyllabi, clock func() time.Time,
) *SetTopicEstimate {
	return &SetTopicEstimate{deps: newDeps(app, authorizer, received, clock)}
}

// SetTopicInReviewInput is what SetTopicInReview needs.
type SetTopicInReviewInput struct {
	Viewer   access.Viewer
	ID       string
	InReview bool
}

// SetTopicInReview puts a topic into dated review, or takes it out.
type SetTopicInReview struct {
	deps
}

// NewSetTopicInReview returns the use case.
func NewSetTopicInReview(
	app ports.AppDatabase, authorizer ports.Authorizer, received ports.ReceivedSyllabi, clock func() time.Time,
) *SetTopicInReview {
	return &SetTopicInReview{deps: newDeps(app, authorizer, received, clock)}
}

// ReviewTopicInput is what ReviewTopic needs.
type ReviewTopicInput struct {
	Viewer access.Viewer
	ID     string
}

// ReviewTopic counts one round of review, when it is due.
type ReviewTopic struct {
	deps
}

// NewReviewTopic returns the use case.
func NewReviewTopic(
	app ports.AppDatabase, authorizer ports.Authorizer, received ports.ReceivedSyllabi, clock func() time.Time,
) *ReviewTopic {
	return &ReviewTopic{deps: newDeps(app, authorizer, received, clock)}
}

// SetTopicBookmarkInput is what SetTopicBookmark needs.
type SetTopicBookmarkInput struct {
	Viewer     access.Viewer
	ID         string
	Bookmarked bool
}

// SetTopicBookmark bookmarks a topic, or takes the bookmark away.
type SetTopicBookmark struct {
	deps
}

// NewSetTopicBookmark returns the use case.
func NewSetTopicBookmark(
	app ports.AppDatabase, authorizer ports.Authorizer, received ports.ReceivedSyllabi, clock func() time.Time,
) *SetTopicBookmark {
	return &SetTopicBookmark{deps: newDeps(app, authorizer, received, clock)}
}

// SaveNoteInput is what SaveNote needs.
type SaveNoteInput struct {
	Viewer      access.Viewer
	TopicID     string
	BaseVersion int
	Text        string
}

// SaveNote saves the note of a topic.
type SaveNote struct {
	deps
}

// NewSaveNote returns the use case.
func NewSaveNote(
	app ports.AppDatabase, authorizer ports.Authorizer, received ports.ReceivedSyllabi, clock func() time.Time,
) *SaveNote {
	return &SaveNote{deps: newDeps(app, authorizer, received, clock)}
}

// SaveStudyMaterialInput is what SaveStudyMaterial needs.
type SaveStudyMaterialInput struct {
	Viewer      access.Viewer
	TopicID     string
	BaseVersion int
	// Material has the parts that were sent. Version and UpdatedAt are not looked at.
	Material rules.Material
}

// SaveStudyMaterial saves what the person wrote about a topic.
type SaveStudyMaterial struct {
	deps
}

// NewSaveStudyMaterial returns the use case.
func NewSaveStudyMaterial(
	app ports.AppDatabase, authorizer ports.Authorizer, received ports.ReceivedSyllabi, clock func() time.Time,
) *SaveStudyMaterial {
	return &SaveStudyMaterial{deps: newDeps(app, authorizer, received, clock)}
}

// AddWorkInput is what AddWork needs.
type AddWorkInput struct {
	Viewer access.Viewer
	Work   WorkFields
}

// AddWork adds an assignment or test.
type AddWork struct {
	deps
}

// NewAddWork returns the use case.
func NewAddWork(
	app ports.AppDatabase, authorizer ports.Authorizer, received ports.ReceivedSyllabi, clock func() time.Time,
) *AddWork {
	return &AddWork{deps: newDeps(app, authorizer, received, clock)}
}

// UpdateWorkInput is what UpdateWork needs.
type UpdateWorkInput struct {
	Viewer access.Viewer
	ID     uuid.UUID
	Work   WorkFields
}

// UpdateWork changes one.
type UpdateWork struct {
	deps
}

// NewUpdateWork returns the use case.
func NewUpdateWork(
	app ports.AppDatabase, authorizer ports.Authorizer, received ports.ReceivedSyllabi, clock func() time.Time,
) *UpdateWork {
	return &UpdateWork{deps: newDeps(app, authorizer, received, clock)}
}

// DeleteWorkInput is what DeleteWork needs.
type DeleteWorkInput struct {
	Viewer access.Viewer
	ID     uuid.UUID
}

// DeleteWork deletes one.
type DeleteWork struct {
	deps
}

// NewDeleteWork returns the use case.
func NewDeleteWork(
	app ports.AppDatabase, authorizer ports.Authorizer, received ports.ReceivedSyllabi, clock func() time.Time,
) *DeleteWork {
	return &DeleteWork{deps: newDeps(app, authorizer, received, clock)}
}

// deps is what every use case of this package is made of.
type deps struct {
	app        ports.AppDatabase
	authorizer ports.Authorizer
	received   ports.ReceivedSyllabi
	clock      func() time.Time
}

func newDeps(
	app ports.AppDatabase, authorizer ports.Authorizer, received ports.ReceivedSyllabi, clock func() time.Time,
) deps {
	return deps{app: app, authorizer: authorizer, received: received, clock: clock}
}

// WorkFields is an assignment or test as it was typed. What is nil is not set.
type WorkFields struct {
	SubjectID string
	Kind      rules.WorkKind
	Title     string
	Date      string
	Marks     *float64
	OutOf     *float64
	Done      bool
}
