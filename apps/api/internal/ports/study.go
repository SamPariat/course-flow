package ports

import (
	"context"
	"time"
	"uuid"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/study"
)

// StudyStore keeps what a person has for themselves. Everything in it is about the person asking, and row level security
// answers nobody else, an owner included. What hangs on a subject that is not theirs at the moment is kept and left out.
type StudyStore interface {
	// HoldStudy lets one transaction at a time change the person's own things. It comes where people are taken in the
	// order of locks. Every change of this store and of ResourceStore calls it first.
	HoldStudy(ctx context.Context) error

	// ListMySubjects returns the shared ones that a course of theirs belongs to and their own, in their order, hidden
	// ones too. Those they never moved come last, shared ones before their own.
	ListMySubjects(ctx context.Context) ([]study.Subject, error)
	// AddOwnSubject puts it at the end of their list. The id is random: it says nothing about other people's.
	AddOwnSubject(ctx context.Context, subject *study.Subject) error
	// SaveMySubject keeps the name, short code and whether it is hidden. For a shared one that is theirs alone, and an
	// empty name or short code means none of their own: ListMySubjects then gives the shared one.
	SaveMySubject(ctx context.Context, subject *study.Subject) error
	OrderMySubjects(ctx context.Context, ids []string) error
	// ForgetSubject deletes for good everything the person recorded, wrote and added in the subject, and one of their
	// own as a whole.
	ForgetSubject(ctx context.Context, subjectID string) error

	// ListTopicStates returns what they recorded, by topic id, with that of topics which were merged or removed. The
	// text of notes and study material is left out: HasNote and HasMaterial say that there is some. A topic with only
	// an emptied note or material is there too, for its version.
	ListTopicStates(ctx context.Context, subjectIDs []string) (map[string]TopicRecord, error)
	// ListMerged returns every topic of the subjects that was merged into another. Those that one change merged come in
	// the order in which they stood in the syllabus.
	ListMerged(ctx context.Context, subjectIDs []string) ([]study.Became, error)
	// FindWritten returns everything under these topic ids. One with nothing is not in the answer.
	FindWritten(ctx context.Context, subjectID string, topicIDs []string) (map[string]study.Written, error)
	// ListNotes returns every note that is not empty, by topic id.
	ListNotes(ctx context.Context, subjectIDs []string) (map[string]study.Note, error)
	// FindTopicSubject says which subject of theirs the topic is or was in, or answers ErrNotFound.
	FindTopicSubject(ctx context.Context, topicID string) (string, error)
	// FindTopicSource returns the words the topic was read from, empty when there are none.
	FindTopicSource(ctx context.Context, subjectID, topicID string) (string, error)

	SaveTopicState(ctx context.Context, subjectID, topicID string, state *study.TopicState) error
	SaveNote(ctx context.Context, subjectID, topicID string, note *study.Note) error
	SaveStudyMaterial(ctx context.Context, subjectID, topicID string, material *study.Material) error

	ListWork(ctx context.Context, subjectIDs []string) ([]study.Work, error)
	FindWork(ctx context.Context, id uuid.UUID) (study.Work, error)
	// SaveWork adds it or replaces it.
	SaveWork(ctx context.Context, work *study.Work) error
	DeleteWork(ctx context.Context, id uuid.UUID) error
}

// TopicRecord is what a list says about one topic.
type TopicRecord struct {
	// SubjectID is the subject the topic is or was in: a removed one is in no syllabus that could say it.
	SubjectID string
	State     study.TopicState
	// The versions and times are those of the note and the material; the texts are empty.
	Note        study.Note
	Material    study.Material
	HasNote     bool
	HasMaterial bool
}

// ResourceStore keeps a person's own library, and what they bookmarked in the shared one.
type ResourceStore interface {
	// ListResources has the videos too, in the order they were added.
	ListResources(ctx context.Context, subjectIDs []string) ([]study.Resource, error)
	FindResource(ctx context.Context, id uuid.UUID) (study.Resource, error)
	// FindVideoResource finds the playlist that has the video.
	FindVideoResource(ctx context.Context, videoID uuid.UUID) (study.Resource, error)
	CountResources(ctx context.Context) (int, error)
	// SaveResource adds it or replaces it, with its videos and their order.
	SaveResource(ctx context.Context, resource *study.Resource) error
	DeleteResource(ctx context.Context, id uuid.UUID) error
	// ListMaterialBookmarks returns when each was bookmarked, only of material the person can still see.
	ListMaterialBookmarks(ctx context.Context) (map[uuid.UUID]time.Time, error)
	// SetMaterialBookmark takes a zero time to remove it. ErrNotFound for material the person cannot see.
	SetMaterialBookmark(ctx context.Context, id uuid.UUID, at time.Time) error
}
