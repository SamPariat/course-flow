package materials_test

import (
	"context"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/app/fakes"
	"github.com/SamPariat/course-flow/apps/api/internal/app/materials"
	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/material"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

type fixture struct{ world *fakes.World }

// readerViewer tells the two viewers of newFixture apart.
type readerViewer = access.Viewer

// newFixture has an editor of the maths course, who is the student of the world, and a student of it.
func newFixture() (*fixture, access.Viewer, readerViewer) {
	school := &fixture{world: fakes.NewWorld()}
	editor := school.world.Student
	school.world.MakeEditor(&editor, "maths", access.CourseGrant{Material: true})
	reader := school.world.AddPerson(3, "uma@example.com", "student")
	school.world.Assign(&reader, "maths")

	return school, school.world.Viewer(&editor), school.world.Viewer(&reader)
}

// grant gives a viewer switches in the maths course, without reading the viewer anew.
func (school *fixture) grant(viewer access.Viewer, grant access.CourseGrant) {
	school.world.MakeEditor(&identity.Person{ID: viewer.ID}, "maths", grant)
}

func (school *fixture) add(viewer access.Viewer, title string) (materials.View, error) {
	return materials.NewAddMaterial(school.world.Database, school.world.Authorizer, school.world.Clock).
		Execute(context.Background(), &materials.AddMaterialInput{
			Viewer: viewer, CourseID: "maths", Kind: material.KindNote, Title: title, Markdown: new("# " + title),
		})
}

func (school *fixture) note(t *testing.T, viewer access.Viewer, title string) uuid.UUID {
	t.Helper()

	added, err := school.add(viewer, title)
	require.NoError(t, err)

	return added.Material.ID
}

func (school *fixture) update(in *materials.UpdateMaterialInput) (materials.View, error) {
	return materials.NewUpdateMaterial(school.world.Database, school.world.Authorizer, school.world.Clock).
		Execute(context.Background(), in)
}

func (school *fixture) publish(viewer access.Viewer, id uuid.UUID, published bool) error {
	_, err := materials.NewSetMaterialPublished(school.world.Database, school.world.Authorizer, school.world.Clock).
		Execute(context.Background(),
			&materials.SetMaterialPublishedInput{Viewer: viewer, ID: id, Published: published})

	return err
}

func (school *fixture) move(viewer access.Viewer, id uuid.UUID, direction material.Direction) error {
	_, err := materials.NewMoveMaterial(school.world.Database, school.world.Authorizer, school.world.Clock).
		Execute(context.Background(),
			&materials.MoveMaterialInput{Viewer: viewer, ID: id, Direction: direction})

	return err
}

func (school *fixture) remove(viewer access.Viewer, id uuid.UUID) error {
	_, err := materials.NewDeleteMaterial(school.world.Database, school.world.Authorizer, school.world.Clock).
		Execute(context.Background(), materials.DeleteMaterialInput{Viewer: viewer, ID: id})

	return err
}

func (school *fixture) restore(viewer access.Viewer, id uuid.UUID) (materials.View, error) {
	return materials.NewRestoreMaterial(school.world.Database, school.world.Authorizer, school.world.Clock).
		Execute(context.Background(), materials.RestoreMaterialInput{Viewer: viewer, ID: id})
}

func (school *fixture) list(viewer access.Viewer, deleted bool) ([]materials.View, error) {
	return materials.NewListCourseMaterial(school.world.Database, school.world.Authorizer, school.world.Clock).
		Execute(context.Background(),
			&materials.ListCourseMaterialInput{Viewer: viewer, CourseID: "maths", Deleted: deleted})
}

func (school *fixture) library(viewer access.Viewer) ([]materials.InLibrary, error) {
	return materials.NewListLibrary(school.world.Database, school.world.Authorizer).
		Execute(context.Background(), materials.ListLibraryInput{Viewer: viewer})
}

func (school *fixture) one(viewer access.Viewer, id uuid.UUID) (materials.InLibrary, error) {
	return materials.NewReadLibraryMaterial(school.world.Database, school.world.Authorizer).
		Execute(context.Background(), materials.ReadLibraryMaterialInput{Viewer: viewer, ID: id})
}

func (school *fixture) mark(viewer access.Viewer, id uuid.UUID, status material.Status) (materials.InLibrary, error) {
	return materials.NewSetMaterialStatus(school.world.Database, school.world.Authorizer, school.world.Clock).
		Execute(context.Background(),
			&materials.SetMaterialStatusInput{Viewer: viewer, ID: id, Status: status})
}

func titles(views []materials.View) []string {
	out := make([]string, 0, len(views))
	for index := range views {
		out = append(out, views[index].Material.Title)
	}

	return out
}

func (school *fixture) actions() []string {
	out := make([]string, 0, len(school.world.Database.State.Audit))
	for _, line := range school.world.Database.State.Audit {
		out = append(out, line.Entry.Action)
	}

	return out
}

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

func TestANoteStartsAsADraftAtTheEnd(t *testing.T) {
	t.Parallel()

	school, editor, reader := newFixture()

	first := school.note(t, editor, "One")
	added, err := school.add(editor, " Two ")
	require.NoError(t, err)

	assert.Equal(t, "Two", added.Material.Title)
	assert.Equal(t, 1, added.Material.Version)
	assert.False(t, added.Material.Published)
	assert.Equal(t, school.world.Now, added.Material.UpdatedAt)
	assert.Equal(t, "maths", added.Course.Course.ID)
	assert.True(t, added.Course.Can.EditMaterial)
	assert.Equal(t, ports.AuditEntry{
		Action: "material.add", Target: added.Material.ID.String(), Details: map[string]string{},
	}, school.world.Database.State.Audit[1].Entry)

	listed, err := school.list(editor, false)
	require.NoError(t, err)
	assert.Equal(t, []string{"One", "Two"}, titles(listed))
	assert.Empty(t, listed[0].Material.Markdown, "lists are without the texts")

	seen, err := school.library(reader)
	require.NoError(t, err)
	assert.Empty(t, seen)

	_, err = school.one(reader, first)
	assert.Equal(t, refusal.ErrNotFound, code(err))
}

func TestWhatNewMaterialIsRefusedFor(t *testing.T) {
	t.Parallel()

	school, editor, _ := newFixture()
	add := materials.NewAddMaterial(school.world.Database, school.world.Authorizer, school.world.Clock)

	_, err := add.Execute(t.Context(), &materials.AddMaterialInput{
		Viewer: editor, CourseID: "maths", Kind: material.KindPage, Title: "", Markdown: new("x"),
		URL: new("http://example.com"),
	})

	assert.Equal(t, []refusal.Field{
		{Field: "title", Rule: refusal.RuleRequired},
		{Field: "url", Rule: refusal.RuleFormat},
		{Field: "markdown", Rule: refusal.RuleUnknown},
	}, fields(t, err))
}

func TestACourseHoldsFiveHundred(t *testing.T) {
	t.Parallel()

	school, editor, _ := newFixture()

	for range material.MostInCourse - 1 {
		school.note(t, editor, "x")
	}

	deleted := school.note(t, editor, "going")
	require.NoError(t, school.remove(editor, deleted))

	// The last place is taken while the transaction waits.
	school.world.Database.Waiting["HoldMaterial"] = func(state *fakes.State) {
		state.Order["maths"] = append(state.Order["maths"], fakes.ID(1))
	}
	_, err := school.add(editor, "one more")
	assert.Equal(t, []refusal.Field{{Field: "courseId", Rule: refusal.RuleTooLong}}, fields(t, err))

	_, err = school.restore(editor, deleted)
	assert.Equal(t, []refusal.Field{{Field: "id", Rule: refusal.RuleTooLong}}, fields(t, err))
}

func TestTwoWhoEditTheSameNote(t *testing.T) {
	t.Parallel()

	school, editor, _ := newFixture()
	id := school.note(t, editor, "Paths")

	got, err := school.update(&materials.UpdateMaterialInput{
		Viewer: editor, ID: id, BaseVersion: 1, Markdown: new("mine"),
	})
	require.NoError(t, err)
	assert.Equal(t, 2, got.Material.Version)
	assert.Equal(t, "Paths", got.Material.Title)
	assert.Equal(t, "mine", got.Material.Markdown)

	_, err = school.update(&materials.UpdateMaterialInput{
		Viewer: editor, ID: id, BaseVersion: 1, Markdown: new("theirs"),
	})
	assert.Equal(t, refusal.ErrConflict, code(err))

	// Also when the other one commits while this transaction waits.
	school.world.Database.Waiting["HoldMaterial"] = func(state *fakes.State) {
		stored := state.Material[id]
		stored.Version = 3
		state.Material[id] = stored
	}
	_, err = school.update(&materials.UpdateMaterialInput{
		Viewer: editor, ID: id, BaseVersion: 2, Markdown: new("theirs"),
	})
	assert.Equal(t, refusal.ErrConflict, code(err))
	assert.Equal(t, "mine", school.world.Database.State.Material[id].Markdown)
}

func TestAnotherKindOfLinkIsAnotherVersion(t *testing.T) {
	t.Parallel()

	school, editor, _ := newFixture()
	added, err := materials.NewAddMaterial(school.world.Database, school.world.Authorizer, school.world.Clock).
		Execute(t.Context(), &materials.AddMaterialInput{
			Viewer: editor, CourseID: "maths", Kind: material.KindPage, Title: "A", URL: new("https://example.com"),
		})
	require.NoError(t, err)

	kind := material.KindPDF
	got, err := school.update(&materials.UpdateMaterialInput{
		Viewer: editor, ID: added.Material.ID, BaseVersion: 1, Kind: &kind,
	})
	require.NoError(t, err)
	assert.Equal(t, material.KindPDF, got.Material.Kind)
	assert.Equal(t, 2, got.Material.Version)

	_, err = school.update(&materials.UpdateMaterialInput{
		Viewer: editor, ID: added.Material.ID, BaseVersion: 1, Kind: &kind,
	})
	assert.Equal(t, refusal.ErrConflict, code(err), "nobody overwrites it without a word")

	note := material.KindNote
	_, err = school.update(&materials.UpdateMaterialInput{
		Viewer: editor, ID: added.Material.ID, BaseVersion: 2, Kind: &note,
	})
	assert.Equal(t, []refusal.Field{{Field: "kind", Rule: refusal.RuleFormat}}, fields(t, err))
}

func TestPublishingShowsItToStudentsWhoKeepTheirOwnProgress(t *testing.T) {
	t.Parallel()

	school, editor, reader := newFixture()
	id := school.note(t, editor, "Paths")
	require.NoError(t, school.publish(editor, id, true))

	seen, err := school.library(reader)
	require.NoError(t, err)
	require.Len(t, seen, 1)
	assert.Equal(t, material.StatusNotStarted, seen[0].Status)
	assert.Empty(t, seen[0].Material.Markdown)
	assert.Equal(t, "maths", seen[0].Course.Course.ID)
	assert.Equal(t, "maths", seen[0].Course.Subject.ID)

	read, err := school.one(reader, id)
	require.NoError(t, err)
	assert.Equal(t, "# Paths", read.Material.Markdown)

	marked, err := school.mark(reader, id, material.StatusCompleted)
	require.NoError(t, err)
	assert.Equal(t, material.StatusCompleted, marked.Status)

	_, err = school.mark(reader, id, "half")
	assert.Equal(t, []refusal.Field{{Field: "status", Rule: refusal.RuleUnknown}}, fields(t, err))

	require.NoError(t, school.publish(editor, id, false))
	_, err = school.mark(reader, id, material.StatusInProgress)
	assert.Equal(t, refusal.ErrNotFound, code(err))

	require.NoError(t, school.publish(editor, id, true))

	read, err = school.one(reader, id)
	require.NoError(t, err)
	assert.Equal(t, material.StatusCompleted, read.Status, "progress stays")
	assert.Equal(t, []string{
		"material.add", "material.publish", "material.unpublish", "material.publish",
	}, school.actions(), "progress is not audited")
}

func TestMovingMaterial(t *testing.T) {
	t.Parallel()

	school, editor, _ := newFixture()
	school.note(t, editor, "One")
	two := school.note(t, editor, "Two")

	require.NoError(t, school.move(editor, two, material.Up))

	listed, err := school.list(editor, false)
	require.NoError(t, err)
	assert.Equal(t, []string{"Two", "One"}, titles(listed))
	assert.Equal(t, "material.move", school.actions()[2])

	assert.Equal(t, []refusal.Field{{Field: "direction", Rule: refusal.RuleUnknown}},
		fields(t, school.move(editor, two, "left")))
}

func TestDeletedMaterialCanComeBackAsADraftAtTheEnd(t *testing.T) {
	t.Parallel()

	school, editor, reader := newFixture()
	one := school.note(t, editor, "One")
	school.note(t, editor, "Two")
	require.NoError(t, school.publish(editor, one, true))

	require.NoError(t, school.remove(editor, one))

	seen, err := school.library(reader)
	require.NoError(t, err)
	assert.Empty(t, seen)

	deleted, err := school.list(editor, true)
	require.NoError(t, err)
	assert.Equal(t, []string{"One"}, titles(deleted))
	assert.Equal(t, school.world.Now, *deleted[0].Material.DeletedAt)

	// What is deleted is not changed or deleted again.
	assert.Equal(t, refusal.ErrNotFound, code(school.remove(editor, one)))
	assert.Equal(t, refusal.ErrNotFound, code(school.publish(editor, one, true)))

	got, err := school.restore(editor, one)
	require.NoError(t, err)
	assert.False(t, got.Material.Published)
	assert.Nil(t, got.Material.DeletedAt)

	listed, err := school.list(editor, false)
	require.NoError(t, err)
	assert.Equal(t, []string{"Two", "One"}, titles(listed))

	_, err = school.restore(editor, one)
	assert.Equal(t, refusal.ErrNotFound, code(err))
}

func TestOldDeletedMaterialIsPurged(t *testing.T) {
	t.Parallel()

	for name, opens := range map[string]func(*testing.T, *fixture, access.Viewer){
		"the deleted list": func(t *testing.T, school *fixture, editor access.Viewer) {
			t.Helper()

			listed, err := school.list(editor, true)
			require.NoError(t, err)
			assert.Empty(t, listed)
		},
		"deleting something": func(t *testing.T, school *fixture, editor access.Viewer) {
			t.Helper()

			require.NoError(t, school.remove(editor, school.note(t, editor, "next")))
		},
	} {
		school, editor, _ := newFixture()
		old := school.note(t, editor, "old")
		require.NoError(t, school.remove(editor, old))

		school.world.Now = school.world.Now.Add(material.KeepDeleted + time.Second)

		_, err := school.restore(editor, old)
		assert.Equal(t, refusal.ErrNotFound, code(err), name)

		opens(t, school, editor)
		assert.NotContains(t, school.world.Database.State.Material, old, name)
	}
}

// changes tries every change to one material, and adding and listing, and returns what each said.
func changes(school *fixture, viewer access.Viewer, id uuid.UUID) map[string]error {
	out := map[string]error{}
	_, out["add"] = school.add(viewer, strings.Repeat("x", 3))
	_, out["list"] = school.list(viewer, false)
	_, out["deleted"] = school.list(viewer, true)
	_, out["update"] = school.update(&materials.UpdateMaterialInput{Viewer: viewer, ID: id, BaseVersion: 1})
	out["publish"] = school.publish(viewer, id, false)
	out["move"] = school.move(viewer, id, material.Up)
	out["delete"] = school.remove(viewer, id)
	_, out["restore"] = school.restore(viewer, id)

	return out
}

func TestWhoMayChangeMaterial(t *testing.T) {
	t.Parallel()

	school, editor, reader := newFixture()
	draft := school.note(t, editor, "Draft")
	shown := school.note(t, editor, "Shown")
	require.NoError(t, school.publish(editor, shown, true))

	stranger := school.world.AddPerson(4, "vik@example.com", "student")

	for name, err := range changes(school, school.world.Viewer(&stranger), shown) {
		assert.Equal(t, refusal.ErrNotFound, code(err), "stranger %s", name)
	}

	for name, err := range changes(school, reader, shown) {
		assert.Equal(t, refusal.ErrNotAllowed, code(err), "student %s", name)
	}

	// A draft is nothing to a student, whatever the database hands out.
	school.grant(reader, access.CourseGrant{Tests: true})
	assert.Equal(t, refusal.ErrNotFound, code(school.remove(reader, draft)))

	school.grant(reader, access.CourseGrant{Material: true})
	// The database would show it now, and the rules still do not.
	assert.Equal(t, refusal.ErrNotFound, code(school.remove(reader, draft)))
	assert.Equal(t, refusal.ErrNotAllowed, code(school.remove(reader, shown)))
}

func (school *fixture) item(viewer access.Viewer, id uuid.UUID) (materials.View, error) {
	return materials.NewReadMaterial(school.world.Database, school.world.Authorizer, school.world.Clock).
		Execute(context.Background(), materials.ReadMaterialInput{Viewer: viewer, ID: id})
}

func TestAnEditorReadsOneMaterialWithItsText(t *testing.T) {
	t.Parallel()

	school, editor, _ := newFixture()
	id := school.note(t, editor, "Draft")

	got, err := school.item(editor, id)
	require.NoError(t, err)
	assert.Equal(t, "# Draft", got.Material.Markdown)
	assert.Equal(t, "maths", got.Course.Course.ID)
	assert.True(t, got.Course.Can.EditMaterial)

	require.NoError(t, school.remove(editor, id))

	school.world.Now = school.world.Now.Add(material.KeepDeleted - time.Second)
	got, err = school.item(editor, id)
	require.NoError(t, err)
	assert.Equal(t, "# Draft", got.Material.Markdown)
	assert.NotNil(t, got.Material.DeletedAt)

	school.world.Now = school.world.Now.Add(2 * time.Second)
	_, err = school.item(editor, id)
	assert.Equal(t, refusal.ErrNotFound, code(err))

	_, err = school.item(editor, uuid.New())
	assert.Equal(t, refusal.ErrNotFound, code(err))
}

func TestNobodyElseReadsOneThatWay(t *testing.T) {
	t.Parallel()

	school, editor, reader := newFixture()
	id := school.note(t, editor, "Shown")
	require.NoError(t, school.publish(editor, id, true))

	stranger := school.world.AddPerson(4, "vik@example.com", "student")

	for name, viewer := range map[string]access.Viewer{
		"a student":  reader,
		"a stranger": school.world.Viewer(&stranger),
	} {
		_, err := school.item(viewer, id)
		assert.Equal(t, refusal.ErrNotFound, code(err), name)
	}

	// The database would hand it to them, and the rules still do not.
	school.grant(reader, access.CourseGrant{Material: true})
	_, err := school.item(reader, id)
	assert.Equal(t, refusal.ErrNotFound, code(err))
}

func TestNothingIsWrittenDownWhenNothingChanges(t *testing.T) {
	t.Parallel()

	school, editor, _ := newFixture()
	first := school.note(t, editor, "One")
	last := school.note(t, editor, "Two")
	before := school.world.Database.State.Material[first]
	school.world.Now = school.world.Now.Add(time.Hour)

	got, err := school.update(&materials.UpdateMaterialInput{
		Viewer: editor, ID: first, BaseVersion: 1, Title: new(" One "), Markdown: new("# One"),
	})
	require.NoError(t, err)
	assert.Equal(t, 1, got.Material.Version)

	require.NoError(t, school.move(editor, first, material.Up))
	require.NoError(t, school.move(editor, last, material.Down))
	require.NoError(t, school.publish(editor, first, false))

	assert.Equal(t, []string{"material.add", "material.add"}, school.actions())
	assert.Equal(t, before, school.world.Database.State.Material[first])

	require.NoError(t, school.publish(editor, first, true))
	require.NoError(t, school.publish(editor, first, true))
	assert.Equal(t, []string{"material.add", "material.add", "material.publish"}, school.actions())
}

func TestMaterialOfACourseWithoutItsSubjectIsLeftOutOfTheLibrary(t *testing.T) {
	t.Parallel()

	school, editor, reader := newFixture()
	id := school.note(t, editor, "Paths")
	require.NoError(t, school.publish(editor, id, true))

	// The course moved between the two statements that read the courses and the subjects.
	for index := range school.world.Database.State.Courses {
		school.world.Database.State.Courses[index].SubjectID = "not-read"
	}

	seen, err := school.library(reader)
	require.NoError(t, err)
	assert.Empty(t, seen)
}
