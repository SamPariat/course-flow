package view

import (
	"context"
	"fmt"
	"slices"

	"github.com/SamPariat/course-flow/apps/api/internal/app/guard"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// Viewing shows courses and subjects to one person, inside one transaction. It reads the subjects once.
type Viewing struct {
	authorizer ports.Authorizer
	viewer     access.Viewer
	subjects   []access.Subject
}

// Read reads the subjects that the person may see, each with all its courses.
func Read(
	ctx context.Context, store ports.CourseStore, authorizer ports.Authorizer, viewer access.Viewer,
) (*Viewing, error) {
	subjects, err := store.ListSubjects(ctx)
	if err != nil {
		return nil, fmt.Errorf("list subjects: %w", err)
	}

	return &Viewing{authorizer: authorizer, viewer: viewer, subjects: subjects}, nil
}

// Subjects shows every subject that was read.
func (v *Viewing) Subjects(ctx context.Context) []Subject {
	shown := make([]Subject, 0, len(v.subjects))
	for index := range v.subjects {
		shown = append(shown, v.shownSubject(ctx, &v.subjects[index]))
	}

	return shown
}

// Subject shows one subject.
func (v *Viewing) Subject(ctx context.Context, id string) (Subject, error) {
	at := slices.IndexFunc(v.subjects, func(subject access.Subject) bool { return subject.ID == id })
	if at < 0 {
		return Subject{}, fmt.Errorf("find subject: %w", guard.Store(ports.ErrNotFound))
	}

	return v.shownSubject(ctx, &v.subjects[at]), nil
}

// Has is true when the subject was read. The courses come from another statement, so one that moved to a new subject in
// between has none here: a list leaves it out.
func (v *Viewing) Has(subjectID string) bool {
	return slices.ContainsFunc(v.subjects, func(subject access.Subject) bool { return subject.ID == subjectID })
}

// Course shows a course that the person may see, with its subject.
func (v *Viewing) Course(ctx context.Context, course *access.Course) (Course, error) {
	subject, err := v.Subject(ctx, course.SubjectID)
	if err != nil {
		return Course{}, err
	}

	return Course{Course: *course, Can: v.permissions(ctx, course), Subject: subject}, nil
}

func (v *Viewing) may(ctx context.Context, action access.Action, on access.Resource) bool {
	return guard.Require(ctx, v.authorizer, v.viewer, action, on) == nil
}

func (v *Viewing) permissions(ctx context.Context, course *access.Course) CoursePermissions {
	return CoursePermissions{
		Manage:       v.may(ctx, access.ActionAssignCourse, *course),
		EditMaterial: v.may(ctx, access.ActionEditCourseMaterial, *course),
	}
}

// shownSubject leaves out the courses that the person may not see. Whether they may edit the syllabus depends on all of
// them.
func (v *Viewing) shownSubject(ctx context.Context, subject *access.Subject) Subject {
	shown := Subject{
		ID: subject.ID, Name: subject.Name, Short: subject.Short, Slot: subject.Slot,
		Courses:         []SubjectCourse{},
		CanEditSyllabus: v.may(ctx, access.ActionEditSyllabus, *subject),
	}

	for index := range subject.Courses {
		course := &subject.Courses[index]
		if v.may(ctx, access.ActionReadCourse, *course) {
			shown.Courses = append(shown.Courses, SubjectCourse{Course: *course, Can: v.permissions(ctx, course)})
		}
	}

	return shown
}
