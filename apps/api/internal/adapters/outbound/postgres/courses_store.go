// cspell:words nonamedreturns

package postgres

import (
	"context"
	"encoding/json"
	"fmt"
	"math"

	"github.com/SamPariat/course-flow/apps/api/internal/adapters/outbound/postgres/queries"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// courseRecord is a course as PostgreSQL writes a row of the catalogue in JSON.
//
//nolint:tagliatelle // These are the columns of the table.
type courseRecord struct {
	ID         string `json:"id"`
	Name       string `json:"name"`
	Colour     string `json:"colour"`
	Visibility string `json:"visibility"`
	SubjectID  string `json:"subject_id"`
}

func toCourse(row *courseRecord) access.Course {
	return access.Course{
		ID:         row.ID,
		Name:       row.Name,
		Colour:     row.Colour,
		Visibility: access.Visibility(row.Visibility),
		SubjectID:  row.SubjectID,
	}
}

func (s *appStore) ListCourses(ctx context.Context) ([]access.Course, error) {
	rows, err := s.q.ListCourses(ctx)
	if err != nil {
		return nil, storeError("list courses", err)
	}

	courses := make([]access.Course, 0, len(rows))

	for _, row := range rows {
		record := courseRecord(row)
		courses = append(courses, toCourse(&record))
	}

	return courses, nil
}

func (s *appStore) FindCourse(ctx context.Context, id string) (access.Course, error) {
	row, err := s.q.FindCourse(ctx, id)
	if err != nil {
		return access.Course{}, storeError("find course", err)
	}

	record := courseRecord(row)

	return toCourse(&record), nil
}

func (s *appStore) ListSubjects(ctx context.Context) ([]access.Subject, error) {
	return s.subjects(ctx, "")
}

func (s *appStore) FindSubject(ctx context.Context, id string) (access.Subject, error) {
	// The query takes "" for all of them.
	if id != "" {
		found, err := s.subjects(ctx, id)
		if err != nil {
			return access.Subject{}, err
		}

		if len(found) == 1 {
			return found[0], nil
		}
	}

	return access.Subject{}, fmt.Errorf("find subject: %w", ports.ErrNotFound)
}

func (s *appStore) subjects(ctx context.Context, id string) ([]access.Subject, error) {
	rows, err := s.q.ListSubjects(ctx, id)
	if err != nil {
		return nil, storeError("list subjects", err)
	}

	subjects := make([]access.Subject, 0, len(rows))

	for _, row := range rows {
		var records []courseRecord
		if err := json.Unmarshal(row.Courses, &records); err != nil {
			return nil, fmt.Errorf("read a subject's courses: %w", err)
		}

		courses := make([]access.Course, 0, len(records))
		for index := range records {
			courses = append(courses, toCourse(&records[index]))
		}

		subjects = append(subjects, access.Subject{
			ID: row.ID, Name: row.Name, Short: row.Short, Slot: int(row.Slot), Courses: courses,
		})
	}

	return subjects, nil
}

// HoldCatalogue implements ports.CourseStore.
//
//nolint:revive // The port names the two results, and nonamedreturns forbids it here.
func (s *appStore) HoldCatalogue(ctx context.Context) ([]string, []string, error) {
	if err := s.q.HoldCatalogue(ctx); err != nil {
		return nil, nil, storeError("take the catalogue", err)
	}

	courses, err := s.q.ListCourseIDs(ctx)
	if err != nil {
		return nil, nil, storeError("list course ids", err)
	}

	subjects, err := s.q.ListSubjectIDs(ctx)
	if err != nil {
		return nil, nil, storeError("list subject ids", err)
	}

	return courses, subjects, nil
}

func (s *appStore) AddSubject(ctx context.Context, subject *access.Subject) error {
	return done("add subject", s.q.AddSubject(ctx, queries.AddSubjectParams{
		ID: subject.ID, Name: subject.Name, Short: subject.Short, Slot: smallint(subject.Slot),
	}))
}

func (s *appStore) SaveSubject(ctx context.Context, subject *access.Subject) error {
	rows, err := s.q.SaveSubject(ctx, queries.SaveSubjectParams{
		Name: subject.Name, Short: subject.Short, Slot: smallint(subject.Slot), ID: subject.ID,
	})

	return changedOne("save subject", rows, err)
}

func (s *appStore) AddCourse(ctx context.Context, course *access.Course) error {
	return done("add course", s.q.AddCourse(ctx, queries.AddCourseParams{
		ID:         course.ID,
		Name:       course.Name,
		Colour:     course.Colour,
		Visibility: string(course.Visibility),
		SubjectID:  course.SubjectID,
	}))
}

func (s *appStore) SaveCourse(ctx context.Context, course *access.Course) error {
	rows, err := s.q.SaveCourse(ctx, queries.SaveCourseParams{
		Name:       course.Name,
		Colour:     course.Colour,
		Visibility: string(course.Visibility),
		SubjectID:  course.SubjectID,
		ID:         course.ID,
	})

	return changedOne("save course", rows, err)
}

// smallint keeps a number inside what a smallint column holds. The columns' own checks are far stricter.
func smallint(value int) int16 {
	return int16(min(max(value, -1), math.MaxInt16))
}
