package fakes

// cspell:words prealloc

import (
	"context"
	"errors"
	"slices"
	"strings"
	"uuid"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

var errNotLocked = errors.New("fakes: a write without its lock")

// The locks a transaction can hold, besides people's rows.
const catalogueLock = "catalogue"

// wait lets somebody else commit while this transaction waits for a lock.
func (s *store) wait(method string) {
	other, found := s.database.Waiting[method]
	if !found {
		return
	}

	delete(s.database.Waiting, method)
	other(s.state())
	s.database.others = append(s.database.others, other)
}

func (s *store) locked(lock string) error {
	if !s.locks[lock] {
		return errNotLocked
	}

	return nil
}

func (s *store) isOwner() bool { return s.state().People[s.actor].Role == identity.RoleOwner }

// grant is what the person asking was given in a course.
func (s *store) grant(courseID string) access.CourseGrant {
	grant := s.state().Editors[courseID][s.actor]
	grant.Student = slices.Contains(s.state().People[s.actor].CourseIDs, courseID)

	return grant
}

func (s *store) sees(course *access.Course) bool {
	grant := s.grant(course.ID)

	return s.isOwner() || course.Visibility == access.VisibilityEveryone || grant.Student || grant.Material ||
		grant.Tests || grant.Grades
}

func (s *store) ListCourses(context.Context) ([]access.Course, error) {
	return slices.DeleteFunc(slices.Clone(s.state().Courses), func(c access.Course) bool { return !s.sees(&c) }), nil
}

func (s *store) courseAt(id string) int {
	return slices.IndexFunc(s.state().Courses, func(c access.Course) bool { return c.ID == id })
}

func (s *store) FindCourse(_ context.Context, id string) (access.Course, error) {
	at := s.courseAt(id)
	if at < 0 || !s.sees(&s.state().Courses[at]) {
		return access.Course{}, ports.ErrNotFound
	}

	return s.state().Courses[at], nil
}

func (s *store) ListSubjects(context.Context) ([]access.Subject, error) {
	var subjects []access.Subject

	for _, subject := range s.state().Subjects {
		subject.Courses = nil
		seen := s.isOwner()

		for _, course := range s.state().Courses {
			if course.SubjectID == subject.ID {
				subject.Courses = append(subject.Courses, course)
				seen = seen || s.sees(&course)
			}
		}

		if seen {
			subjects = append(subjects, subject)
		}
	}

	return subjects, nil
}

func (s *store) FindSubject(ctx context.Context, id string) (access.Subject, error) {
	subjects, err := s.ListSubjects(ctx)
	if err != nil {
		return access.Subject{}, err
	}

	for _, subject := range subjects {
		if subject.ID == id {
			return subject, nil
		}
	}

	return access.Subject{}, ports.ErrNotFound
}

// subjectIDs tells the two lists of HoldCatalogue apart.
type subjectIDs = []string

func (s *store) HoldCatalogue(context.Context) ([]string, subjectIDs, error) {
	if failed := s.fault("HoldCatalogue"); failed != nil {
		return nil, nil, failed
	}

	s.wait("HoldCatalogue")
	s.locks[catalogueLock] = true

	var courses, subjects []string

	for _, course := range s.state().Courses {
		courses = append(courses, course.ID)
	}

	for _, subject := range s.state().Subjects {
		subjects = append(subjects, subject.ID)
	}

	return courses, subjects, nil
}

func (s *store) shortTaken(subject *access.Subject) bool {
	return slices.ContainsFunc(s.state().Subjects, func(other access.Subject) bool {
		return other.ID != subject.ID && strings.EqualFold(other.Short, subject.Short)
	})
}

func (s *store) subjectAt(id string) int {
	return slices.IndexFunc(s.state().Subjects, func(subject access.Subject) bool { return subject.ID == id })
}

func (s *store) AddSubject(_ context.Context, subject *access.Subject) error {
	if err := s.locked(catalogueLock); err != nil {
		return err
	}

	if s.subjectAt(subject.ID) >= 0 || s.shortTaken(subject) {
		return ports.ErrConflict
	}

	stored := *subject
	stored.Courses = nil
	s.state().Subjects = append(s.state().Subjects, stored)

	return nil
}

func (s *store) SaveSubject(_ context.Context, subject *access.Subject) error {
	if err := s.locked(catalogueLock); err != nil {
		return err
	}

	at := s.subjectAt(subject.ID)

	switch {
	case at < 0:
		return ports.ErrNotFound
	case s.shortTaken(subject):
		return ports.ErrConflict
	default:
	}

	stored := *subject
	stored.Courses = nil
	s.state().Subjects[at] = stored

	return nil
}

func (s *store) AddCourse(_ context.Context, course *access.Course) error {
	if err := s.locked(catalogueLock); err != nil {
		return err
	}

	if s.subjectAt(course.SubjectID) < 0 {
		return ports.ErrNotFound
	}

	if s.courseAt(course.ID) >= 0 {
		return ports.ErrConflict
	}

	s.state().Courses = append(s.state().Courses, *course)

	return nil
}

func (s *store) SaveCourse(_ context.Context, course *access.Course) error {
	if err := s.locked(catalogueLock); err != nil {
		return err
	}

	at := s.courseAt(course.ID)
	if at < 0 || s.subjectAt(course.SubjectID) < 0 {
		return ports.ErrNotFound
	}

	s.state().Courses[at] = *course

	return nil
}

func (s *store) ListCourseStudents(
	_ context.Context, courseID string, query ports.PeopleQuery,
) ([]identity.Person, int, error) {
	people, total := s.page(query, func(person *identity.Person) bool {
		return slices.Contains(person.CourseIDs, courseID)
	})

	return people, total, nil
}

func (s *store) ListCourseEditors(_ context.Context, courseID string) ([]ports.CourseEditor, error) {
	var editors []ports.CourseEditor //nolint:prealloc // nil when there is none, as from PostgreSQL

	for id, grant := range s.state().Editors[courseID] {
		editors = append(editors, ports.CourseEditor{Person: s.state().People[id], Grant: grant})
	}

	slices.SortFunc(editors, func(a, b ports.CourseEditor) int {
		if order := strings.Compare(a.Person.DisplayName, b.Person.DisplayName); order != 0 {
			return order
		}

		return a.Person.ID.Compare(b.Person.ID)
	})

	return editors, nil
}

func (s *store) GiveCourse(ctx context.Context, courseID string, people []uuid.UUID) ([]uuid.UUID, error) {
	var given []uuid.UUID

	for _, id := range people {
		person, err := s.FindPerson(ctx, id)
		if err != nil {
			return nil, err
		}

		if !slices.Contains(person.CourseIDs, courseID) {
			given = append(given, id)
		}
	}

	for _, id := range given {
		if err := s.GiveCourses(ctx, id, []string{courseID}); err != nil {
			return nil, err
		}
	}

	return given, nil
}

func (s *store) TakeCourse(_ context.Context, courseID string, id uuid.UUID) (bool, error) {
	person, found := s.state().People[id]
	if !found || !slices.Contains(person.CourseIDs, courseID) {
		return false, nil
	}

	person.CourseIDs = slices.DeleteFunc(
		slices.Clone(person.CourseIDs), func(course string) bool { return course == courseID },
	)
	s.state().People[id] = person

	return true, nil
}

func (s *store) SetCourseEditor(
	ctx context.Context, courseID string, id uuid.UUID, grant access.CourseGrant,
) error {
	if _, err := s.FindPerson(ctx, id); err != nil {
		return err
	}

	grant.Student = false
	if !grant.Material && !grant.Tests && !grant.Grades {
		delete(s.state().Editors[courseID], id)

		return nil
	}

	if s.state().Editors[courseID] == nil {
		s.state().Editors[courseID] = map[uuid.UUID]access.CourseGrant{}
	}

	s.state().Editors[courseID][id] = grant

	return nil
}
