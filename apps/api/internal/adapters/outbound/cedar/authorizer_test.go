package cedar_test

import (
	"maps"
	"slices"
	"testing"
	"uuid"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/adapters/outbound/cedar"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

var _ ports.Authorizer = (*cedar.Authorizer)(nil)

const this, other = "os_full", "cn_full"

func people() map[string]access.Viewer {
	student := func(courses map[string]access.CourseGrant) access.Viewer {
		return access.Viewer{ID: uuid.New(), Role: identity.RoleStudent, Courses: courses}
	}
	one := func(course string, grant access.CourseGrant) access.Viewer {
		return student(map[string]access.CourseGrant{course: grant})
	}
	all := access.CourseGrant{Material: true, Tests: true, Grades: true}

	return map[string]access.Viewer{
		"owner":            {ID: uuid.New(), Role: identity.RoleOwner},
		"material editor":  one(this, access.CourseGrant{Material: true}),
		"tests editor":     one(this, access.CourseGrant{Tests: true}),
		"grades editor":    one(this, access.CourseGrant{Grades: true}),
		"editor elsewhere": one(other, all),
		"assigned student": one(this, access.CourseGrant{Student: true}),
		"other student":    one(other, access.CourseGrant{Student: true}),
		"nobody special":   student(nil),
		"empty grant":      one(this, access.CourseGrant{}),
		"unknown role":     {ID: uuid.New(), Role: "admin"},
	}
}

// Every action, on each kind of thing it applies to, and who besides the owner may do it.
func TestWhoMayDoWhat(t *testing.T) {
	t.Parallel()

	authorizer, err := cedar.New()
	require.NoError(t, err)

	viewers := people()
	everyone := slices.Sorted(maps.Keys(viewers))
	readers := []string{"material editor", "tests editor", "grades editor", "assigned student"}
	assigned := access.Course{ID: this, Visibility: access.VisibilityAssigned}
	open := access.Course{ID: this, Visibility: access.VisibilityEveryone}

	// "self" is replaced by the viewer's own account.
	type on struct {
		action   access.Action
		resource access.Resource
		self     bool
		allowed  []string
	}

	grid := make([]on, 0, 20)

	for _, action := range []access.Action{
		access.ActionManagePeople, access.ActionManageInvites, access.ActionManageFlags,
		access.ActionReadAudit, access.ActionCreateCourse,
	} {
		grid = append(grid, on{action: action, resource: access.App{}})
	}

	for _, action := range []access.Action{access.ActionReadOwnAccount, access.ActionChangeOwnAccount} {
		grid = append(grid,
			on{action: action, self: true, allowed: everyone},
			on{action: action, resource: access.Account{PersonID: uuid.New()}})
	}

	grid = append(grid,
		on{action: access.ActionReadCourse, resource: assigned, allowed: readers},
		on{action: access.ActionReadCourse, resource: open, allowed: everyone},
		on{action: access.ActionAssignCourse, resource: assigned},
		on{action: access.ActionAssignCourse, resource: open},
		on{action: access.ActionEditCourseMaterial, resource: assigned, allowed: []string{"material editor"}},
		on{action: access.ActionEditCourseMaterial, resource: open, allowed: []string{"material editor"}},
		on{action: access.ActionManageCourseTests, resource: assigned, allowed: []string{"tests editor"}},
		on{action: access.ActionGradeCourseTests, resource: assigned, allowed: []string{"grades editor"}},
	)

	for _, row := range grid {
		for name, viewer := range viewers {
			resource := row.resource
			if row.self {
				resource = access.Account{PersonID: viewer.ID}
			}

			got, err := authorizer.Allows(t.Context(), viewer, row.action, resource)
			require.NoError(t, err)

			want := name == "owner" || slices.Contains(row.allowed, name)
			assert.Equal(t, want, got, "%s: %s on %#v", name, row.action, resource)
		}
	}
}

func TestWhatCannotBeAnsweredIsNo(t *testing.T) {
	t.Parallel()

	authorizer, err := cedar.New()
	require.NoError(t, err)

	allowed, err := authorizer.Allows(t.Context(), people()["owner"], access.ActionManagePeople, nil)
	require.Error(t, err)
	assert.False(t, allowed)
}
