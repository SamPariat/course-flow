package postgres

import (
	"context"
	"fmt"
	"slices"
	"uuid"

	"github.com/SamPariat/course-flow/apps/api/internal/adapters/outbound/postgres/queries"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

func (s *appStore) ListCourseStudents(
	ctx context.Context, courseID string, query ports.PeopleQuery,
) ([]identity.Person, int, error) {
	pattern := containing(query.Search)

	total, err := s.q.CountCourseStudents(ctx,
		queries.CountCourseStudentsParams{CourseID: courseID, Pattern: pattern})
	if err != nil {
		return nil, 0, storeError("count students", err)
	}

	params := queries.ListCourseStudentsParams{
		CourseID:    courseID,
		Pattern:     pattern,
		AfterJoined: nil,
		AfterID:     nil,
		PageSize:    count(query.Limit),
	}
	if query.After != nil {
		params.AfterJoined, params.AfterID = &query.After.JoinedAt, &query.After.ID
	}

	rows, err := s.q.ListCourseStudents(ctx, params)
	if err != nil {
		return nil, 0, storeError("list students", err)
	}

	people, err := toPeople(rows, func(row *queries.ListCourseStudentsRow) personRow { return personRow(*row) })

	return people, int(total), err
}

func (s *appStore) ListCourseEditors(ctx context.Context, courseID string) ([]ports.CourseEditor, error) {
	rows, err := s.q.ListCourseEditors(ctx, courseID)
	if err != nil {
		return nil, storeError("list editors", err)
	}

	editors := make([]ports.CourseEditor, 0, len(rows))

	for index := range rows {
		row := &rows[index]

		person, err := toPerson(&personRow{
			ID: row.ID, Email: row.Email, DisplayName: row.DisplayName, Role: row.Role, Status: row.Status,
			TimeZone: row.TimeZone, DayEndsHour: row.DayEndsHour, EmailConfirmed: row.EmailConfirmed,
			CreatedAt: row.CreatedAt, LastSeenAt: row.LastSeenAt, CourseIds: row.CourseIds,
		})
		if err != nil {
			return nil, err
		}

		editors = append(editors, ports.CourseEditor{Person: person, Grant: access.CourseGrant{
			Student:  slices.Contains(row.CourseIds, courseID),
			Material: row.Material,
			Tests:    row.Tests,
			Grades:   row.Grades,
		}})
	}

	return editors, nil
}

func (s *appStore) GiveCourse(ctx context.Context, courseID string, people []uuid.UUID) ([]uuid.UUID, error) {
	each := slices.Clone(people)
	slices.SortFunc(each, uuid.UUID.Compare)
	each = slices.Compact(each)

	if err := s.holdPeople(ctx, each); err != nil {
		return nil, err
	}

	given, err := s.q.GiveCourse(ctx, queries.GiveCourseParams{UserIds: each, CourseID: courseID})
	if err != nil {
		return nil, storeError("give the course", err)
	}

	return given, nil
}

func (s *appStore) TakeCourse(ctx context.Context, courseID string, person uuid.UUID) (bool, error) {
	taken, err := s.q.TakeCourse(ctx, queries.TakeCourseParams{CourseID: courseID, UserID: person})
	if err != nil {
		return false, storeError("take the course", err)
	}

	return taken > 0, nil
}

func (s *appStore) SetCourseEditor(
	ctx context.Context, courseID string, person uuid.UUID, grant access.CourseGrant,
) error {
	if err := s.holdPeople(ctx, []uuid.UUID{person}); err != nil {
		return err
	}

	if !grant.Material && !grant.Tests && !grant.Grades {
		return done("remove the editor", s.q.RemoveCourseEditor(ctx,
			queries.RemoveCourseEditorParams{CourseID: courseID, UserID: person}))
	}

	return done("set the editor", s.q.SetCourseEditor(ctx, queries.SetCourseEditorParams{
		UserID:   person,
		CourseID: courseID,
		Material: grant.Material,
		Tests:    grant.Tests,
		Grades:   grant.Grades,
	}))
}

// holdPeople takes the people, in the order of their ids, and answers ErrNotFound when one of them is not there, also
// because they were removed while it waited. Each id may be there once.
func (s *appStore) holdPeople(ctx context.Context, ids []uuid.UUID) error {
	held, err := s.q.LockPeople(ctx, ids)
	if err != nil {
		return storeError("take the people", err)
	}

	if len(held) != len(ids) {
		return fmt.Errorf("take the people: %w", ports.ErrNotFound)
	}

	return nil
}
