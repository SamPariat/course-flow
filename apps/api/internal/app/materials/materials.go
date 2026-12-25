// Package materials handles the notes and links that owners and editors add to a course.
package materials

import (
	"time"
	"uuid"

	"github.com/SamPariat/course-flow/apps/api/internal/app/view"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/material"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// View is material as whoever edits it sees it.
type View struct {
	Material material.Material
	Course   view.Course
}

// InLibrary is published material as a student sees it.
type InLibrary struct {
	Material material.Material
	Course   view.Course
	// Status is the person's own.
	Status material.Status
}

// ListCourseMaterialInput is what ListCourseMaterial needs.
type ListCourseMaterialInput struct {
	Viewer   access.Viewer
	CourseID string
	// Deleted asks for what can still be brought back instead.
	Deleted bool
}

// ListCourseMaterial lists a course's material for whoever edits it.
type ListCourseMaterial struct {
	app        ports.AppDatabase
	authorizer ports.Authorizer
	clock      func() time.Time
}

// NewListCourseMaterial returns the use case.
func NewListCourseMaterial(
	app ports.AppDatabase,
	authorizer ports.Authorizer,
	clock func() time.Time,
) *ListCourseMaterial {
	return &ListCourseMaterial{app: app, authorizer: authorizer, clock: clock}
}

// ListLibraryInput is what ListLibrary needs.
type ListLibraryInput struct {
	Viewer access.Viewer
}

// ListLibrary lists the published material of the person's courses.
type ListLibrary struct {
	app        ports.AppDatabase
	authorizer ports.Authorizer
}

// NewListLibrary returns the use case.
func NewListLibrary(app ports.AppDatabase, authorizer ports.Authorizer) *ListLibrary {
	return &ListLibrary{app: app, authorizer: authorizer}
}

// ReadMaterialInput is what ReadMaterial needs.
type ReadMaterialInput struct {
	Viewer access.Viewer
	ID     uuid.UUID
}

// ReadMaterial reads one material with its text, for whoever may edit it.
type ReadMaterial struct {
	app        ports.AppDatabase
	authorizer ports.Authorizer
	clock      func() time.Time
}

// NewReadMaterial returns the use case.
func NewReadMaterial(app ports.AppDatabase, authorizer ports.Authorizer, clock func() time.Time) *ReadMaterial {
	return &ReadMaterial{app: app, authorizer: authorizer, clock: clock}
}

// ReadLibraryMaterialInput is what ReadLibraryMaterial needs.
type ReadLibraryMaterialInput struct {
	Viewer access.Viewer
	ID     uuid.UUID
}

// ReadLibraryMaterial reads one published material.
type ReadLibraryMaterial struct {
	app        ports.AppDatabase
	authorizer ports.Authorizer
}

// NewReadLibraryMaterial returns the use case.
func NewReadLibraryMaterial(app ports.AppDatabase, authorizer ports.Authorizer) *ReadLibraryMaterial {
	return &ReadLibraryMaterial{app: app, authorizer: authorizer}
}

// AddMaterialInput is what AddMaterial needs.
type AddMaterialInput struct {
	Viewer   access.Viewer
	CourseID string
	Kind     material.Kind
	Title    string
	// Links only.
	URL *string
	// Notes only.
	Markdown *string
}

// AddMaterial adds a note or a link to a course.
type AddMaterial struct {
	app        ports.AppDatabase
	authorizer ports.Authorizer
	clock      func() time.Time
}

// NewAddMaterial returns the use case.
func NewAddMaterial(app ports.AppDatabase, authorizer ports.Authorizer, clock func() time.Time) *AddMaterial {
	return &AddMaterial{app: app, authorizer: authorizer, clock: clock}
}

// UpdateMaterialInput is what UpdateMaterial needs.
type UpdateMaterialInput struct {
	Viewer      access.Viewer
	ID          uuid.UUID
	BaseVersion int
	// What is nil stays as it is.
	Kind     *material.Kind
	Title    *string
	URL      *string
	Markdown *string
}

// UpdateMaterial changes the title, link or text.
type UpdateMaterial struct {
	app        ports.AppDatabase
	authorizer ports.Authorizer
	clock      func() time.Time
}

// NewUpdateMaterial returns the use case.
func NewUpdateMaterial(app ports.AppDatabase, authorizer ports.Authorizer, clock func() time.Time) *UpdateMaterial {
	return &UpdateMaterial{app: app, authorizer: authorizer, clock: clock}
}

// SetMaterialPublishedInput is what SetMaterialPublished needs.
type SetMaterialPublishedInput struct {
	Viewer    access.Viewer
	ID        uuid.UUID
	Published bool
}

// SetMaterialPublished shows material to students or hides it.
type SetMaterialPublished struct {
	app        ports.AppDatabase
	authorizer ports.Authorizer
	clock      func() time.Time
}

// NewSetMaterialPublished returns the use case.
func NewSetMaterialPublished(
	app ports.AppDatabase,
	authorizer ports.Authorizer,
	clock func() time.Time,
) *SetMaterialPublished {
	return &SetMaterialPublished{app: app, authorizer: authorizer, clock: clock}
}

// MoveMaterialInput is what MoveMaterial needs.
type MoveMaterialInput struct {
	Viewer    access.Viewer
	ID        uuid.UUID
	Direction material.Direction
}

// MoveMaterial moves material in its course.
type MoveMaterial struct {
	app        ports.AppDatabase
	authorizer ports.Authorizer
	clock      func() time.Time
}

// NewMoveMaterial returns the use case.
func NewMoveMaterial(app ports.AppDatabase, authorizer ports.Authorizer, clock func() time.Time) *MoveMaterial {
	return &MoveMaterial{app: app, authorizer: authorizer, clock: clock}
}

// DeleteMaterialInput is what DeleteMaterial needs.
type DeleteMaterialInput struct {
	Viewer access.Viewer
	ID     uuid.UUID
}

// DeleteMaterial deletes material, which can be brought back for 30 days.
type DeleteMaterial struct {
	app        ports.AppDatabase
	authorizer ports.Authorizer
	clock      func() time.Time
}

// NewDeleteMaterial returns the use case.
func NewDeleteMaterial(app ports.AppDatabase, authorizer ports.Authorizer, clock func() time.Time) *DeleteMaterial {
	return &DeleteMaterial{app: app, authorizer: authorizer, clock: clock}
}

// RestoreMaterialInput is what RestoreMaterial needs.
type RestoreMaterialInput struct {
	Viewer access.Viewer
	ID     uuid.UUID
}

// RestoreMaterial brings deleted material back.
type RestoreMaterial struct {
	app        ports.AppDatabase
	authorizer ports.Authorizer
	clock      func() time.Time
}

// NewRestoreMaterial returns the use case.
func NewRestoreMaterial(app ports.AppDatabase, authorizer ports.Authorizer, clock func() time.Time) *RestoreMaterial {
	return &RestoreMaterial{app: app, authorizer: authorizer, clock: clock}
}

// SetMaterialStatusInput is what SetMaterialStatus needs.
type SetMaterialStatusInput struct {
	Viewer access.Viewer
	ID     uuid.UUID
	Status material.Status
}

// SetMaterialStatus notes how far a student is with something.
type SetMaterialStatus struct {
	app        ports.AppDatabase
	authorizer ports.Authorizer
	clock      func() time.Time
}

// NewSetMaterialStatus returns the use case.
func NewSetMaterialStatus(
	app ports.AppDatabase,
	authorizer ports.Authorizer,
	clock func() time.Time,
) *SetMaterialStatus {
	return &SetMaterialStatus{app: app, authorizer: authorizer, clock: clock}
}
