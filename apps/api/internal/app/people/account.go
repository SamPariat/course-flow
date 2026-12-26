// Package people is for accounts: a person's own, and everybody's for the owner.
package people

import (
	"context"
	"fmt"

	"github.com/SamPariat/course-flow/apps/api/internal/app/check"
	"github.com/SamPariat/course-flow/apps/api/internal/app/guard"
	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/feature"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// Permissions is what the page may offer. Every use case checks again.
type Permissions struct {
	OpenAdmin    bool
	ManagePeople bool
	ManageFlags  bool
	// ManageCourses opens Admin → Courses, and CreateCourses makes courses and subjects.
	ManageCourses bool
	CreateCourses bool
}

// OwnAccount is a person as they see themselves.
type OwnAccount struct {
	Person identity.Person
	// Features are those on for this person, in the listed order.
	Features []feature.Name
	Can      Permissions
}

// ReadOwnAccountInput is who asks.
type ReadOwnAccountInput struct {
	Viewer access.Viewer
}

// ReadOwnAccount reads the account of the person asking.
type ReadOwnAccount struct {
	app        ports.AppDatabase
	authorizer ports.Authorizer
}

// NewReadOwnAccount returns the use case.
func NewReadOwnAccount(app ports.AppDatabase, authorizer ports.Authorizer) *ReadOwnAccount {
	return &ReadOwnAccount{app: app, authorizer: authorizer}
}

// Execute returns the person, the features that are on and what they may manage.
func (u *ReadOwnAccount) Execute(ctx context.Context, in ReadOwnAccountInput) (OwnAccount, error) {
	err := guard.Require(ctx, u.authorizer, in.Viewer, access.ActionReadOwnAccount,
		access.Account{PersonID: in.Viewer.ID})
	if err != nil {
		return OwnAccount{}, fmt.Errorf("read own account: %w", err)
	}

	var account OwnAccount

	err = u.app.As(ctx, in.Viewer, func(ctx context.Context, store ports.AppStore) error {
		return read(ctx, store, in.Viewer, &account)
	})
	if err != nil {
		return OwnAccount{}, fmt.Errorf("read own account: %w", guard.Store(err))
	}

	account.Can = u.permissions(ctx, in.Viewer)

	return account, nil
}

func read(ctx context.Context, store ports.AppStore, viewer access.Viewer, into *OwnAccount) error {
	person, err := store.FindPerson(ctx, viewer.ID)
	if err != nil {
		return fmt.Errorf("find person: %w", err)
	}

	stored, err := store.ListFlags(ctx)
	if err != nil {
		return fmt.Errorf("list flags: %w", err)
	}

	into.Person = person
	into.Features = []feature.Name{}

	for _, flag := range feature.Complete(stored) {
		if flag.IsOnFor(viewer.ID) {
			into.Features = append(into.Features, flag.Name)
		}
	}

	return nil
}

func (u *ReadOwnAccount) permissions(ctx context.Context, viewer access.Viewer) Permissions {
	may := func(action access.Action) bool {
		return guard.Require(ctx, u.authorizer, viewer, action, access.App{}) == nil
	}
	managePeople := may(access.ActionManagePeople)
	manageFlags := may(access.ActionManageFlags)
	createCourses := may(access.ActionCreateCourse)
	manageCourses := createCourses || holdsASwitch(viewer)

	return Permissions{
		OpenAdmin:     managePeople || manageFlags || manageCourses || may(access.ActionManageInvites),
		ManagePeople:  managePeople,
		ManageFlags:   manageFlags,
		ManageCourses: manageCourses,
		CreateCourses: createCourses,
	}
}

// holdsASwitch reports whether the person helps with a course. Admin → Courses is then theirs to open.
func holdsASwitch(viewer access.Viewer) bool {
	for _, grant := range viewer.Courses {
		if grant.Material || grant.Tests || grant.Grades {
			return true
		}
	}

	return false
}

// UpdateOwnProfileInput is who asks, and what they change.
type UpdateOwnProfileInput struct {
	Viewer access.Viewer
	Change identity.Profile
}

// UpdateOwnProfile changes what a person says about themselves.
type UpdateOwnProfile struct {
	app        ports.AppDatabase
	authorizer ports.Authorizer
}

// NewUpdateOwnProfile returns the use case.
func NewUpdateOwnProfile(app ports.AppDatabase, authorizer ports.Authorizer) *UpdateOwnProfile {
	return &UpdateOwnProfile{app: app, authorizer: authorizer}
}

// Execute saves the change and returns the person.
func (u *UpdateOwnProfile) Execute(ctx context.Context, in *UpdateOwnProfileInput) (identity.Person, error) {
	own := access.Account{PersonID: in.Viewer.ID}
	if err := guard.Require(ctx, u.authorizer, in.Viewer, access.ActionChangeOwnAccount, own); err != nil {
		return identity.Person{}, fmt.Errorf("update own profile: %w", err)
	}

	change, err := checked(in.Change)
	if err != nil {
		return identity.Person{}, fmt.Errorf("update own profile: %w", err)
	}

	var person identity.Person

	err = u.app.As(ctx, in.Viewer, func(ctx context.Context, store ports.AppStore) error {
		if failed := store.UpdateProfile(ctx, in.Viewer.ID, change); failed != nil {
			return fmt.Errorf("save profile: %w", failed)
		}

		var failed error

		if person, failed = store.FindPerson(ctx, in.Viewer.ID); failed != nil {
			return fmt.Errorf("find person: %w", failed)
		}

		return nil
	})
	if err != nil {
		return identity.Person{}, fmt.Errorf("update own profile: %w", guard.Store(err))
	}

	return person, nil
}

// checked applies the rules to the fields that are given.
func checked(change identity.Profile) (identity.Profile, error) {
	var fields []refusal.Field

	if change.DisplayName != nil {
		name, wrong := check.Name("displayName", *change.DisplayName)
		change.DisplayName = &name

		fields = append(fields, wrong...)
	}

	if change.TimeZone != nil {
		fields = append(fields, check.TimeZone("timeZone", *change.TimeZone)...)
	}

	if change.DayEndsHour != nil {
		fields = append(fields, check.Range("dayEndsHour", *change.DayEndsHour, 0, identity.LatestDayEnd)...)
	}

	if len(fields) > 0 {
		return identity.Profile{}, refusal.InputError{Fields: fields}
	}

	return change, nil
}
