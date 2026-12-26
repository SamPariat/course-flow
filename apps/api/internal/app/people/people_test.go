package people_test

import (
	"context"
	"strings"
	"testing"
	"uuid"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/app/fakes"
	"github.com/SamPariat/course-flow/apps/api/internal/app/people"
	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/feature"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
)

func assertRefused(t *testing.T, err error, want refusal.Error) {
	t.Helper()

	code, ok := refusal.CodeOf(err)
	require.True(t, ok, "not a refusal: %v", err)
	assert.Equal(t, want, code)
}

func readAccount(world *fakes.World, person *identity.Person) (people.OwnAccount, error) {
	return people.NewReadOwnAccount(world.Database, world.Authorizer).
		Execute(context.Background(), people.ReadOwnAccountInput{Viewer: fakes.Viewer(person)})
}

func TestReadOwnAccountSaysWhatIsOnAndAllowed(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	world.Database.State.Flags[feature.MockTests] = feature.Flag{
		Name: feature.MockTests, Enabled: true, Exceptions: map[uuid.UUID]bool{world.Student.ID: false},
	}

	account, err := readAccount(world, &world.Student)

	require.NoError(t, err)
	assert.Equal(t, world.Student, account.Person)
	assert.Equal(t, []feature.Name{
		feature.GroupTests, feature.ExamRescue, feature.BookQuestions, feature.SpeedExtension, feature.OfflineTicks,
		feature.OpenClassLinks, feature.CourseMaterial,
	}, account.Features)
	assert.Equal(t, people.Permissions{
		OpenAdmin: false, ManagePeople: false, ManageFlags: false,
		ManageCourses: false, CreateCourses: false,
	}, account.Can)

	account, err = readAccount(world, &world.Owner)
	require.NoError(t, err)
	assert.Equal(t, people.Permissions{
		OpenAdmin: true, ManagePeople: true, ManageFlags: true,
		ManageCourses: true, CreateCourses: true,
	}, account.Can)
}

func TestReadOwnAccountAsksFirst(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	world.Authorizer.Fail = assert.AnError

	_, err := readAccount(world, &world.Student)

	assertRefused(t, err, refusal.ErrNotAllowed)
	assert.Zero(t, world.Database.Transactions)
}

func update(world *fakes.World, change identity.Profile) (identity.Person, error) {
	return people.NewUpdateOwnProfile(world.Database, world.Authorizer).Execute(context.Background(),
		&people.UpdateOwnProfileInput{Viewer: fakes.Viewer(&world.Student), Change: change})
}

func TestUpdateOwnProfileChangesOnlyWhatIsGiven(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	name, hour := "  New name ", 0

	person, err := update(world, identity.Profile{DisplayName: &name, DayEndsHour: &hour})

	require.NoError(t, err)
	assert.Equal(t, "New name", person.DisplayName)
	assert.Zero(t, person.DayEndsHour)
	assert.Equal(t, world.Student.TimeZone, person.TimeZone)
	assert.Empty(t, world.Database.State.Audit)
}

func TestUpdateOwnProfileRefusesWrongValues(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	name, zone, hour := strings.Repeat("a", 41), "Nowhere", 7

	_, err := update(world, identity.Profile{DisplayName: &name, TimeZone: &zone, DayEndsHour: &hour})

	var refused refusal.InputError
	require.ErrorAs(t, err, &refused)
	assert.Equal(t, []refusal.Field{
		{Field: "displayName", Rule: refusal.RuleTooLong},
		{Field: "timeZone", Rule: refusal.RuleTimeZone},
		{Field: "dayEndsHour", Rule: refusal.RuleTooLong},
	}, refused.Fields)

	name, hour = " ", -1
	_, err = update(world, identity.Profile{DisplayName: &name, DayEndsHour: &hour})
	require.ErrorAs(t, err, &refused)
	assert.Equal(t, []refusal.Field{
		{Field: "displayName", Rule: refusal.RuleRequired},
		{Field: "dayEndsHour", Rule: refusal.RuleTooFew},
	}, refused.Fields)
	assert.Equal(t, world.Student, world.Database.State.People[world.Student.ID])
}

func list(world *fakes.World, in *people.ListPeopleInput) (people.Page, error) {
	in.Viewer = fakes.Viewer(&world.Owner)

	return people.NewListPeople(world.Database, world.Authorizer).Execute(context.Background(), in)
}

func TestListPeoplePagesNewestFirst(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	third := world.AddPerson(3, "third@example.com", identity.RoleStudent)

	page, err := list(world, &people.ListPeopleInput{First: 2})
	require.NoError(t, err)
	assert.Equal(t, 3, page.Total)
	require.Len(t, page.People, 2)
	assert.Equal(t, third.ID, page.People[0].ID)
	assert.NotEmpty(t, page.EndCursor)

	page, err = list(world, &people.ListPeopleInput{First: 2, After: page.EndCursor})
	require.NoError(t, err)
	require.Len(t, page.People, 1)
	assert.Equal(t, world.Owner.ID, page.People[0].ID)
	assert.Empty(t, page.EndCursor)

	page, err = list(world, &people.ListPeopleInput{First: 50, Search: "tara@"})
	require.NoError(t, err)
	assert.Equal(t, 1, page.Total)
}

func TestListPeopleRefusesWrongInput(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()

	for _, in := range []*people.ListPeopleInput{
		{First: 0},
		{First: 101},
		{First: 10, Search: strings.Repeat("a", 101)},
		{First: 10, After: "not a cursor"},
		{First: 10, After: "bm90IGEgY3Vyc29y"},
		{First: 10, After: strings.Repeat("a", 201)},
	} {
		_, err := list(world, in)
		assertRefused(t, err, refusal.ErrInvalidInput)
	}

	_, err := people.NewListPeople(world.Database, world.Authorizer).Execute(t.Context(),
		&people.ListPeopleInput{Viewer: fakes.Viewer(&world.Student), First: 10})
	assertRefused(t, err, refusal.ErrNotAllowed)
}

func setStatus(world *fakes.World, id uuid.UUID, status identity.Status) (identity.Person, error) {
	return people.NewSetPersonStatus(world.Database, world.Authorizer).Execute(context.Background(),
		&people.SetPersonStatusInput{Viewer: fakes.Viewer(&world.Owner), PersonID: id, Status: status})
}

func TestSuspendingSignsOutAndRestoringLetsBackIn(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	world.SignIn(&world.Student)

	person, err := setStatus(world, world.Student.ID, identity.StatusSuspended)
	require.NoError(t, err)
	assert.Equal(t, identity.StatusSuspended, person.Status)
	assert.Empty(t, world.Database.State.Sessions)

	person, err = setStatus(world, world.Student.ID, identity.StatusActive)
	require.NoError(t, err)
	assert.Equal(t, identity.StatusActive, person.Status)

	require.Len(t, world.Database.State.Audit, 2)
	assert.Equal(t, "person.suspend", world.Database.State.Audit[0].Entry.Action)
	assert.Equal(t, "person.restore", world.Database.State.Audit[1].Entry.Action)
	assert.Equal(t, world.Student.ID.String(), world.Database.State.Audit[1].Entry.Target)

	_, err = setStatus(world, world.Student.ID, "gone")
	assertRefused(t, err, refusal.ErrInvalidInput)
}

func signOut(world *fakes.World, viewer *identity.Person, id uuid.UUID) (identity.Person, error) {
	return people.NewSignOutPerson(world.Database, world.Authorizer).Execute(context.Background(),
		people.SignOutPersonInput{Viewer: fakes.Viewer(viewer), PersonID: id})
}

func remove(world *fakes.World, viewer *identity.Person, id uuid.UUID) (uuid.UUID, error) {
	return people.NewRemovePerson(world.Database, world.Authorizer).Execute(context.Background(),
		people.RemovePersonInput{Viewer: fakes.Viewer(viewer), PersonID: id})
}

func TestTheOwnerCannotLockThemselvesOut(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	world.SignIn(&world.Owner)

	_, err := setStatus(world, world.Owner.ID, identity.StatusSuspended)
	assertRefused(t, err, refusal.ErrConflict)

	_, err = signOut(world, &world.Owner, world.Owner.ID)
	assertRefused(t, err, refusal.ErrConflict)

	_, err = remove(world, &world.Owner, world.Owner.ID)
	assertRefused(t, err, refusal.ErrConflict)

	assert.Equal(t, world.Owner, world.Database.State.People[world.Owner.ID])
	assert.Len(t, world.Database.State.Sessions, 1)
	assert.Empty(t, world.Database.State.Audit)
}

func TestSignOutAndRemovePerson(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	world.SignIn(&world.Student)

	person, err := signOut(world, &world.Owner, world.Student.ID)
	require.NoError(t, err)
	assert.Equal(t, world.Student.ID, person.ID)
	assert.Empty(t, world.Database.State.Sessions)

	removed, err := remove(world, &world.Owner, world.Student.ID)
	require.NoError(t, err)
	assert.Equal(t, world.Student.ID, removed)
	assert.NotContains(t, world.Database.State.People, world.Student.ID)

	require.Len(t, world.Database.State.Audit, 2)
	assert.Equal(t, "person.sign_out", world.Database.State.Audit[0].Entry.Action)
	assert.Equal(t, "person.remove", world.Database.State.Audit[1].Entry.Action)

	_, err = remove(world, &world.Owner, world.Student.ID)
	assertRefused(t, err, refusal.ErrNotFound)
	_, err = signOut(world, &world.Owner, world.Student.ID)
	assertRefused(t, err, refusal.ErrNotFound)
	_, err = setStatus(world, world.Student.ID, identity.StatusSuspended)
	assertRefused(t, err, refusal.ErrNotFound)
}

func TestAStudentCannotActOnPeople(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()

	_, err := signOut(world, &world.Student, world.Owner.ID)
	assertRefused(t, err, refusal.ErrNotAllowed)

	_, err = remove(world, &world.Student, world.Owner.ID)
	assertRefused(t, err, refusal.ErrNotAllowed)

	_, err = people.NewSetPersonStatus(world.Database, world.Authorizer).Execute(t.Context(),
		&people.SetPersonStatusInput{
			Viewer: fakes.Viewer(&world.Student), PersonID: world.Owner.ID, Status: identity.StatusSuspended,
		})
	assertRefused(t, err, refusal.ErrNotAllowed)

	assert.Zero(t, world.Database.Transactions)
	assert.Contains(t, world.Authorizer.Asked, fakes.Question{Action: access.ActionManagePeople, On: access.App{}})
}

func TestSearchHasNoControlCharacters(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()

	_, err := list(world, &people.ListPeopleInput{First: 10, Search: "ta\x00ra"})

	var refused refusal.InputError

	require.ErrorAs(t, err, &refused)
	assert.Equal(t, []refusal.Field{{Field: "search", Rule: refusal.RuleFormat}}, refused.Fields)
}
