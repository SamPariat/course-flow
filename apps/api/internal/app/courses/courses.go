// Package courses reads the shared courses.
package courses

import (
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
