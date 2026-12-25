// Package resources handles a person's own library and their bookmarks.
package resources

import (
	"time"
	"uuid"

	"github.com/SamPariat/course-flow/apps/api/internal/app/materials"
	"github.com/SamPariat/course-flow/apps/api/internal/app/view"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	rules "github.com/SamPariat/course-flow/apps/api/internal/domain/study"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// ListResourcesInput is what ListResources needs.
type ListResourcesInput struct {
	Viewer access.Viewer
}

// ListResources lists the person's own library, by subject and in the order they were added.
type ListResources struct {
	deps
}

// NewListResources returns the use case.
func NewListResources(
	app ports.AppDatabase, authorizer ports.Authorizer, received ports.ReceivedSyllabi, clock func() time.Time,
) *ListResources {
	return &ListResources{deps: newDeps(app, authorizer, received, clock)}
}

// ReadBookmarksInput is what ReadBookmarks needs.
type ReadBookmarksInput struct {
	Viewer access.Viewer
}

// ReadBookmarks reads what the person bookmarked and still has.
type ReadBookmarks struct {
	deps
}

// NewReadBookmarks returns the use case.
func NewReadBookmarks(
	app ports.AppDatabase, authorizer ports.Authorizer, received ports.ReceivedSyllabi, clock func() time.Time,
) *ReadBookmarks {
	return &ReadBookmarks{deps: newDeps(app, authorizer, received, clock)}
}

// AddResourceInput is what AddResource needs.
type AddResourceInput struct {
	Viewer   access.Viewer
	Resource Fields
	Videos   []NewVideo
}

// AddResource adds a resource.
type AddResource struct {
	deps
}

// NewAddResource returns the use case.
func NewAddResource(
	app ports.AppDatabase, authorizer ports.Authorizer, received ports.ReceivedSyllabi, clock func() time.Time,
) *AddResource {
	return &AddResource{deps: newDeps(app, authorizer, received, clock)}
}

// UpdateResourceInput is what UpdateResource needs.
type UpdateResourceInput struct {
	Viewer   access.Viewer
	ID       uuid.UUID
	Resource Fields
	Videos   []NewVideo
}

// UpdateResource changes a resource, and adds videos to a playlist.
type UpdateResource struct {
	deps
}

// NewUpdateResource returns the use case.
func NewUpdateResource(
	app ports.AppDatabase, authorizer ports.Authorizer, received ports.ReceivedSyllabi, clock func() time.Time,
) *UpdateResource {
	return &UpdateResource{deps: newDeps(app, authorizer, received, clock)}
}

// DeleteResourceInput is what DeleteResource needs.
type DeleteResourceInput struct {
	Viewer access.Viewer
	ID     uuid.UUID
}

// DeleteResource deletes a resource for good.
type DeleteResource struct {
	deps
}

// NewDeleteResource returns the use case.
func NewDeleteResource(
	app ports.AppDatabase, authorizer ports.Authorizer, received ports.ReceivedSyllabi, clock func() time.Time,
) *DeleteResource {
	return &DeleteResource{deps: newDeps(app, authorizer, received, clock)}
}

// SetResourceStatusInput is what SetResourceStatus needs.
type SetResourceStatusInput struct {
	Viewer access.Viewer
	ID     uuid.UUID
	Status rules.Status
}

// SetResourceStatus says how far the person is with a resource.
type SetResourceStatus struct {
	deps
}

// NewSetResourceStatus returns the use case.
func NewSetResourceStatus(
	app ports.AppDatabase, authorizer ports.Authorizer, received ports.ReceivedSyllabi, clock func() time.Time,
) *SetResourceStatus {
	return &SetResourceStatus{deps: newDeps(app, authorizer, received, clock)}
}

// SetResourceBookmarkInput is what SetResourceBookmark needs.
type SetResourceBookmarkInput struct {
	Viewer     access.Viewer
	ID         uuid.UUID
	Bookmarked bool
}

// SetResourceBookmark bookmarks a resource, or takes the bookmark away.
type SetResourceBookmark struct {
	deps
}

// NewSetResourceBookmark returns the use case.
func NewSetResourceBookmark(
	app ports.AppDatabase, authorizer ports.Authorizer, received ports.ReceivedSyllabi, clock func() time.Time,
) *SetResourceBookmark {
	return &SetResourceBookmark{deps: newDeps(app, authorizer, received, clock)}
}

// SetMaterialBookmarkInput is what SetMaterialBookmark needs.
type SetMaterialBookmarkInput struct {
	Viewer     access.Viewer
	ID         uuid.UUID
	Bookmarked bool
}

// SetMaterialBookmark bookmarks material of a course, or takes the bookmark away.
type SetMaterialBookmark struct {
	deps
}

// NewSetMaterialBookmark returns the use case.
func NewSetMaterialBookmark(
	app ports.AppDatabase, authorizer ports.Authorizer, received ports.ReceivedSyllabi, clock func() time.Time,
) *SetMaterialBookmark {
	return &SetMaterialBookmark{deps: newDeps(app, authorizer, received, clock)}
}

// AddVideosInput is what AddVideos needs.
type AddVideosInput struct {
	Viewer     access.Viewer
	ResourceID uuid.UUID
	Videos     []NewVideo
}

// AddVideos adds videos to a playlist.
type AddVideos struct {
	deps
}

// NewAddVideos returns the use case.
func NewAddVideos(
	app ports.AppDatabase, authorizer ports.Authorizer, received ports.ReceivedSyllabi, clock func() time.Time,
) *AddVideos {
	return &AddVideos{deps: newDeps(app, authorizer, received, clock)}
}

// UpdateVideoInput is what UpdateVideo needs.
type UpdateVideoInput struct {
	Viewer  access.Viewer
	ID      uuid.UUID
	Title   *string
	Seconds *int
	Watched *bool
}

// UpdateVideo changes a video. What is nil stays as it is.
type UpdateVideo struct {
	deps
}

// NewUpdateVideo returns the use case.
func NewUpdateVideo(
	app ports.AppDatabase, authorizer ports.Authorizer, received ports.ReceivedSyllabi, clock func() time.Time,
) *UpdateVideo {
	return &UpdateVideo{deps: newDeps(app, authorizer, received, clock)}
}

// MoveVideoInput is what MoveVideo needs.
type MoveVideoInput struct {
	Viewer    access.Viewer
	ID        uuid.UUID
	Direction rules.Direction
}

// MoveVideo moves a video one place.
type MoveVideo struct {
	deps
}

// NewMoveVideo returns the use case.
func NewMoveVideo(
	app ports.AppDatabase, authorizer ports.Authorizer, received ports.ReceivedSyllabi, clock func() time.Time,
) *MoveVideo {
	return &MoveVideo{deps: newDeps(app, authorizer, received, clock)}
}

// RemoveVideoInput is what RemoveVideo needs.
type RemoveVideoInput struct {
	Viewer access.Viewer
	ID     uuid.UUID
}

// RemoveVideo removes a video.
type RemoveVideo struct {
	deps
}

// NewRemoveVideo returns the use case.
func NewRemoveVideo(
	app ports.AppDatabase, authorizer ports.Authorizer, received ports.ReceivedSyllabi, clock func() time.Time,
) *RemoveVideo {
	return &RemoveVideo{deps: newDeps(app, authorizer, received, clock)}
}

// deps is what every use case of this package is made of.
type deps struct {
	app        ports.AppDatabase
	authorizer ports.Authorizer
	received   ports.ReceivedSyllabi
	clock      func() time.Time
}

func newDeps(
	app ports.AppDatabase, authorizer ports.Authorizer, received ports.ReceivedSyllabi, clock func() time.Time,
) deps {
	return deps{app: app, authorizer: authorizer, received: received, clock: clock}
}

// Fields are a resource as it was typed. What is nil or empty is not set.
type Fields struct {
	Type      rules.ResourceType
	Title     string
	SubjectID string
	UnitID    *string
	TopicID   *string
	URL       *string
	FileName  *string
	Minutes   *int
	Chapter   *string
	Pages     *int
	Questions *int
	// Priority is normal when it is empty, and Status not started.
	Priority rules.Priority
	Status   rules.Status
	Notes    *string
}

// NewVideo is a video that is added to a playlist.
type NewVideo struct {
	Title   string
	Seconds int
	URL     *string
}

// Bookmarks is what a person bookmarked, in the order they did it. Its lists are never nil.
type Bookmarks struct {
	Topics    []*view.StudyTopic
	Resources []view.Resource
	// Material is empty while the course_material feature is off.
	Material []materials.InLibrary
}
