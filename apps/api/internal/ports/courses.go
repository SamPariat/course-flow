package ports

import (
	"context"
	"time"
	"uuid"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/material"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/syllabus"
)

// CourseStore keeps the shared courses and their subjects.
type CourseStore interface {
	// ListCourses returns those the person may see, in the catalogue's order.
	ListCourses(ctx context.Context) ([]access.Course, error)
	// FindCourse answers ErrNotFound for one that the person may not see.
	FindCourse(ctx context.Context, id string) (access.Course, error)
	// ListSubjects returns the shared ones of which the person may see a course, and all of them to an owner. Each has all its
	// courses, also those the person may not see.
	ListSubjects(ctx context.Context) ([]access.Subject, error)
	// FindSubject also finds one that the person added themselves. It answers ErrNotFound for every other one that
	// ListSubjects leaves out.
	FindSubject(ctx context.Context, id string) (access.Subject, error)
	// HoldCatalogue lets one transaction at a time change the catalogue: ids, short codes and places in the order are
	// chosen by looking at those there are. It returns every id of a course and of a subject that is taken.
	HoldCatalogue(ctx context.Context) (courses, subjects []string, err error)
	// AddSubject and SaveSubject answer ErrConflict when another subject has the short code, whatever its case. They
	// ignore Courses.
	AddSubject(ctx context.Context, subject *access.Subject) error
	SaveSubject(ctx context.Context, subject *access.Subject) error
	// AddCourse puts it at the end of the catalogue. AddCourse and SaveCourse answer ErrNotFound for an unknown
	// subject.
	AddCourse(ctx context.Context, course *access.Course) error
	SaveCourse(ctx context.Context, course *access.Course) error
}

// CourseEditor is somebody who helps with a course.
type CourseEditor struct {
	Person identity.Person
	Grant  access.CourseGrant
}

// EnrolmentStore keeps who a course was given to, and who helps with it.
type EnrolmentStore interface {
	ListCourseStudents(
		ctx context.Context, courseID string, query PeopleQuery,
	) (people []identity.Person, total int, err error)
	// ListCourseEditors returns them by name.
	ListCourseEditors(ctx context.Context, courseID string) ([]CourseEditor, error)
	// GiveCourse answers ErrNotFound, and gives it to nobody, when one of the people does not exist. It takes them in
	// the order of their ids, as everything that takes several people does. It returns those who did not have it, so
	// that of two calls at once only one writes it down.
	GiveCourse(ctx context.Context, courseID string, people []uuid.UUID) (given []uuid.UUID, err error)
	// TakeCourse says whether the person had it. It does nothing to somebody who was not given the course.
	TakeCourse(ctx context.Context, courseID string, person uuid.UUID) (taken bool, err error)
	// SetCourseEditor replaces the person's switches. With none on it removes them. ErrNotFound for an unknown person.
	SetCourseEditor(ctx context.Context, courseID string, person uuid.UUID, grant access.CourseGrant) error
}

// SyllabusState is everything that a change to a syllabus looks at.
type SyllabusState struct {
	// Current is nil when the subject has no syllabus.
	Current *syllabus.Syllabus
	// LastVersion is the highest there ever was, 0 for a subject that never had a syllabus. It outlives the syllabus.
	LastVersion int
	// LastMerge is nil when there was none, or when it was undone.
	LastMerge *syllabus.Merge
}

// SyllabusStore keeps the one syllabus of each subject.
type SyllabusStore interface {
	// FindSyllabus answers ErrNotFound when the subject has none, or when it is not the person's to see.
	FindSyllabus(ctx context.Context, subjectID string) (syllabus.Syllabus, error)
	// ListSyllabi returns those of the subjects that have one and are the person's to see, in one go: the pages of a
	// student load all of theirs. Like FindSyllabus it leaves out the Source of topics.
	ListSyllabi(ctx context.Context, subjectIDs []string) ([]syllabus.Syllabus, error)
	// HoldSyllabus lets one transaction at a time change the subject's syllabus, also when there is none yet.
	HoldSyllabus(ctx context.Context, subjectID string) (SyllabusState, error)
	// RemovedTopics returns the topics that are not in the syllabus any more, the one removed last first, and no more
	// than limit. Topics that were merged into another are not among them. Only an import and a new topic need it: the
	// list grows for ever.
	RemovedTopics(ctx context.Context, subjectID string, limit int) ([]syllabus.Topic, error)
	// TakenTopics returns those of the ids that a topic of any subject has or once had, merged ones too. Such an id
	// never goes to another topic: what students wrote hangs on it.
	TakenTopics(ctx context.Context, ids []string) ([]string, error)
	// SaveSyllabus stores it as it is given. A topic it does not have any more is marked as removed and never deleted:
	// what students wrote hangs on it. One that is back loses the mark, and what it was merged into. A topic with an
	// empty Source keeps the one it has: a syllabus is read without them, and saved again after a change by hand.
	SaveSyllabus(ctx context.Context, next *syllabus.Syllabus) error
	// RemoveSyllabus marks all its topics as removed, and keeps the version.
	RemoveSyllabus(ctx context.Context, subjectID string, now time.Time) error
	// SaveMerge is called after SaveSyllabus. It marks the copies as merged and keeps the merge in the place of the
	// last one.
	SaveMerge(ctx context.Context, subjectID string, merge *syllabus.Merge) error
	// ForgetMerge is called when one was undone.
	ForgetMerge(ctx context.Context, subjectID string) error
}

// ReceivedSyllabi holds the documents that came with CourseFlow. They never change while the API runs.
type ReceivedSyllabi interface {
	// OfSubject returns none for a subject that has none.
	OfSubject(subjectID string) []syllabus.Received
}

// MaterialStore keeps what owners and editors add to a course.
type MaterialStore interface {
	// ListMaterial returns the course's, in their order and without the texts of notes. With deletedAfter it returns
	// those deleted since then instead, newest first.
	ListMaterial(ctx context.Context, courseID string, deletedAfter *time.Time) ([]material.Material, error)
	// FindMaterial also finds what was deleted.
	FindMaterial(ctx context.Context, id uuid.UUID) (material.Material, error)
	// HoldMaterial lets one transaction at a time change a course's material. It returns the ids of what is not
	// deleted, in order. Read a material again after this.
	HoldMaterial(ctx context.Context, courseID string) ([]uuid.UUID, error)
	// AddMaterial and SaveMaterial put it at the end when it has no place in the order.
	AddMaterial(ctx context.Context, added *material.Material) error
	SaveMaterial(ctx context.Context, changed *material.Material) error
	// OrderMaterial gives the course's material the order of the ids.
	OrderMaterial(ctx context.Context, courseID string, ids []uuid.UUID) error
	// PurgeMaterial deletes for good what was deleted before that time, in this course.
	PurgeMaterial(ctx context.Context, courseID string, deletedBefore time.Time) error
}

// LibraryStore reads published material as a student, and keeps their progress with it.
type LibraryStore interface {
	// ListLibrary leaves out the texts of notes. It returns only what is published, not deleted, and in a course that
	// the person may see: also for an owner or editor.
	ListLibrary(ctx context.Context) ([]material.InLibrary, error)
	// FindInLibrary answers ErrNotFound for what ListLibrary would leave out.
	FindInLibrary(ctx context.Context, id uuid.UUID) (material.InLibrary, error)
	SetMaterialStatus(ctx context.Context, id uuid.UUID, status material.Status, now time.Time) error
}
