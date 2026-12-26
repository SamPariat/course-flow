package postgres

import (
	"context"
	"fmt"
	"time"
	"uuid"

	"github.com/SamPariat/course-flow/apps/api/internal/adapters/outbound/postgres/queries"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/material"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// materialRow has every column. The lists leave the text out.
type materialRow = queries.FindMaterialRow

func toMaterial(row *materialRow) material.Material {
	return material.Material{
		ID:        row.ID,
		CourseID:  row.CourseID,
		Kind:      material.Kind(row.Kind),
		Title:     row.Title,
		URL:       row.Url,
		Markdown:  row.Markdown,
		Published: row.Published,
		Version:   int(row.Version),
		UpdatedAt: row.UpdatedAt.UTC(),
		DeletedAt: utc(row.DeletedAt),
	}
}

func (s *appStore) ListMaterial(
	ctx context.Context, courseID string, deletedAfter *time.Time,
) ([]material.Material, error) {
	if deletedAfter != nil {
		return s.deletedMaterial(ctx, courseID, *deletedAfter)
	}

	rows, err := s.q.ListMaterial(ctx, courseID)
	if err != nil {
		return nil, storeError("list material", err)
	}

	found := make([]material.Material, 0, len(rows))

	for index := range rows {
		row := &rows[index]
		found = append(found, toMaterial(&materialRow{
			ID: row.ID, CourseID: row.CourseID, Kind: row.Kind, Title: row.Title, Url: row.Url, Markdown: "",
			Published: row.Published, Version: row.Version, UpdatedAt: row.UpdatedAt, DeletedAt: row.DeletedAt,
		}))
	}

	return found, nil
}

func (s *appStore) deletedMaterial(
	ctx context.Context, courseID string, after time.Time,
) ([]material.Material, error) {
	rows, err := s.q.ListDeletedMaterial(ctx,
		queries.ListDeletedMaterialParams{CourseID: courseID, DeletedAfter: after})
	if err != nil {
		return nil, storeError("list deleted material", err)
	}

	found := make([]material.Material, 0, len(rows))

	for index := range rows {
		row := &rows[index]
		found = append(found, toMaterial(&materialRow{
			ID: row.ID, CourseID: row.CourseID, Kind: row.Kind, Title: row.Title, Url: row.Url, Markdown: "",
			Published: row.Published, Version: row.Version, UpdatedAt: row.UpdatedAt, DeletedAt: row.DeletedAt,
		}))
	}

	return found, nil
}

func (s *appStore) FindMaterial(ctx context.Context, id uuid.UUID) (material.Material, error) {
	row, err := s.q.FindMaterial(ctx, id)
	if err != nil {
		return material.Material{}, storeError("find material", err)
	}

	return toMaterial(&row), nil
}

func (s *appStore) HoldMaterial(ctx context.Context, courseID string) ([]uuid.UUID, error) {
	if err := s.q.HoldMaterial(ctx, courseID); err != nil {
		return nil, storeError("take the material", err)
	}

	ids, err := s.q.ListMaterialIDs(ctx, courseID)
	if err != nil {
		return nil, storeError("list material ids", err)
	}

	return ids, nil
}

func (s *appStore) AddMaterial(ctx context.Context, added *material.Material) error {
	return written("add material", s.q.AddMaterial(ctx, queries.AddMaterialParams{
		ID: added.ID, CourseID: added.CourseID, Kind: string(added.Kind), Title: added.Title, Url: added.URL,
		Markdown: added.Markdown, Published: added.Published, Version: count(added.Version),
		UpdatedAt: added.UpdatedAt, DeletedAt: added.DeletedAt,
	}))
}

// SaveMaterial never changes the course: material stays where it was made.
func (s *appStore) SaveMaterial(ctx context.Context, changed *material.Material) error {
	rows, err := s.q.SaveMaterial(ctx, queries.SaveMaterialParams{
		Kind: string(changed.Kind), Title: changed.Title, Url: changed.URL, Markdown: changed.Markdown,
		Published: changed.Published, Version: count(changed.Version), UpdatedAt: changed.UpdatedAt,
		DeletedAt: changed.DeletedAt, ID: changed.ID,
	})
	if err != nil {
		return written("save material", err)
	}

	return changedOne("save material", rows, nil)
}

func (s *appStore) OrderMaterial(ctx context.Context, courseID string, ids []uuid.UUID) error {
	rows, err := s.q.OrderMaterial(ctx, queries.OrderMaterialParams{Ids: ids, CourseID: courseID})
	if err != nil {
		return written("order material", err)
	}

	// Row level security leaves a row as it is without a word, as when the switch was taken away a moment ago.
	if rows < int64(len(ids)) {
		return fmt.Errorf("order material: %w", ports.ErrNotFound)
	}

	return nil
}

func (s *appStore) PurgeMaterial(ctx context.Context, courseID string, deletedBefore time.Time) error {
	return done("purge material", s.q.PurgeMaterial(ctx,
		queries.PurgeMaterialParams{CourseID: courseID, DeletedBefore: deletedBefore}))
}

// libraryRow is one row of the Library.
type libraryRow = queries.FindInLibraryRow

func toInLibrary(row *libraryRow) material.InLibrary {
	return material.InLibrary{
		Material: toMaterial(&materialRow{
			ID: row.ID, CourseID: row.CourseID, Kind: row.Kind, Title: row.Title, Url: row.Url,
			Markdown: row.Markdown, Published: row.Published, Version: row.Version, UpdatedAt: row.UpdatedAt,
			DeletedAt: nil,
		}),
		Course: access.Course{
			ID: row.CourseID, Name: row.CourseName, Colour: row.Colour,
			Visibility: access.Visibility(row.Visibility), SubjectID: row.SubjectID,
		},
		Status: material.Status(row.Status),
	}
}

func (s *appStore) ListLibrary(ctx context.Context) ([]material.InLibrary, error) {
	rows, err := s.q.ListLibrary(ctx)
	if err != nil {
		return nil, storeError("list the library", err)
	}

	found := make([]material.InLibrary, 0, len(rows))

	for index := range rows {
		row := &rows[index]
		found = append(found, toInLibrary(&libraryRow{
			ID: row.ID, CourseID: row.CourseID, Kind: row.Kind, Title: row.Title, Url: row.Url, Markdown: "",
			Published: row.Published, Version: row.Version, UpdatedAt: row.UpdatedAt, CourseName: row.CourseName,
			Colour: row.Colour, Visibility: row.Visibility, SubjectID: row.SubjectID, Status: row.Status,
		}))
	}

	return found, nil
}

func (s *appStore) FindInLibrary(ctx context.Context, id uuid.UUID) (material.InLibrary, error) {
	row, err := s.q.FindInLibrary(ctx, id)
	if err != nil {
		return material.InLibrary{}, storeError("find in the library", err)
	}

	return toInLibrary(&row), nil
}

func (s *appStore) SetMaterialStatus(
	ctx context.Context, id uuid.UUID, status material.Status, now time.Time,
) error {
	rows, err := s.q.SetMaterialStatus(ctx,
		queries.SetMaterialStatusParams{Status: string(status), UpdatedAt: now, ID: id})
	if err != nil {
		return written("set progress", err)
	}

	return changedOne("set progress", rows, nil)
}
