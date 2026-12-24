package ports

import (
	"context"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
)

// Authorizer decides whether somebody may do something. Every use case asks it first.
type Authorizer interface {
	// Allows answers one question. An error means it could not be answered, which counts as no.
	Allows(ctx context.Context, viewer access.Viewer, action access.Action, on access.Resource) (bool, error)
}
