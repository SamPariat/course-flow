package courses_test

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/app/courses"
	"github.com/SamPariat/course-flow/apps/api/internal/app/fakes"
	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
)

func TestListCoursesLeavesOutWhatTheViewerMayNotSee(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	useCase := courses.NewListCourses(world.Database, world.Authorizer)

	// The fake database hands out everything, so the rules are what hold it back here.
	found, err := useCase.Execute(t.Context(), courses.ListCoursesInput{Viewer: fakes.Viewer(&world.Student)})
	require.NoError(t, err)
	require.Len(t, found, 1)
	assert.Equal(t, "se", found[0].Course.ID)

	found, err = useCase.Execute(t.Context(), courses.ListCoursesInput{Viewer: fakes.Viewer(&world.Owner)})
	require.NoError(t, err)
	assert.Len(t, found, len(world.Database.State.Courses))
}

func TestListCoursesAsksFirst(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	world.Authorizer.Denied[access.ActionReadOwnAccount] = true

	_, err := courses.NewListCourses(world.Database, world.Authorizer).
		Execute(t.Context(), courses.ListCoursesInput{Viewer: fakes.Viewer(&world.Student)})

	code, _ := refusal.CodeOf(err)
	assert.Equal(t, refusal.ErrNotAllowed, code)
	assert.Zero(t, world.Database.Transactions)
}
