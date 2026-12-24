// Package requester carries who is asking through one request: the session check writes it, and REST and GraphQL read
// it.
package requester

import (
	"context"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
)

type viewerKey struct{}

// With returns a context in which the viewer is asking.
func With(ctx context.Context, viewer access.Viewer) context.Context {
	return context.WithValue(ctx, viewerKey{}, viewer)
}

// From returns who is asking. It is false for somebody who is not signed in.
func From(ctx context.Context) (access.Viewer, bool) {
	viewer, found := ctx.Value(viewerKey{}).(access.Viewer)

	return viewer, found
}
