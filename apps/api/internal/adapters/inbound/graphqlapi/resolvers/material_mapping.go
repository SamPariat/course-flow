package resolvers

import (
	"github.com/SamPariat/course-flow/apps/api/internal/adapters/inbound/graphqlapi/model"
	"github.com/SamPariat/course-flow/apps/api/internal/app/materials"
)

func toMaterial(shown *materials.View, courses courseModels) *model.CourseMaterial {
	one := &shown.Material

	return &model.CourseMaterial{
		ID:        one.ID,
		Course:    courses.of(&shown.Course),
		Kind:      upper[model.MaterialKind](one.Kind),
		Title:     one.Title,
		URL:       optional(one.URL),
		Markdown:  optional(one.Markdown),
		Published: one.Published,
		Version:   one.Version,
		UpdatedAt: one.UpdatedAt,
		DeletedAt: one.DeletedAt,
	}
}

func toLibrary(shown *materials.InLibrary, courses courseModels) *model.LibraryMaterial {
	one := &shown.Material

	return &model.LibraryMaterial{
		ID:        one.ID,
		Course:    courses.of(&shown.Course),
		Kind:      upper[model.MaterialKind](one.Kind),
		Title:     one.Title,
		URL:       optional(one.URL),
		Markdown:  optional(one.Markdown),
		UpdatedAt: one.UpdatedAt,
		Status:    upper[model.ProgressStatus](shown.Status),
	}
}
