// Package access names every action that needs permission. The rules themselves are in policies/*.cedar.
package access

import (
	"uuid"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
)

// Viewer is who is asking.
type Viewer struct {
	ID   uuid.UUID
	Role identity.Role
	// SessionID is the browser they are signed in with. Whatever makes a new way in checks that it still exists.
	SessionID uuid.UUID
	// Courses holds what they were given, by course id.
	Courses map[string]CourseGrant
}

// CourseGrant is what a person was given in one course.
type CourseGrant struct {
	// Student is true for somebody the course was assigned to.
	Student bool
	// The three switches of an editor.
	Material bool
	Tests    bool
	Grades   bool
}

// Action is something a person can try to do.
type Action string

// Actions on the whole app.
const (
	ActionManagePeople  Action = "managePeople"
	ActionManageInvites Action = "manageInvites"
	ActionManageFlags   Action = "manageFlags"
	ActionReadAudit     Action = "readAudit"
	ActionCreateCourse  Action = "createCourse"
)

// Actions on the person's own account.
const (
	ActionReadOwnAccount   Action = "readOwnAccount"
	ActionChangeOwnAccount Action = "changeOwnAccount"
)

// Actions on one course.
const (
	ActionReadCourse         Action = "readCourse"
	ActionAssignCourse       Action = "assignCourse"
	ActionEditCourseMaterial Action = "editCourseMaterial"
	ActionManageCourseTests  Action = "manageCourseTests"
	ActionGradeCourseTests   Action = "gradeCourseTests"
)

// Visibility says who can see a course.
type Visibility string

// The visibilities.
const (
	VisibilityEveryone Visibility = "everyone"
	VisibilityAssigned Visibility = "assigned"
)

// Resource is what an action is tried on. Implementations are App, Account and Course.
type Resource interface {
	resource()
}

// App stands for the app as a whole.
type App struct{}

// Account is one person's account.
type Account struct {
	PersonID uuid.UUID
}

// Course is one course.
type Course struct {
	ID         string
	Name       string
	Colour     string
	Visibility Visibility
}

func (App) resource()     {}
func (Account) resource() {}
func (Course) resource()  {}
