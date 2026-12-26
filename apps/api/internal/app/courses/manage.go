package courses

import (
	"uuid"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// ListManagedCoursesInput is what ListManagedCourses needs.
type ListManagedCoursesInput struct {
	Viewer access.Viewer
}

// ListManagedCourses lists the courses that Admin shows.
type ListManagedCourses struct {
	app        ports.AppDatabase
	authorizer ports.Authorizer
}

// NewListManagedCourses returns the use case.
func NewListManagedCourses(app ports.AppDatabase, authorizer ports.Authorizer) *ListManagedCourses {
	return &ListManagedCourses{app: app, authorizer: authorizer}
}

// ReadCourseInput is what ReadCourse needs.
type ReadCourseInput struct {
	Viewer access.Viewer
	ID     string
}

// ReadCourse reads one course.
type ReadCourse struct {
	app        ports.AppDatabase
	authorizer ports.Authorizer
}

// NewReadCourse returns the use case.
func NewReadCourse(app ports.AppDatabase, authorizer ports.Authorizer) *ReadCourse {
	return &ReadCourse{app: app, authorizer: authorizer}
}

// ListSubjectsInput is what ListSubjects needs.
type ListSubjectsInput struct {
	Viewer access.Viewer
}

// ListSubjects lists the subjects for the owner.
type ListSubjects struct {
	app        ports.AppDatabase
	authorizer ports.Authorizer
}

// NewListSubjects returns the use case.
func NewListSubjects(app ports.AppDatabase, authorizer ports.Authorizer) *ListSubjects {
	return &ListSubjects{app: app, authorizer: authorizer}
}

// ListCourseStudentsInput is what ListCourseStudents needs.
type ListCourseStudentsInput struct {
	Viewer   access.Viewer
	CourseID string
	Search   string
	First    int
	// After is the EndCursor of the page before, or empty.
	After string
}

// ListCourseStudents lists the people a course was given to.
type ListCourseStudents struct {
	app        ports.AppDatabase
	authorizer ports.Authorizer
}

// NewListCourseStudents returns the use case.
func NewListCourseStudents(app ports.AppDatabase, authorizer ports.Authorizer) *ListCourseStudents {
	return &ListCourseStudents{app: app, authorizer: authorizer}
}

// ListCourseEditorsInput is what ListCourseEditors needs.
type ListCourseEditorsInput struct {
	Viewer   access.Viewer
	CourseID string
}

// ListCourseEditors lists who helps with a course.
type ListCourseEditors struct {
	app        ports.AppDatabase
	authorizer ports.Authorizer
}

// NewListCourseEditors returns the use case.
func NewListCourseEditors(app ports.AppDatabase, authorizer ports.Authorizer) *ListCourseEditors {
	return &ListCourseEditors{app: app, authorizer: authorizer}
}

// NewSubject is what a subject is called.
type NewSubject struct {
	Name  string
	Short string
}

// CreateCourseInput is what CreateCourse needs.
type CreateCourseInput struct {
	Viewer access.Viewer
	Name   string
	Colour string
	// Visibility is assigned when it is empty.
	Visibility access.Visibility
	// Exactly one of SubjectID and NewSubject.
	SubjectID  *string
	NewSubject *NewSubject
}

// CreateCourse makes a course, and its subject when that is new too.
type CreateCourse struct {
	app        ports.AppDatabase
	authorizer ports.Authorizer
}

// NewCreateCourse returns the use case.
func NewCreateCourse(app ports.AppDatabase, authorizer ports.Authorizer) *CreateCourse {
	return &CreateCourse{app: app, authorizer: authorizer}
}

// UpdateCourseInput is what UpdateCourse needs.
type UpdateCourseInput struct {
	Viewer access.Viewer
	ID     string
	// What is nil stays as it is.
	Name       *string
	Colour     *string
	Visibility *access.Visibility
	SubjectID  *string
}

// UpdateCourse changes a course's details.
type UpdateCourse struct {
	app        ports.AppDatabase
	authorizer ports.Authorizer
}

// NewUpdateCourse returns the use case.
func NewUpdateCourse(app ports.AppDatabase, authorizer ports.Authorizer) *UpdateCourse {
	return &UpdateCourse{app: app, authorizer: authorizer}
}

// UpdateSubjectInput is what UpdateSubject needs.
type UpdateSubjectInput struct {
	Viewer access.Viewer
	ID     string
	Name   string
	Short  string
}

// UpdateSubject puts a subject's name right.
type UpdateSubject struct {
	app        ports.AppDatabase
	authorizer ports.Authorizer
}

// NewUpdateSubject returns the use case.
func NewUpdateSubject(app ports.AppDatabase, authorizer ports.Authorizer) *UpdateSubject {
	return &UpdateSubject{app: app, authorizer: authorizer}
}

// GiveCourseInput is what GiveCourse needs.
type GiveCourseInput struct {
	Viewer    access.Viewer
	CourseID  string
	PersonIDs []uuid.UUID
}

// GiveCourse gives a course to people.
type GiveCourse struct {
	app        ports.AppDatabase
	authorizer ports.Authorizer
}

// NewGiveCourse returns the use case.
func NewGiveCourse(app ports.AppDatabase, authorizer ports.Authorizer) *GiveCourse {
	return &GiveCourse{app: app, authorizer: authorizer}
}

// TakeCourseInput is what TakeCourse needs.
type TakeCourseInput struct {
	Viewer   access.Viewer
	CourseID string
	PersonID uuid.UUID
}

// TakeCourse takes a course from somebody.
type TakeCourse struct {
	app        ports.AppDatabase
	authorizer ports.Authorizer
}

// NewTakeCourse returns the use case.
func NewTakeCourse(app ports.AppDatabase, authorizer ports.Authorizer) *TakeCourse {
	return &TakeCourse{app: app, authorizer: authorizer}
}

// SetCourseEditorInput is what SetCourseEditor needs.
type SetCourseEditorInput struct {
	Viewer   access.Viewer
	CourseID string
	PersonID uuid.UUID
	Material bool
	Tests    bool
	Grades   bool
}

// SetCourseEditor sets what somebody may do in a course.
type SetCourseEditor struct {
	app        ports.AppDatabase
	authorizer ports.Authorizer
}

// NewSetCourseEditor returns the use case.
func NewSetCourseEditor(app ports.AppDatabase, authorizer ports.Authorizer) *SetCourseEditor {
	return &SetCourseEditor{app: app, authorizer: authorizer}
}
