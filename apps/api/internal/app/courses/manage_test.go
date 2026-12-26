// cspell:words ऑपरेटिंग

package courses_test

// cspell:words elevenchars

import (
	"context"
	"strings"
	"testing"
	"uuid"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/app/courses"
	"github.com/SamPariat/course-flow/apps/api/internal/app/fakes"
	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
	"github.com/SamPariat/course-flow/apps/api/internal/app/view"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

func code(err error) refusal.Error {
	found, _ := refusal.CodeOf(err)

	return found
}

func fields(t *testing.T, err error) []refusal.Field {
	t.Helper()

	var input refusal.InputError

	require.ErrorAs(t, err, &input)

	return input.Fields
}

func create(world *fakes.World, in *courses.CreateCourseInput) (view.Course, error) {
	return courses.NewCreateCourse(world.Database, world.Authorizer).Execute(context.Background(), in)
}

func newCourse(world *fakes.World, name string) *courses.CreateCourseInput {
	return &courses.CreateCourseInput{
		Viewer: world.Viewer(&world.Owner), Name: name, Colour: "#e76624",
		NewSubject: &courses.NewSubject{Name: " Operating Systems ", Short: "OS"},
	}
}

func actions(world *fakes.World) []string {
	out := make([]string, 0, len(world.Database.State.Audit))
	for _, line := range world.Database.State.Audit {
		out = append(out, line.Entry.Action)
	}

	return out
}

func TestTheOwnerMakesACourseWithANewSubject(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()

	made, err := create(world, newCourse(world, "  Operating Systems (2026) "))
	require.NoError(t, err)

	assert.Equal(t, access.Course{
		ID: "operating_systems_2026", Name: "Operating Systems (2026)", Colour: "#e76624",
		Visibility: access.VisibilityAssigned, SubjectID: "os",
	}, made.Course)
	assert.Equal(t, "Operating Systems", made.Subject.Name)
	assert.Equal(t, 2, made.Subject.Slot, "the first colour that no subject uses")
	assert.True(t, made.Subject.CanEditSyllabus)
	assert.Equal(t, view.CoursePermissions{Manage: true, EditMaterial: true}, made.Can)
	assert.Equal(t, []string{"subject.create", "course.create"}, actions(world))
	assert.Equal(t, "os", world.Database.State.Audit[0].Entry.Target)
	assert.Equal(t, "operating_systems_2026", world.Database.State.Courses[2].ID, "at the end of the catalogue")
}

func TestIdsAreTakenUnderTheCatalogueLock(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	world.Database.Waiting["HoldCatalogue"] = func(state *fakes.State) {
		state.Courses = append(state.Courses, access.Course{ID: "maths_2", SubjectID: "maths"})
	}
	input := newCourse(world, "Maths")
	input.NewSubject, input.SubjectID = nil, new("maths")

	made, err := create(world, input)
	require.NoError(t, err)

	assert.Equal(t, "maths_3", made.Course.ID)
}

func TestANameThatGivesNoIdStillGetsOne(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	input := newCourse(world, "ऑपरेटिंग")
	input.NewSubject.Short = "ऑप"

	made, err := create(world, input)
	require.NoError(t, err)

	assert.Equal(t, "course", made.Course.ID)
	assert.Equal(t, "subject", made.Subject.ID)
}

func TestWhatANewCourseIsRefusedFor(t *testing.T) {
	t.Parallel()

	for name, one := range map[string]struct {
		change func(*courses.CreateCourseInput)
		want   []refusal.Field
	}{
		"neither subject": {
			func(in *courses.CreateCourseInput) { in.NewSubject = nil },
			[]refusal.Field{{Field: "subjectId", Rule: refusal.RuleRequired}},
		},
		"both": {
			func(in *courses.CreateCourseInput) { in.SubjectID = new("se") },
			[]refusal.Field{{Field: "subjectId", Rule: refusal.RuleTwice}},
		},
		"words": {
			func(in *courses.CreateCourseInput) {
				in.Name, in.Colour, in.Visibility = "\u202e", "red", "secret"
				in.NewSubject = &courses.NewSubject{Name: strings.Repeat("a", 81), Short: " "}
			},
			[]refusal.Field{
				{Field: "name", Rule: refusal.RuleFormat},
				{Field: "colour", Rule: refusal.RuleFormat},
				{Field: "visibility", Rule: refusal.RuleUnknown},
				{Field: "newSubject.name", Rule: refusal.RuleTooLong},
				{Field: "newSubject.short", Rule: refusal.RuleRequired},
			},
		},
	} {
		world := fakes.NewWorld()
		input := newCourse(world, "Networks")
		one.change(input)

		_, err := create(world, input)

		assert.Equal(t, one.want, fields(t, err), name)
		assert.Zero(t, world.Database.Transactions, name)
	}
}

func TestAShortCodeIsUniqueAndNothingIsHalfMade(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	input := newCourse(world, "Networks")
	input.NewSubject.Short = "se"

	_, err := create(world, input)

	assert.Equal(t, refusal.ErrConflict, code(err))
	assert.Len(t, world.Database.State.Courses, 2)
	assert.Len(t, world.Database.State.Subjects, 2)
	assert.Empty(t, world.Database.State.Audit)
}

func TestAnUnknownSubjectIsNotFound(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	input := newCourse(world, "Networks")
	input.NewSubject, input.SubjectID = nil, new("nothing")

	_, err := create(world, input)

	assert.Equal(t, refusal.ErrNotFound, code(err))
}

func TestOnlyTheOwnerManagesCourses(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	world.MakeEditor(&world.Student, "maths", access.CourseGrant{Material: true})
	editor := world.Viewer(&world.Student)
	app, rules := world.Database, world.Authorizer

	_, createErr := create(world, &courses.CreateCourseInput{Viewer: editor})
	_, subjectsErr := courses.NewListSubjects(app, rules).
		Execute(t.Context(), courses.ListSubjectsInput{Viewer: editor})
	_, renameErr := courses.NewUpdateSubject(app, rules).
		Execute(t.Context(), &courses.UpdateSubjectInput{Viewer: editor, ID: "maths", Name: "x", Short: "y"})

	for _, err := range []error{createErr, subjectsErr, renameErr} {
		assert.Equal(t, refusal.ErrNotAllowed, code(err))
	}

	// What they can see says "not allowed", and what they cannot see "not found".
	for id, want := range map[string]refusal.Error{"maths": refusal.ErrNotAllowed, "hidden": refusal.ErrNotFound} {
		_, updateErr := courses.NewUpdateCourse(app, rules).
			Execute(t.Context(), &courses.UpdateCourseInput{Viewer: editor, ID: id})
		_, studentsErr := courses.NewListCourseStudents(app, rules).
			Execute(t.Context(), &courses.ListCourseStudentsInput{Viewer: editor, CourseID: id, First: 10})
		_, editorsErr := courses.NewListCourseEditors(app, rules).
			Execute(t.Context(), courses.ListCourseEditorsInput{Viewer: editor, CourseID: id})
		_, giveErr := courses.NewGiveCourse(app, rules).Execute(t.Context(), &courses.GiveCourseInput{
			Viewer: editor, CourseID: id, PersonIDs: []uuid.UUID{world.Student.ID},
		})
		_, takeErr := courses.NewTakeCourse(app, rules).Execute(t.Context(),
			&courses.TakeCourseInput{Viewer: editor, CourseID: id, PersonID: world.Student.ID})
		_, setErr := courses.NewSetCourseEditor(app, rules).Execute(t.Context(),
			&courses.SetCourseEditorInput{Viewer: editor, CourseID: id, PersonID: world.Student.ID})

		for _, err := range []error{updateErr, studentsErr, editorsErr, giveErr, takeErr, setErr} {
			assert.Equal(t, want, code(err), id)
		}
	}

	assert.Empty(t, world.Database.State.Audit)
}

func TestACourseThatIsNotTheirsIsNotFound(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	read := courses.NewReadCourse(world.Database, world.Authorizer)

	_, err := read.Execute(t.Context(), courses.ReadCourseInput{Viewer: world.Viewer(&world.Student), ID: "maths"})
	assert.Equal(t, refusal.ErrNotFound, code(err))

	found, err := read.Execute(t.Context(), courses.ReadCourseInput{Viewer: world.Viewer(&world.Student), ID: "se"})
	require.NoError(t, err)
	assert.Equal(t, view.CoursePermissions{}, found.Can)

	// The rules are asked too, whatever the database hands out.
	world.Authorizer.Denied[access.ActionReadCourse] = true
	_, err = read.Execute(t.Context(), courses.ReadCourseInput{Viewer: world.Viewer(&world.Owner), ID: "se"})
	assert.Equal(t, refusal.ErrNotFound, code(err))
}

func TestASubjectShowsOnlyTheCoursesThatMayBeSeen(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	world.Database.State.Courses[0].SubjectID = "se"
	world.MakeEditor(&world.Student, "se", access.CourseGrant{Material: true})

	found, err := courses.NewListCourses(world.Database, world.Authorizer).
		Execute(t.Context(), courses.ListCoursesInput{Viewer: world.Viewer(&world.Student)})
	require.NoError(t, err)
	require.Len(t, found, 1)

	require.Len(t, found[0].Subject.Courses, 1)
	assert.Equal(t, "se", found[0].Subject.Courses[0].Course.ID)
	// The switch in the one they see is not enough: the other one counts as well.
	assert.False(t, found[0].Subject.CanEditSyllabus)
}

func TestAdminListsWhatOneHelpsWith(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	list := courses.NewListManagedCourses(world.Database, world.Authorizer)
	ids := func(person *identity.Person) []string {
		found, err := list.Execute(t.Context(), courses.ListManagedCoursesInput{Viewer: world.Viewer(person)})
		require.NoError(t, err)

		out := make([]string, 0, len(found))
		for index := range found {
			out = append(out, found[index].Course.ID)
		}

		return out
	}

	assert.Equal(t, []string{"maths", "se"}, ids(&world.Owner))
	assert.Empty(t, ids(&world.Student))

	world.MakeEditor(&world.Student, "maths", access.CourseGrant{Grades: true})
	assert.Equal(t, []string{"maths"}, ids(&world.Student))
}

func TestChangingACourseKeepsWhatIsLeftOut(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	update := courses.NewUpdateCourse(world.Database, world.Authorizer)
	visibility := access.VisibilityEveryone

	got, err := update.Execute(t.Context(), &courses.UpdateCourseInput{
		Viewer: world.Viewer(&world.Owner), ID: "maths", Visibility: &visibility, SubjectID: new("se"),
	})
	require.NoError(t, err)

	assert.Equal(t, access.Course{
		ID: "maths", Name: "Maths", Colour: "#111111", Visibility: access.VisibilityEveryone, SubjectID: "se",
	}, got.Course)
	assert.Len(t, got.Subject.Courses, 2)
	assert.Equal(t, []string{"course.update"}, actions(world))

	_, err = update.Execute(t.Context(), &courses.UpdateCourseInput{
		Viewer: world.Viewer(&world.Owner), ID: "maths", SubjectID: new("nothing"),
	})
	assert.Equal(t, refusal.ErrNotFound, code(err))

	_, err = update.Execute(t.Context(), &courses.UpdateCourseInput{
		Viewer: world.Viewer(&world.Owner), ID: "maths", Name: new(" "),
	})
	assert.Equal(t, []refusal.Field{{Field: "name", Rule: refusal.RuleRequired}}, fields(t, err))
}

func TestRenamingASubject(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	rename := courses.NewUpdateSubject(world.Database, world.Authorizer)
	owner := world.Viewer(&world.Owner)

	got, err := rename.Execute(t.Context(),
		&courses.UpdateSubjectInput{Viewer: owner, ID: "se", Name: " Software Engineering ", Short: "SWE"})
	require.NoError(t, err)
	assert.Equal(t, "Software Engineering", got.Name)
	assert.Equal(t, "SWE", got.Short)
	assert.Equal(t, 1, got.Slot)
	assert.Equal(t, []string{"subject.update"}, actions(world))

	_, err = rename.Execute(t.Context(),
		&courses.UpdateSubjectInput{Viewer: owner, ID: "se", Name: "Software", Short: "ma"})
	assert.Equal(t, refusal.ErrConflict, code(err))

	_, err = rename.Execute(t.Context(),
		&courses.UpdateSubjectInput{Viewer: owner, ID: "no", Name: "Software", Short: "x"})
	assert.Equal(t, refusal.ErrNotFound, code(err))

	_, err = rename.Execute(t.Context(),
		&courses.UpdateSubjectInput{Viewer: owner, ID: "se", Name: "Software", Short: "elevenchars"})
	assert.Equal(t, []refusal.Field{{Field: "short", Rule: refusal.RuleTooLong}}, fields(t, err))
}

func TestGivingAndTakingACourse(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	give := courses.NewGiveCourse(world.Database, world.Authorizer)
	owner := world.Viewer(&world.Owner)
	other := world.AddPerson(3, "uma@example.com", identity.RoleStudent)

	// All or none.
	_, err := give.Execute(t.Context(), &courses.GiveCourseInput{
		Viewer: owner, CourseID: "maths", PersonIDs: []uuid.UUID{world.Student.ID, fakes.ID(99)},
	})
	assert.Equal(t, refusal.ErrNotFound, code(err))
	assert.Empty(t, world.Database.State.People[world.Student.ID].CourseIDs)
	assert.Empty(t, world.Database.State.Audit)

	_, err = give.Execute(t.Context(), &courses.GiveCourseInput{
		Viewer: owner, CourseID: "maths", PersonIDs: []uuid.UUID{other.ID, world.Student.ID, other.ID},
	})
	require.NoError(t, err)
	assert.Equal(t, []string{"course.give", "course.give"}, actions(world))
	assert.Equal(t, ports.AuditEntry{
		Action: "course.give", Target: "maths", Details: map[string]string{"person": world.Student.ID.String()},
	}, world.Database.State.Audit[0].Entry)

	page, err := courses.NewListCourseStudents(world.Database, world.Authorizer).Execute(t.Context(),
		&courses.ListCourseStudentsInput{Viewer: owner, CourseID: "maths", First: 1})
	require.NoError(t, err)
	assert.Equal(t, 2, page.Total)
	require.Len(t, page.People, 1)
	assert.Equal(t, other.ID, page.People[0].ID, "newest first")
	assert.NotEmpty(t, page.EndCursor)

	_, err = courses.NewTakeCourse(world.Database, world.Authorizer).Execute(t.Context(),
		&courses.TakeCourseInput{Viewer: owner, CourseID: "maths", PersonID: other.ID})
	require.NoError(t, err)
	assert.Empty(t, world.Database.State.People[other.ID].CourseIDs)
	assert.Equal(t, "course.take", world.Database.State.Audit[2].Entry.Action)
}

func TestHowManyCanBeGivenAtOnce(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	give := courses.NewGiveCourse(world.Database, world.Authorizer)

	for count, want := range map[int]string{0: refusal.RuleRequired, 501: refusal.RuleTooLong} {
		_, err := give.Execute(t.Context(), &courses.GiveCourseInput{
			Viewer: world.Viewer(&world.Owner), CourseID: "maths", PersonIDs: make([]uuid.UUID, count),
		})
		assert.Equal(t, []refusal.Field{{Field: "personIds", Rule: want}}, fields(t, err))
	}
}

func TestSettingAnEditor(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	set := courses.NewSetCourseEditor(world.Database, world.Authorizer)
	owner := world.Viewer(&world.Owner)
	in := &courses.SetCourseEditorInput{
		Viewer: owner, CourseID: "maths", PersonID: world.Student.ID, Material: true,
	}

	_, err := set.Execute(t.Context(), in)
	require.NoError(t, err)

	editors, err := courses.NewListCourseEditors(world.Database, world.Authorizer).
		Execute(t.Context(), courses.ListCourseEditorsInput{Viewer: owner, CourseID: "maths"})
	require.NoError(t, err)
	require.Len(t, editors, 1)
	assert.Equal(t, access.CourseGrant{Material: true}, editors[0].Grant)
	assert.Equal(t, map[string]string{
		"person": world.Student.ID.String(), "material": "true", "tests": "false", "grades": "false",
	}, world.Database.State.Audit[0].Entry.Details)

	in.Material = false
	_, err = set.Execute(t.Context(), in)
	require.NoError(t, err)
	assert.Empty(t, world.Database.State.Editors["maths"])

	in.PersonID, in.Material = world.Owner.ID, true
	_, err = set.Execute(t.Context(), in)
	assert.Equal(t, refusal.ErrConflict, code(err))

	in.PersonID = fakes.ID(99)
	_, err = set.Execute(t.Context(), in)
	assert.Equal(t, refusal.ErrNotFound, code(err))
}

func TestACourseHasAtMostAHundredEditors(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	set := courses.NewSetCourseEditor(world.Database, world.Authorizer)
	owner := world.Viewer(&world.Owner)

	// The hundredth arrives while the transaction waits.
	for number := range byte(99) {
		person := world.AddPerson(number+10, string(rune('a'+number%26))+uuid.New().String()+"@example.com",
			identity.RoleStudent)
		world.MakeEditor(&person, "maths", access.CourseGrant{Tests: true})
	}

	last := world.AddPerson(200, "last@example.com", identity.RoleStudent)
	world.Database.Waiting["HoldCatalogue"] = func(state *fakes.State) {
		state.Editors["maths"][last.ID] = access.CourseGrant{Tests: true}
	}
	in := &courses.SetCourseEditorInput{Viewer: owner, CourseID: "maths", PersonID: world.Student.ID, Tests: true}

	_, err := set.Execute(t.Context(), in)
	assert.Equal(t, []refusal.Field{{Field: "personId", Rule: refusal.RuleTooLong}}, fields(t, err))

	// Somebody who is one already can still be changed.
	in.PersonID, in.Grades = last.ID, true
	_, err = set.Execute(t.Context(), in)
	require.NoError(t, err)
}

// The store gives an empty list as nil, and the contract promises a list.
func TestListsWithNothingInThemAreNotNone(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	owner := world.Viewer(&world.Owner)

	editors, err := courses.NewListCourseEditors(world.Database, world.Authorizer).
		Execute(t.Context(), courses.ListCourseEditorsInput{Viewer: owner, CourseID: "maths"})
	require.NoError(t, err)
	assert.NotNil(t, editors)

	students, err := courses.NewListCourseStudents(world.Database, world.Authorizer).Execute(t.Context(),
		&courses.ListCourseStudentsInput{Viewer: owner, CourseID: "se", Search: "nobody", First: 10, After: ""})
	require.NoError(t, err)
	assert.NotNil(t, students.People)
}

func TestNothingIsWrittenDownWhenNothingChanges(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	owner := world.Viewer(&world.Owner)
	student := world.Student.ID
	other := world.AddPerson(3, "uma@example.com", identity.RoleStudent).ID
	give := courses.NewGiveCourse(world.Database, world.Authorizer)
	take := courses.NewTakeCourse(world.Database, world.Authorizer)
	update := courses.NewUpdateCourse(world.Database, world.Authorizer)

	_, err := take.Execute(t.Context(), &courses.TakeCourseInput{Viewer: owner, CourseID: "maths", PersonID: student})
	require.NoError(t, err)
	_, err = take.Execute(t.Context(), &courses.TakeCourseInput{Viewer: owner, CourseID: "maths", PersonID: uuid.New()})
	require.NoError(t, err)
	_, err = update.Execute(t.Context(), &courses.UpdateCourseInput{Viewer: owner, ID: "maths"})
	require.NoError(t, err)
	_, err = update.Execute(t.Context(), &courses.UpdateCourseInput{Viewer: owner, ID: "maths", Name: new(" Maths ")})
	require.NoError(t, err)
	assert.Empty(t, actions(world))

	_, err = give.Execute(t.Context(),
		&courses.GiveCourseInput{Viewer: owner, CourseID: "maths", PersonIDs: []uuid.UUID{student}})
	require.NoError(t, err)

	// Only the one who did not have it is written down.
	_, err = give.Execute(t.Context(),
		&courses.GiveCourseInput{Viewer: owner, CourseID: "maths", PersonIDs: []uuid.UUID{student, other}})
	require.NoError(t, err)
	_, err = give.Execute(t.Context(),
		&courses.GiveCourseInput{Viewer: owner, CourseID: "maths", PersonIDs: []uuid.UUID{other, student}})
	require.NoError(t, err)
	assert.Equal(t, []string{"course.give", "course.give"}, actions(world))
}

// Courses and subjects are read one after the other, so a course can be moved to a new subject in between.
func TestACourseWithoutItsSubjectIsLeftOutOfTheList(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	before := len(world.Database.State.Courses)
	world.Database.State.Courses[0].SubjectID = "not-read"

	found, err := courses.NewListCourses(world.Database, world.Authorizer).
		Execute(t.Context(), courses.ListCoursesInput{Viewer: world.Viewer(&world.Owner)})

	require.NoError(t, err)
	assert.Len(t, found, before-1)
}
