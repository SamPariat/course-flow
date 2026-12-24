// Package guard holds the two things every use case does: ask for permission, and turn a store's answer into a refusal.
package guard

import (
	"context"
	"errors"

	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// Require asks the Authorizer. An error from it means no.
func Require(
	ctx context.Context, authorizer ports.Authorizer, viewer access.Viewer, action access.Action, on access.Resource,
) error {
	allowed, err := authorizer.Allows(ctx, viewer, action, on)
	if err != nil {
		return refusal.BecauseError{Refused: refusal.ErrNotAllowed, Cause: err}
	}

	if !allowed {
		return refusal.ErrNotAllowed
	}

	return nil
}

// Store turns ErrNotFound and ErrConflict into refusals and leaves other errors alone.
func Store(err error) error {
	switch {
	case errors.Is(err, ports.ErrNotFound):
		return refusal.BecauseError{Refused: refusal.ErrNotFound, Cause: err}
	case errors.Is(err, ports.ErrConflict):
		return refusal.BecauseError{Refused: refusal.ErrConflict, Cause: err}
	default:
		return err
	}
}
