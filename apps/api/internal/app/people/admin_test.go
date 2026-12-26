package people_test

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/app/fakes"
	"github.com/SamPariat/course-flow/apps/api/internal/app/people"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
)

func TestASwitchInACourseOpensAdminAndItsCoursesOnly(t *testing.T) {
	t.Parallel()

	for name, grant := range map[string]access.CourseGrant{
		"material": {Material: true},
		"tests":    {Tests: true},
		"grades":   {Grades: true},
		"student":  {Student: true},
	} {
		world := fakes.NewWorld()
		viewer := fakes.Viewer(&world.Student)
		viewer.Courses["maths"] = grant
		editor := !grant.Student

		account, err := people.NewReadOwnAccount(world.Database, world.Authorizer).
			Execute(t.Context(), people.ReadOwnAccountInput{Viewer: viewer})
		require.NoError(t, err)

		assert.Equal(t, people.Permissions{OpenAdmin: editor, ManageCourses: editor}, account.Can, name)
	}
}
