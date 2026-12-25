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

// Course finds a course and asks whether the viewer may do the action with it. One that they may not see is not found.
func Course(
	ctx context.Context, store ports.CourseStore, authorizer ports.Authorizer, viewer access.Viewer,
	action access.Action, id string,
) (access.Course, error) {
	course, err := store.FindCourse(ctx, id)
	if err != nil {
		return access.Course{}, Store(err)
	}

	if err := visible(ctx, authorizer, viewer, access.ActionReadCourse, action, course); err != nil {
		return access.Course{}, err
	}

	return course, nil
}

// Subject finds a subject and asks whether the viewer may do the action with it. One that they may not see is not
// found.
func Subject(
	ctx context.Context, store ports.CourseStore, authorizer ports.Authorizer, viewer access.Viewer,
	action access.Action, id string,
) (access.Subject, error) {
	subject, err := store.FindSubject(ctx, id)
	if err != nil {
		return access.Subject{}, Store(err)
	}

	if err := visible(ctx, authorizer, viewer, access.ActionReadSubject, action, subject); err != nil {
		return access.Subject{}, err
	}

	return subject, nil
}

// visible asks whether the viewer may see the resource, and then whether they may do the action.
func visible(
	ctx context.Context, authorizer ports.Authorizer, viewer access.Viewer, read, action access.Action,
	on access.Resource,
) error {
	if err := Require(ctx, authorizer, viewer, read, on); err != nil {
		return refusal.BecauseError{Refused: refusal.ErrNotFound, Cause: err}
	}

	if action == read {
		return nil
	}

	return Require(ctx, authorizer, viewer, action, on)
}
