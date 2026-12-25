package fakes

import (
	"context"
	"slices"
	"time"
	"uuid"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/material"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

func materialLock(courseID string) string { return "material " + courseID }

// edits reports whether the person asking may change the course's material.
func (s *store) edits(courseID string) bool { return s.isOwner() || s.grant(courseID).Material }

// inLibrary reports whether a student sees it: published, not deleted, and in a course that they may see.
func (s *store) inLibrary(one *material.Material) bool {
	at := s.courseAt(one.CourseID)

	return one.Published && one.DeletedAt == nil && at >= 0 && s.sees(&s.state().Courses[at])
}

func (s *store) ListMaterial(
	_ context.Context, courseID string, deletedAfter *time.Time,
) ([]material.Material, error) {
	var listed []material.Material

	if deletedAfter == nil {
		for _, id := range s.state().Order[courseID] {
			listed = append(listed, s.state().Material[id])
		}
	} else {
		for id := range s.state().Material {
			one := s.state().Material[id]
			if one.CourseID == courseID && one.DeletedAt != nil && !one.DeletedAt.Before(*deletedAfter) {
				listed = append(listed, one)
			}
		}

		slices.SortFunc(listed, func(a, b material.Material) int { return b.DeletedAt.Compare(*a.DeletedAt) })
	}

	listed = slices.DeleteFunc(listed, func(m material.Material) bool {
		return !s.edits(courseID) && !s.inLibrary(&m)
	})

	for index := range listed {
		listed[index].Markdown = ""
	}

	return listed, nil
}

func (s *store) FindMaterial(_ context.Context, id uuid.UUID) (material.Material, error) {
	one, found := s.state().Material[id]
	if !found || (!s.edits(one.CourseID) && !s.inLibrary(&one)) {
		return material.Material{}, ports.ErrNotFound
	}

	return one, nil
}

func (s *store) HoldMaterial(_ context.Context, courseID string) ([]uuid.UUID, error) {
	if err := s.fault("HoldMaterial"); err != nil {
		return nil, err
	}

	s.wait("HoldMaterial")
	s.locks[materialLock(courseID)] = true

	return slices.Clone(s.state().Order[courseID]), nil
}

// place keeps the order: what is deleted has no place, and what has none goes to the end.
func (s *store) place(one *material.Material) {
	order := s.state().Order[one.CourseID]
	at := slices.Index(order, one.ID)

	switch {
	case one.DeletedAt != nil && at >= 0:
		order = slices.Delete(slices.Clone(order), at, at+1)
	case one.DeletedAt == nil && at < 0:
		order = append(slices.Clone(order), one.ID)
	default:
	}

	s.state().Order[one.CourseID] = order
}

func (s *store) keep(one *material.Material) error {
	if err := s.locked(materialLock(one.CourseID)); err != nil {
		return err
	}

	if !s.edits(one.CourseID) {
		return ports.ErrNotFound
	}

	s.state().Material[one.ID] = *one
	s.place(one)

	return nil
}

func (s *store) AddMaterial(_ context.Context, added *material.Material) error { return s.keep(added) }

func (s *store) SaveMaterial(_ context.Context, changed *material.Material) error {
	if _, found := s.state().Material[changed.ID]; !found {
		return ports.ErrNotFound
	}

	return s.keep(changed)
}

func (s *store) OrderMaterial(_ context.Context, courseID string, ids []uuid.UUID) error {
	if err := s.locked(materialLock(courseID)); err != nil {
		return err
	}

	s.state().Order[courseID] = slices.Clone(ids)

	return nil
}

func (s *store) PurgeMaterial(_ context.Context, courseID string, deletedBefore time.Time) error {
	for id := range s.state().Material {
		one := s.state().Material[id]
		if one.CourseID == courseID && one.DeletedAt != nil && one.DeletedAt.Before(deletedBefore) {
			delete(s.state().Material, id)
		}
	}

	return nil
}

func (s *store) seenByStudent(one *material.Material) material.InLibrary {
	status, found := s.state().Progress[Progress{Person: s.actor, Material: one.ID}]
	if !found {
		status = material.StatusNotStarted
	}

	return material.InLibrary{Material: *one, Course: s.state().Courses[s.courseAt(one.CourseID)], Status: status}
}

func (s *store) ListLibrary(context.Context) ([]material.InLibrary, error) {
	var listed []material.InLibrary

	for _, course := range s.state().Courses {
		for _, id := range s.state().Order[course.ID] {
			one := s.state().Material[id]
			if s.inLibrary(&one) {
				one.Markdown = ""
				listed = append(listed, s.seenByStudent(&one))
			}
		}
	}

	return listed, nil
}

func (s *store) FindInLibrary(_ context.Context, id uuid.UUID) (material.InLibrary, error) {
	one, found := s.state().Material[id]
	if !found || !s.inLibrary(&one) {
		return material.InLibrary{}, ports.ErrNotFound
	}

	return s.seenByStudent(&one), nil
}

func (s *store) SetMaterialStatus(
	ctx context.Context, id uuid.UUID, status material.Status, _ time.Time,
) error {
	if _, err := s.FindInLibrary(ctx, id); err != nil {
		return err
	}

	s.state().Progress[Progress{Person: s.actor, Material: id}] = status

	return nil
}
