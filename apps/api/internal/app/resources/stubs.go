package resources

import (
	"context"
	"errors"
	"uuid"

	"github.com/SamPariat/course-flow/apps/api/internal/app/materials"
	"github.com/SamPariat/course-flow/apps/api/internal/app/view"
)

var errNotBuilt = errors.New("not built yet")

// Execute is not built yet.
func (u *ListResources) Execute(_ context.Context, _ ListResourcesInput) ([]view.Resource, error) {
	return nil, errNotBuilt
}

// Execute is not built yet.
func (u *ReadBookmarks) Execute(_ context.Context, _ ReadBookmarksInput) (Bookmarks, error) {
	return Bookmarks{}, errNotBuilt
}

// Execute is not built yet.
func (u *AddResource) Execute(_ context.Context, _ *AddResourceInput) (view.Resource, error) {
	return view.Resource{}, errNotBuilt
}

// Execute is not built yet.
func (u *UpdateResource) Execute(_ context.Context, _ *UpdateResourceInput) (view.Resource, error) {
	return view.Resource{}, errNotBuilt
}

// Execute is not built yet.
func (u *DeleteResource) Execute(_ context.Context, _ DeleteResourceInput) (uuid.UUID, error) {
	return uuid.Nil(), errNotBuilt
}

// Execute is not built yet.
func (u *SetResourceStatus) Execute(_ context.Context, _ SetResourceStatusInput) (view.Resource, error) {
	return view.Resource{}, errNotBuilt
}

// Execute is not built yet.
func (u *SetResourceBookmark) Execute(_ context.Context, _ SetResourceBookmarkInput) (view.Resource, error) {
	return view.Resource{}, errNotBuilt
}

// Execute is not built yet.
func (u *SetMaterialBookmark) Execute(_ context.Context, _ SetMaterialBookmarkInput) (materials.InLibrary, error) {
	return materials.InLibrary{}, errNotBuilt
}

// Execute is not built yet.
func (u *AddVideos) Execute(_ context.Context, _ AddVideosInput) (view.Resource, error) {
	return view.Resource{}, errNotBuilt
}

// Execute is not built yet.
func (u *UpdateVideo) Execute(_ context.Context, _ UpdateVideoInput) (view.Resource, error) {
	return view.Resource{}, errNotBuilt
}

// Execute is not built yet.
func (u *MoveVideo) Execute(_ context.Context, _ MoveVideoInput) (view.Resource, error) {
	return view.Resource{}, errNotBuilt
}

// Execute is not built yet.
func (u *RemoveVideo) Execute(_ context.Context, _ RemoveVideoInput) (view.Resource, error) {
	return view.Resource{}, errNotBuilt
}
