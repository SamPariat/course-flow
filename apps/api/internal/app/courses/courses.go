// Package courses reads the shared courses.
package courses

import (
	"context"
	"fmt"

	"github.com/SamPariat/course-flow/apps/api/internal/app/guard"
	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// ListCoursesInput is who asks.
type ListCoursesInput struct {
	Viewer access.Viewer
}

// ListCourses lists the courses a person may see.
type ListCourses struct {
	app        ports.AppDatabase
	authorizer ports.Authorizer
}

// NewListCourses returns the use case.
func NewListCourses(app ports.AppDatabase, authorizer ports.Authorizer) *ListCourses {
	return &ListCourses{app: app, authorizer: authorizer}
}

// Execute returns them in the catalogue's order.
func (u *ListCourses) Execute(ctx context.Context, in ListCoursesInput) ([]access.Course, error) {
	own := access.Account{PersonID: in.Viewer.ID}
	if err := guard.Require(ctx, u.authorizer, in.Viewer, access.ActionReadOwnAccount, own); err != nil {
		return nil, fmt.Errorf("list courses: %w", err)
	}

	var stored []access.Course

	err := u.app.As(ctx, in.Viewer, func(ctx context.Context, store ports.AppStore) error {
		var err error

		if stored, err = store.ListCourses(ctx); err != nil {
			return fmt.Errorf("read courses: %w", err)
		}

		return nil
	})
	if err != nil {
		return nil, fmt.Errorf("list courses: %w", err)
	}

	return u.visible(ctx, in.Viewer, stored)
}

// visible asks about each course. One that may not be seen is left out, as if it did not exist.
func (u *ListCourses) visible(
	ctx context.Context, viewer access.Viewer, stored []access.Course,
) ([]access.Course, error) {
	courses := make([]access.Course, 0, len(stored))

	for _, course := range stored {
		err := guard.Require(ctx, u.authorizer, viewer, access.ActionReadCourse, course)
		if code, refused := refusal.CodeOf(err); refused && code == refusal.ErrNotAllowed {
			continue
		}

		if err != nil {
			return nil, fmt.Errorf("list courses: %w", err)
		}

		courses = append(courses, course)
	}

	return courses, nil
}
