package cedar

import (
	"testing"
	"uuid"

	"github.com/cedar-policy/cedar-go/x/exp/ast"
	"github.com/cedar-policy/cedar-go/x/exp/schema"
	"github.com/cedar-policy/cedar-go/x/exp/schema/validate"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/policies"
)

func TestPoliciesAndQuestionsFitTheSchema(t *testing.T) {
	t.Parallel()

	var read schema.Schema
	require.NoError(t, read.UnmarshalCedar(policies.Schema()))

	resolved, err := read.Resolve()
	require.NoError(t, err)

	validator := validate.New(resolved, validate.WithStrict())

	authorizer, err := New()
	require.NoError(t, err)

	count := 0

	for id, policy := range authorizer.policies.All() {
		require.NoError(t, validator.Policy(string(id), (*ast.Policy)(policy.AST())), id)

		count++
	}

	assert.Equal(t, 8, count)

	viewer := access.Viewer{ID: uuid.New(), Role: identity.RoleStudent, Courses: map[string]access.CourseGrant{
		"os_full": {Student: true, Material: true, Tests: true, Grades: true},
	}}
	course := access.Course{ID: "os_full", Visibility: access.VisibilityEveryone}

	for action, on := range map[access.Action]access.Resource{
		access.ActionManagePeople:       access.App{},
		access.ActionManageInvites:      access.App{},
		access.ActionManageFlags:        access.App{},
		access.ActionReadAudit:          access.App{},
		access.ActionCreateCourse:       access.App{},
		access.ActionReadOwnAccount:     access.Account{PersonID: viewer.ID},
		access.ActionChangeOwnAccount:   access.Account{PersonID: viewer.ID},
		access.ActionReadCourse:         course,
		access.ActionAssignCourse:       course,
		access.ActionEditCourseMaterial: course,
		access.ActionManageCourseTests:  course,
		access.ActionGradeCourseTests:   course,
		access.ActionReadSubject:        access.Subject{ID: "os", Courses: []access.Course{course}},
		access.ActionEditSyllabus:       access.Subject{ID: "os", Courses: []access.Course{course}},
	} {
		entities, request, err := question(viewer, action, on)
		require.NoError(t, err)
		assert.NoError(t, validator.Request(request), action)
		assert.NoError(t, validator.Entities(entities), action)
	}
}
