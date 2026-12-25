package study

import (
	"context"
	"errors"

	"github.com/SamPariat/course-flow/apps/api/internal/app/view"
)

var errNotBuilt = errors.New("not built yet")

// Execute is not built yet.
func (u *ListMySubjects) Execute(_ context.Context, _ ListMySubjectsInput) ([]*view.MySubject, error) {
	return nil, errNotBuilt
}

// Execute is not built yet.
func (u *ReadMySubject) Execute(_ context.Context, _ ReadMySubjectInput) (*view.MySubject, error) {
	return nil, errNotBuilt
}

// Execute is not built yet.
func (u *ReadSubject) Execute(_ context.Context, _ ReadSubjectInput) (view.Subject, error) {
	return view.Subject{}, errNotBuilt
}

// Execute is not built yet.
func (u *ReadStudyTopic) Execute(_ context.Context, _ ReadStudyTopicInput) (*view.StudyTopic, error) {
	return nil, errNotBuilt
}

// Execute is not built yet.
func (u *ListNotedTopics) Execute(_ context.Context, _ ListNotedTopicsInput) ([]*view.StudyTopic, error) {
	return nil, errNotBuilt
}

// Execute is not built yet.
func (u *ReadTopicStates) Execute(_ context.Context, _ ReadTopicStatesInput) (map[string]view.TopicState, error) {
	return nil, errNotBuilt
}

// Execute is not built yet.
func (u *AddSubject) Execute(_ context.Context, _ AddSubjectInput) (*view.MySubject, error) {
	return nil, errNotBuilt
}

// Execute is not built yet.
func (u *RenameSubject) Execute(_ context.Context, _ RenameSubjectInput) (*view.MySubject, error) {
	return nil, errNotBuilt
}

// Execute is not built yet.
func (u *MoveSubject) Execute(_ context.Context, _ MoveSubjectInput) ([]*view.MySubject, error) {
	return nil, errNotBuilt
}

// Execute is not built yet.
func (u *DeleteSubject) Execute(_ context.Context, _ DeleteSubjectInput) ([]*view.MySubject, error) {
	return nil, errNotBuilt
}

// Execute is not built yet.
func (u *SetTopicStatus) Execute(_ context.Context, _ SetTopicStatusInput) (*view.StudyTopic, error) {
	return nil, errNotBuilt
}

// Execute is not built yet.
func (u *SetTopicPriority) Execute(_ context.Context, _ SetTopicPriorityInput) (*view.StudyTopic, error) {
	return nil, errNotBuilt
}

// Execute is not built yet.
func (u *SetTopicEstimate) Execute(_ context.Context, _ SetTopicEstimateInput) (*view.StudyTopic, error) {
	return nil, errNotBuilt
}

// Execute is not built yet.
func (u *SetTopicInReview) Execute(_ context.Context, _ SetTopicInReviewInput) (*view.StudyTopic, error) {
	return nil, errNotBuilt
}

// Execute is not built yet.
func (u *ReviewTopic) Execute(_ context.Context, _ ReviewTopicInput) (*view.StudyTopic, error) {
	return nil, errNotBuilt
}

// Execute is not built yet.
func (u *SetTopicBookmark) Execute(_ context.Context, _ SetTopicBookmarkInput) (*view.StudyTopic, error) {
	return nil, errNotBuilt
}

// Execute is not built yet.
func (u *SaveNote) Execute(_ context.Context, _ SaveNoteInput) (*view.StudyTopic, error) {
	return nil, errNotBuilt
}

// Execute is not built yet.
func (u *SaveStudyMaterial) Execute(_ context.Context, _ *SaveStudyMaterialInput) (*view.StudyTopic, error) {
	return nil, errNotBuilt
}

// Execute is not built yet.
func (u *AddWork) Execute(_ context.Context, _ *AddWorkInput) (*view.MySubject, error) {
	return nil, errNotBuilt
}

// Execute is not built yet.
func (u *UpdateWork) Execute(_ context.Context, _ *UpdateWorkInput) (*view.MySubject, error) {
	return nil, errNotBuilt
}

// Execute is not built yet.
func (u *DeleteWork) Execute(_ context.Context, _ DeleteWorkInput) (*view.MySubject, error) {
	return nil, errNotBuilt
}
