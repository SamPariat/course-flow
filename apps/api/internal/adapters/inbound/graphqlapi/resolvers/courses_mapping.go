package resolvers

import (
	"slices"

	"github.com/SamPariat/course-flow/apps/api/internal/adapters/inbound/graphqlapi/model"
	"github.com/SamPariat/course-flow/apps/api/internal/app/view"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
)

// A course names its subject and a subject its courses, so the two are built together and point at each other. Only
// what an operation selects is ever followed.

func courseOfSubject(course *access.Course, can view.CoursePermissions, subject *model.Subject) *model.Course {
	return &model.Course{
		ID:         course.ID,
		Name:       course.Name,
		Colour:     course.Colour,
		Visibility: upper[model.CourseVisibility](course.Visibility),
		Subject:    subject,
		Can:        &model.CoursePermissions{Manage: can.Manage, EditMaterial: can.EditMaterial},
	}
}

func toSubject(subject *view.Subject) *model.Subject {
	made := &model.Subject{
		ID:      subject.ID,
		Name:    subject.Name,
		Short:   subject.Short,
		Slot:    subject.Slot,
		Courses: make([]*model.Course, 0, len(subject.Courses)),
		Can:     &model.SubjectPermissions{EditSyllabus: subject.CanEditSyllabus},
	}
	for _, one := range subject.Courses {
		made.Courses = append(made.Courses, courseOfSubject(&one.Course, one.Can, made))
	}

	return made
}

func toSubjects(all []view.Subject) []*model.Subject {
	found := make([]*model.Subject, 0, len(all))
	for index := range all {
		found = append(found, toSubject(&all[index]))
	}

	return found
}

func toCourse(course *view.Course) *model.Course {
	return courseOfSubject(&course.Course, course.Can, toSubject(&course.Subject))
}

func toCourses(all []view.Course) []*model.Course {
	found := make([]*model.Course, 0, len(all))
	for index := range all {
		found = append(found, toCourse(&all[index]))
	}

	return found
}

// chosenCourses are those of the ids, in the catalogue's order.
func chosenCourses(all []view.Course, ids []string) []*model.Course {
	found := make([]*model.Course, 0, len(ids))

	for index := range all {
		if slices.Contains(ids, all[index].Course.ID) {
			found = append(found, toCourse(&all[index]))
		}
	}

	return found
}

func courseIDs(all []access.Course) []string {
	ids := make([]string, 0, len(all))
	for _, course := range all {
		ids = append(ids, course.ID)
	}

	return ids
}

// courseModels builds each course of a list of material once.
type courseModels map[string]*model.Course

func (m courseModels) of(course *view.Course) *model.Course {
	made, known := m[course.Course.ID]
	if !known {
		made = toCourse(course)
		m[course.Course.ID] = made
	}

	return made
}
