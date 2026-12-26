package syllabuses_test

import (
	"context"
	"errors"
	"strconv"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/app/fakes"
	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
	"github.com/SamPariat/course-flow/apps/api/internal/app/syllabuses"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/syllabus"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

const subject = "maths"

// fixture is a world with the syllabus use cases.
type fixture struct {
	world    *fakes.World
	received fakes.Received
	made     int
}

func newFixture() *fixture {
	return &fixture{world: fakes.NewWorld(), received: fakes.Received{{
		ID: "maths-doc", SubjectID: subject, ReceivedOn: "2026-12-19", Format: syllabus.FormatPDF,
		Source: syllabus.Source{
			Kind: syllabus.KindReceived, Label: "The maths document", Code: "M1", RawText: "Unit 1",
			Readings: []string{"A book"},
		},
		Units: []syllabus.Unit{{ID: "m-u1", Label: "Unit 1", Topics: []syllabus.Topic{
			{ID: "m-u1-t1", Title: "Sets"}, {ID: "m-u1-t2", Title: "Relations"},
		}}},
	}}}
}

func (school *fixture) newID(prefix string) string {
	school.made++

	return prefix + strconv.Itoa(school.made)
}

func (school *fixture) owner() access.Viewer { return school.world.Viewer(&school.world.Owner) }

func (school *fixture) read(viewer access.Viewer) (*syllabuses.View, error) {
	return syllabuses.NewReadSyllabus(school.world.Database, school.world.Authorizer).
		Execute(context.Background(), syllabuses.ReadSyllabusInput{Viewer: viewer, SubjectID: subject})
}

func (school *fixture) importing(in *syllabuses.ImportSyllabusInput) (syllabuses.View, error) {
	if in.Viewer.ID == uuid.Nil() {
		in.Viewer = school.owner()
	}

	if in.SubjectID == "" {
		in.SubjectID = subject
	}

	world := school.world

	return syllabuses.NewImportSyllabus(world.Database, world.Authorizer, school.received, school.newID, world.Clock).
		Execute(context.Background(), in)
}

func (school *fixture) paste(base int, text string) (syllabuses.View, error) {
	return school.importing(&syllabuses.ImportSyllabusInput{BaseVersion: base, Text: &text})
}

func (school *fixture) change(base int, change *syllabus.Change) (syllabuses.View, error) {
	world := school.world

	return syllabuses.NewChangeSyllabus(world.Database, world.Authorizer, school.newID, world.Clock).
		Execute(context.Background(), &syllabuses.ChangeSyllabusInput{
			Viewer: school.owner(), SubjectID: subject, BaseVersion: base, Change: *change,
		})
}

func (school *fixture) remove(base int) error {
	_, err := syllabuses.NewRemoveSyllabus(school.world.Database, school.world.Authorizer, school.world.Clock).
		Execute(context.Background(),
			&syllabuses.RemoveSyllabusInput{Viewer: school.owner(), SubjectID: subject, BaseVersion: base})

	return err
}

func (school *fixture) merge(base int) (syllabuses.View, error) {
	return syllabuses.NewMergeRepeatedTopics(school.world.Database, school.world.Authorizer, school.world.Clock).
		Execute(context.Background(),
			&syllabuses.MergeRepeatedTopicsInput{Viewer: school.owner(), SubjectID: subject, BaseVersion: base})
}

func (school *fixture) undo(base int) (syllabuses.View, error) {
	return syllabuses.NewUndoMerge(school.world.Database, school.world.Authorizer, school.world.Clock).
		Execute(context.Background(),
			&syllabuses.UndoMergeInput{Viewer: school.owner(), SubjectID: subject, BaseVersion: base})
}

func (school *fixture) lastAudit(t *testing.T) ports.AuditEntry {
	t.Helper()

	log := school.world.Database.State.Audit
	require.NotEmpty(t, log)

	return log[len(log)-1].Entry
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

func ids(view *syllabuses.View) []string {
	out := []string{}

	for _, unit := range view.Syllabus.Units {
		for _, topic := range unit.Topics {
			out = append(out, topic.ID)
		}
	}

	return out
}

func TestASubjectStartsWithoutASyllabus(t *testing.T) {
	t.Parallel()

	found, err := newFixture().read(newFixture().owner())

	require.NoError(t, err)
	assert.Nil(t, found)
}

func TestAReceivedDocumentKeepsItsIdsTheFirstTime(t *testing.T) {
	t.Parallel()

	school := newFixture()
	doc := "maths-doc"

	got, err := school.importing(&syllabuses.ImportSyllabusInput{ReceivedID: &doc})
	require.NoError(t, err)

	assert.Equal(t, []string{"m-u1-t1", "m-u1-t2"}, ids(&got))
	assert.Equal(t, 1, got.Syllabus.Version)
	assert.Equal(t, syllabus.Source{
		Kind: syllabus.KindReceived, Label: "The maths document", Code: "M1", RawText: "Unit 1",
		Readings: []string{"A book"}, ImportedAt: school.world.Now,
	}, got.Syllabus.Source)
	assert.False(t, got.Syllabus.Edited)
	assert.Equal(t, "maths", got.Subject.ID)
	assert.Equal(t, ports.AuditEntry{
		Action: "syllabus.import", Target: subject, Details: map[string]string{"kind": "received"},
	}, school.lastAudit(t))

	unknown := "other"
	_, err = school.importing(&syllabuses.ImportSyllabusInput{BaseVersion: 1, ReceivedID: &unknown})
	assert.Equal(t, refusal.ErrNotFound, code(err))
}

func TestLaterAReceivedDocumentIsMatchedLikeAnyOtherText(t *testing.T) {
	t.Parallel()

	school := newFixture()
	// The ids of the document are taken by other things by now.
	_, err := school.paste(0, "Unit 1\nRelations\nOther")
	require.NoError(t, err)

	school.world.Database.State.Syllabi[subject].Units[0].Topics[1].ID = "m-u1-t1"
	doc := "maths-doc"

	got, err := school.importing(&syllabuses.ImportSyllabusInput{BaseVersion: 1, ReceivedID: &doc})
	require.NoError(t, err)

	found := ids(&got)
	assert.NotEqual(t, "m-u1-t1", found[0], "Sets must not take what is Other's")
	assert.Equal(t, "t-2", found[1], "Relations keeps its id")
}

func TestPastingATextAndReplacingIt(t *testing.T) {
	t.Parallel()

	school := newFixture()

	first, err := school.paste(0, "Unit 1\n1.1 Sets\n1.2 Graphs")
	require.NoError(t, err)
	assert.Equal(t, syllabus.KindPasted, first.Syllabus.Source.Kind)
	assert.Empty(t, first.Syllabus.Source.Label)
	assert.Equal(t, "Unit 1\n1.1 Sets\n1.2 Graphs", first.Syllabus.Source.RawText)

	second, err := school.paste(1, "Unit 1\nGraphs\nLogic")
	require.NoError(t, err)
	assert.Equal(t, 2, second.Syllabus.Version)
	assert.Equal(t, ids(&first)[1], ids(&second)[0])
	assert.Equal(t, first.Syllabus.Units[0].ID, second.Syllabus.Units[0].ID)

	// Sets comes back: what students wrote about it is there again.
	third, err := school.paste(2, "Unit 1\nSets")
	require.NoError(t, err)
	assert.Equal(t, ids(&first)[0], ids(&third)[0])
}

func TestWhereATextCameFrom(t *testing.T) {
	t.Parallel()

	for want, in := range map[syllabus.Kind]syllabuses.ImportSyllabusInput{
		syllabus.KindFile: {FileName: new("a.txt"), Text: new("Unit 1\nSets")},
		syllabus.KindJSON: {FileName: new("a.json"), Text: new(`[{"topics":["Sets"]}]`)},
	} {
		in.Label = new(" Mine ")
		got, err := newFixture().importing(&in)

		require.NoError(t, err)
		assert.Equal(t, want, got.Syllabus.Source.Kind)
		assert.Equal(t, "Mine", got.Syllabus.Source.Label)
		assert.Equal(t, *in.FileName, got.Syllabus.Source.FileName)
	}
}

func TestWhatAnImportIsRefusedFor(t *testing.T) {
	t.Parallel()

	long := strings.Repeat("a", 200_001)
	tooMany := "Unit 1\n" + strings.Repeat("a\n", syllabus.MostTopics+1)

	for name, one := range map[string]struct {
		in    syllabuses.ImportSyllabusInput
		field string
		rule  string
	}{
		"neither": {syllabuses.ImportSyllabusInput{}, "text", refusal.RuleRequired},
		"both": {
			syllabuses.ImportSyllabusInput{Text: new("a"), ReceivedID: new("maths-doc")}, "text", refusal.RuleTwice,
		},
		"empty":    {syllabuses.ImportSyllabusInput{Text: new("")}, "text", refusal.RuleRequired},
		"long":     {syllabuses.ImportSyllabusInput{Text: &long}, "text", refusal.RuleTooLong},
		"zero":     {syllabuses.ImportSyllabusInput{Text: new("a\x00")}, "text", refusal.RuleFormat},
		"no units": {syllabuses.ImportSyllabusInput{Text: new("{}")}, "text", refusal.RuleFormat},
		"too many": {syllabuses.ImportSyllabusInput{Text: &tooMany}, "text", refusal.RuleTooLong},
		"mode": {
			syllabuses.ImportSyllabusInput{Text: new("a"), Mode: "poem"}, "mode", refusal.RuleUnknown,
		},
		"label": {
			syllabuses.ImportSyllabusInput{Text: new("a"), Label: new(" ")}, "label", refusal.RuleRequired,
		},
		"file name": {
			syllabuses.ImportSyllabusInput{Text: new("a"), FileName: new(strings.Repeat("a", 256))},
			"fileName", refusal.RuleTooLong,
		},
		"base": {syllabuses.ImportSyllabusInput{Text: new("a"), BaseVersion: -1}, "baseVersion", refusal.RuleTooFew},
	} {
		school := newFixture()
		_, err := school.importing(&one.in)

		assert.Equal(t, []refusal.Field{{Field: one.field, Rule: one.rule}}, fields(t, err), name)
		assert.Empty(t, school.world.Database.State.Syllabi, name)
	}
}

func TestEveryChangeIsRefusedWhenSomebodyElseWasFirst(t *testing.T) {
	t.Parallel()

	school := newFixture()
	_, err := school.paste(0, "Unit 1\nSets")
	require.NoError(t, err)

	// The other one commits while this transaction waits for the syllabus.
	other := func(state *fakes.State) {
		stored := state.Syllabi[subject]
		stored.Version = 2
		state.Syllabi[subject] = stored
		state.Versions[subject] = 2
	}
	add := syllabus.Change{AddUnit: &syllabus.AddUnit{Label: "Unit 2"}}

	for name, try := range map[string]func() error{
		"import": func() error {
			_, failed := school.paste(1, "Unit 1\nMine")

			return failed
		},
		"change": func() error {
			_, failed := school.change(1, &add)

			return failed
		},
		"remove": func() error { return school.remove(1) },
		"merge": func() error {
			_, failed := school.merge(1)

			return failed
		},
		"undo": func() error {
			_, failed := school.undo(1)

			return failed
		},
	} {
		stored := school.world.Database.State.Syllabi[subject]
		stored.Version = 1
		school.world.Database.State.Syllabi[subject] = stored
		school.world.Database.State.Versions[subject] = 1
		school.world.Database.Waiting["HoldSyllabus"] = other

		assert.Equal(t, refusal.ErrConflict, code(try()), name)
		assert.Equal(t, "Sets", school.world.Database.State.Syllabi[subject].Units[0].Topics[0].Title, name)
	}
}

func TestTheVersionGoesOnOverARemoval(t *testing.T) {
	t.Parallel()

	school := newFixture()
	first, err := school.paste(0, "Unit 1\nSets")
	require.NoError(t, err)

	require.NoError(t, school.remove(1))
	assert.Equal(t, "syllabus.remove", school.lastAudit(t).Action)

	found, err := school.read(school.owner())
	require.NoError(t, err)
	assert.Nil(t, found)

	_, err = school.paste(1, "Unit 1\nSets")
	assert.Equal(t, refusal.ErrConflict, code(err), "there is none, so the version is 0")

	again, err := school.paste(0, "Unit 1\nSets")
	require.NoError(t, err)
	assert.Equal(t, 2, again.Syllabus.Version)
	assert.Equal(t, ids(&first), ids(&again))
}

func TestChangingByHand(t *testing.T) {
	t.Parallel()

	school := newFixture()

	made, err := school.change(0, &syllabus.Change{AddUnit: &syllabus.AddUnit{Label: "Unit 1"}})
	require.NoError(t, err)
	assert.Equal(t, syllabus.KindManual, made.Syllabus.Source.Kind)
	assert.Empty(t, made.Syllabus.Source.Label)
	assert.False(t, made.Syllabus.Edited, "nothing was imported")
	assert.Equal(t, ports.AuditEntry{
		Action: "syllabus.change", Target: subject, Details: map[string]string{"change": "add_unit"},
	}, school.lastAudit(t))

	_, err = school.paste(1, "Unit 1\nSets")
	require.NoError(t, err)

	edited, err := school.change(2, &syllabus.Change{AddTopic: &syllabus.AddTopic{
		UnitID: made.Syllabus.Units[0].ID, Title: "Logic",
	}})
	require.NoError(t, err)
	assert.True(t, edited.Syllabus.Edited)
	assert.Equal(t, 3, edited.Syllabus.Version)

	_, err = school.change(3, &syllabus.Change{DeleteTopic: new("nothing")})
	assert.Equal(t, refusal.ErrNotFound, code(err))

	_, err = school.change(3, &syllabus.Change{})
	assert.Equal(t, []refusal.Field{{Field: "change", Rule: refusal.RuleRequired}}, fields(t, err))

	_, err = school.change(3, &syllabus.Change{AddUnit: &syllabus.AddUnit{Label: " "}})
	assert.Equal(t, []refusal.Field{{Field: "change.addUnit.label", Rule: refusal.RuleRequired}}, fields(t, err))
}

func TestAChangeOverTheLimitIsRefused(t *testing.T) {
	t.Parallel()

	school := newFixture()
	_, err := school.paste(0, strings.Repeat("Unit 1\n", syllabus.MostUnits))
	require.NoError(t, err)

	_, err = school.change(1, &syllabus.Change{AddUnit: &syllabus.AddUnit{Label: "one more"}})
	assert.Equal(t, []refusal.Field{{Field: "change", Rule: refusal.RuleTooLong}}, fields(t, err))
}

func TestMergingRepeatsAndTakingItBack(t *testing.T) {
	t.Parallel()

	school := newFixture()
	first, err := school.paste(0, "Unit 1\nSets theory\nGraphs\nSets theory")
	require.NoError(t, err)
	require.Len(t, first.Repeats, 1)

	merged, err := school.merge(1)
	require.NoError(t, err)
	assert.Equal(t, ids(&first)[:2], ids(&merged))
	assert.Empty(t, merged.Repeats)
	assert.Equal(t, 2, merged.Syllabus.Version)
	assert.Equal(t, map[string]string{ids(&first)[2]: ids(&first)[0]}, school.world.Database.State.MergedInto[subject])
	assert.Equal(t, "syllabus.merge", school.lastAudit(t).Action)

	back, err := school.undo(2)
	require.NoError(t, err)
	assert.Equal(t, ids(&first), ids(&back))
	assert.Equal(t, 3, back.Syllabus.Version)
	assert.Empty(t, school.world.Database.State.MergedInto[subject])
	assert.Equal(t, "syllabus.undo_merge", school.lastAudit(t).Action)

	_, err = school.undo(3)
	assert.Equal(t, refusal.ErrConflict, code(err), "there is nothing to take back twice")
}

func TestAnyChangeEndsTheChanceToUndo(t *testing.T) {
	t.Parallel()

	school := newFixture()
	_, err := school.paste(0, "Unit 1\nSets theory\nSets theory")
	require.NoError(t, err)
	merged, err := school.merge(1)
	require.NoError(t, err)

	_, err = school.change(2, &syllabus.Change{AddSubtopic: &syllabus.AddSubtopic{
		TopicID: ids(&merged)[0], Title: "x",
	}})
	require.NoError(t, err)

	_, err = school.undo(3)
	assert.Equal(t, refusal.ErrConflict, code(err))
}

func TestMergingWithoutRepeatsChangesNothing(t *testing.T) {
	t.Parallel()

	school := newFixture()
	_, err := school.paste(0, "Unit 1\nSets")
	require.NoError(t, err)

	got, err := school.merge(1)
	require.NoError(t, err)
	assert.Equal(t, 1, got.Syllabus.Version)
	assert.Equal(t, "syllabus.import", school.lastAudit(t).Action)
}

func TestPreviewingSavesNothing(t *testing.T) {
	t.Parallel()

	school := newFixture()
	preview := syllabuses.NewPreviewSyllabus(school.world.Database, school.world.Authorizer)

	draft, err := preview.Execute(t.Context(),
		&syllabuses.PreviewSyllabusInput{Viewer: school.owner(), SubjectID: subject, Text: "Unit 1\nSets"})
	require.NoError(t, err)
	assert.Equal(t, syllabus.ModeLines, draft.Mode)
	require.Len(t, draft.Units, 1)
	assert.Empty(t, school.world.Database.State.Syllabi)

	_, err = preview.Execute(t.Context(),
		&syllabuses.PreviewSyllabusInput{Viewer: school.owner(), SubjectID: subject, Text: ""})
	assert.Equal(t, []refusal.Field{{Field: "text", Rule: refusal.RuleRequired}}, fields(t, err))
}

// everything tries each use case of a subject and returns what each said.
func everything(school *fixture, viewer access.Viewer, id string) map[string]error {
	app, rules, clock := school.world.Database, school.world.Authorizer, school.world.Clock
	ctx := context.Background()
	out := map[string]error{}

	_, out["received"] = syllabuses.NewListReceivedSyllabi(app, rules, school.received).
		Execute(ctx, syllabuses.ListReceivedSyllabiInput{Viewer: viewer, SubjectID: id})
	_, out["preview"] = syllabuses.NewPreviewSyllabus(app, rules).
		Execute(ctx, &syllabuses.PreviewSyllabusInput{Viewer: viewer, SubjectID: id, Text: "a"})
	_, out["import"] = syllabuses.NewImportSyllabus(app, rules, school.received, school.newID, clock).
		Execute(ctx, &syllabuses.ImportSyllabusInput{Viewer: viewer, SubjectID: id, Text: new("a")})
	_, out["remove"] = syllabuses.NewRemoveSyllabus(app, rules, clock).
		Execute(ctx, &syllabuses.RemoveSyllabusInput{Viewer: viewer, SubjectID: id, BaseVersion: 1})
	_, out["change"] = syllabuses.NewChangeSyllabus(app, rules, school.newID, clock).
		Execute(ctx, &syllabuses.ChangeSyllabusInput{Viewer: viewer, SubjectID: id})
	_, out["merge"] = syllabuses.NewMergeRepeatedTopics(app, rules, clock).
		Execute(ctx, &syllabuses.MergeRepeatedTopicsInput{Viewer: viewer, SubjectID: id, BaseVersion: 1})
	_, out["undo"] = syllabuses.NewUndoMerge(app, rules, clock).
		Execute(ctx, &syllabuses.UndoMergeInput{Viewer: viewer, SubjectID: id, BaseVersion: 1})

	return out
}

func TestWhoMayReadAndWhoMayChange(t *testing.T) {
	t.Parallel()

	school := newFixture()
	stranger := school.world.AddPerson(3, "uma@example.com", identity.RoleStudent)
	_, err := school.paste(0, "Unit 1\nSets")
	require.NoError(t, err)

	// Somebody without a course of the subject.
	_, err = school.read(school.world.Viewer(&stranger))
	assert.Equal(t, refusal.ErrNotFound, code(err))

	for name, failed := range everything(school, school.world.Viewer(&stranger), subject) {
		assert.Equal(t, refusal.ErrNotFound, code(failed), name)
	}

	// A student of it reads and changes nothing.
	school.world.Assign(&stranger, "maths")

	found, err := school.read(school.world.Viewer(&stranger))
	require.NoError(t, err)
	require.NotNil(t, found)
	assert.False(t, found.Subject.CanEditSyllabus)

	for name, failed := range everything(school, school.world.Viewer(&stranger), subject) {
		assert.Equal(t, refusal.ErrNotAllowed, code(failed), name)
	}

	assert.Equal(t, 1, school.world.Database.State.Syllabi[subject].Version)
}

func TestAnEditorNeedsTheSwitchInEveryCourseOfTheSubject(t *testing.T) {
	t.Parallel()

	school := newFixture()
	school.world.Database.State.Courses = append(school.world.Database.State.Courses,
		access.Course{ID: "hidden", SubjectID: subject, Visibility: access.VisibilityAssigned})
	school.world.MakeEditor(&school.world.Student, "maths", access.CourseGrant{Material: true})
	viewer := school.world.Viewer(&school.world.Student)

	_, err := school.importing(&syllabuses.ImportSyllabusInput{Viewer: viewer, Text: new("Unit 1\nSets")})
	assert.Equal(t, refusal.ErrNotAllowed, code(err))

	school.world.MakeEditor(&school.world.Student, "hidden", access.CourseGrant{Material: true})

	got, err := school.importing(&syllabuses.ImportSyllabusInput{
		Viewer: school.world.Viewer(&school.world.Student), Text: new("Unit 1\nSets"),
	})
	require.NoError(t, err)
	assert.Len(t, got.Subject.Courses, 2)
}

func TestACourseThatJoinsTheSubjectMeanwhileCounts(t *testing.T) {
	t.Parallel()

	school := newFixture()
	school.world.MakeEditor(&school.world.Student, "maths", access.CourseGrant{Material: true})
	school.world.Database.Waiting["HoldSyllabus"] = func(state *fakes.State) {
		state.Courses = append(state.Courses, access.Course{ID: "new", SubjectID: subject})
	}

	_, err := school.importing(&syllabuses.ImportSyllabusInput{
		Viewer: school.world.Viewer(&school.world.Student), Text: new("Unit 1\nSets"),
	})

	assert.Equal(t, refusal.ErrNotAllowed, code(err))
}

func TestReceivedDocumentsOfTheSubject(t *testing.T) {
	t.Parallel()

	school := newFixture()
	found, err := syllabuses.NewListReceivedSyllabi(school.world.Database, school.world.Authorizer, school.received).
		Execute(t.Context(), syllabuses.ListReceivedSyllabiInput{Viewer: school.owner(), SubjectID: subject})

	require.NoError(t, err)
	require.Len(t, found, 1)
	assert.Equal(t, "maths-doc", found[0].ID)
}

func TestTheClockIsUsed(t *testing.T) {
	t.Parallel()

	school := newFixture()
	first, err := school.paste(0, "Unit 1\nSets")
	require.NoError(t, err)

	school.world.Now = school.world.Now.Add(time.Hour)
	later, err := school.change(1, &syllabus.Change{AddUnit: &syllabus.AddUnit{Label: "Unit 2"}})
	require.NoError(t, err)

	assert.Equal(t, first.Syllabus.Source.ImportedAt, later.Syllabus.Source.ImportedAt)
	assert.Equal(t, school.world.Now, later.Syllabus.UpdatedAt)
}

// full fails when a list that the contract promises is nil.
func full(t *testing.T, units []syllabus.Unit) {
	t.Helper()

	assert.NotNil(t, units)

	for _, unit := range units {
		assert.NotNil(t, unit.Flags)
		assert.NotNil(t, unit.Topics)

		for _, topic := range unit.Topics {
			assert.NotNil(t, topic.Flags)
			assert.NotNil(t, topic.Subtopics)

			for _, line := range topic.Subtopics {
				assert.NotNil(t, line.Flags)
			}
		}
	}
}

func TestWhatLeavesHasEmptyListsAndNotNone(t *testing.T) {
	t.Parallel()

	school := newFixture()
	made, err := school.paste(0, "Unit 1\n1 Sets\nUnit 2")
	require.NoError(t, err)

	read, err := school.read(school.owner())
	require.NoError(t, err)

	require.NotNil(t, read)

	for _, one := range []syllabuses.View{made, *read} {
		full(t, one.Syllabus.Units)
		assert.NotNil(t, one.Syllabus.Source.Readings)
		assert.NotNil(t, one.Repeats)
	}

	draft, err := syllabuses.NewPreviewSyllabus(school.world.Database, school.world.Authorizer).Execute(t.Context(),
		&syllabuses.PreviewSyllabusInput{Viewer: school.owner(), SubjectID: subject, Text: "Unit 1\nSets"})
	require.NoError(t, err)
	full(t, draft.Units)
	assert.NotNil(t, draft.Skipped)

	school.received[0].Source.Readings = nil
	found, err := syllabuses.NewListReceivedSyllabi(school.world.Database, school.world.Authorizer, school.received).
		Execute(t.Context(), syllabuses.ListReceivedSyllabiInput{Viewer: school.owner(), SubjectID: subject})
	require.NoError(t, err)
	require.Len(t, found, 1)
	full(t, found[0].Units)
	assert.NotNil(t, found[0].Source.Readings)

	none, err := syllabuses.NewListReceivedSyllabi(school.world.Database, school.world.Authorizer, fakes.Received{}).
		Execute(t.Context(), syllabuses.ListReceivedSyllabiInput{Viewer: school.owner(), SubjectID: subject})
	require.NoError(t, err)
	assert.NotNil(t, none)
}

func TestMergesThatChain(t *testing.T) {
	t.Parallel()

	school := newFixture()
	first, err := school.paste(0, "Unit 1\nGraphs\nSets theory\nSets theory")
	require.NoError(t, err)

	kept, copied := ids(&first)[1], ids(&first)[2]

	once, err := school.merge(1)
	require.NoError(t, err)

	// The topic that the copy went into is now a copy itself.
	renamed, err := school.change(once.Syllabus.Version, &syllabus.Change{UpdateTopic: &syllabus.UpdateTopic{
		ID: ids(&once)[0], Title: new("Sets theory"),
	}})
	require.NoError(t, err)

	twice, err := school.merge(renamed.Syllabus.Version)
	require.NoError(t, err)
	assert.Equal(t, ids(&first)[:1], ids(&twice))
	assert.Equal(
		t,
		map[string]string{copied: kept, kept: ids(&first)[0]},
		school.world.Database.State.MergedInto[subject],
	)

	back, err := school.undo(twice.Syllabus.Version)
	require.NoError(t, err)
	assert.Equal(t, []string{ids(&first)[0], kept}, ids(&back))
	assert.Equal(t, map[string]string{copied: kept}, school.world.Database.State.MergedInto[subject],
		"the first merge stands")
}

func TestAMergedTopicsIdNeverGoesToAnotherTopic(t *testing.T) {
	t.Parallel()

	school := newFixture()
	doc := "maths-doc"
	_, err := school.importing(&syllabuses.ImportSyllabusInput{ReceivedID: &doc})
	require.NoError(t, err)

	// Relations is renamed, and merged into Sets: what students wrote about it is now with Sets.
	_, err = school.change(1, &syllabus.Change{UpdateTopic: &syllabus.UpdateTopic{ID: "m-u1-t2", Title: new("Sets")}})
	require.NoError(t, err)
	_, err = school.merge(2)
	require.NoError(t, err)

	got, err := school.importing(&syllabuses.ImportSyllabusInput{BaseVersion: 3, ReceivedID: &doc})
	require.NoError(t, err)

	found := ids(&got)
	require.Len(t, found, 2)
	assert.Equal(t, "m-u1-t1", found[0])
	assert.NotEqual(t, "m-u1-t2", found[1])
}

func TestAReceivedDocumentNeverTakesTheIdOfATopicElsewhere(t *testing.T) {
	t.Parallel()

	school := newFixture()
	school.world.Database.State.Removed["se"] = []syllabus.Topic{{ID: "m-u1-t1", Title: "Elsewhere"}}
	doc := "maths-doc"

	got, err := school.importing(&syllabuses.ImportSyllabusInput{ReceivedID: &doc})
	require.NoError(t, err)

	found := ids(&got)
	assert.NotEqual(t, "m-u1-t1", found[0])
	assert.Equal(t, "m-u1-t2", found[1])
}

var errRead = errors.New("the removed topics were read")

func TestOnlyAnImportAndANewTopicReadTheRemovedOnes(t *testing.T) {
	t.Parallel()

	school := newFixture()
	first, err := school.paste(0, "Unit 1\nSets theory\nSets theory\nGraphs")
	require.NoError(t, err)

	school.world.Database.Faults["RemovedTopics"] = fakes.Fault{Err: errRead}
	school.world.Database.Faults["TakenTopics"] = fakes.Fault{Err: errRead}

	_, err = school.change(1, &syllabus.Change{AddUnit: &syllabus.AddUnit{Label: "Unit 2"}})
	require.NoError(t, err)
	_, err = school.merge(2)
	require.NoError(t, err)
	_, err = school.undo(3)
	require.NoError(t, err)
	require.NoError(t, school.remove(4))

	for _, name := range []string{"RemovedTopics", "TakenTopics"} {
		assert.Contains(t, school.world.Database.Faults, name)
	}

	delete(school.world.Database.Faults, "TakenTopics")

	_, err = school.change(0, &syllabus.Change{AddUnit: &syllabus.AddUnit{Label: "Unit 1"}})
	require.NoError(t, err)

	_, err = school.change(5, &syllabus.Change{AddTopic: &syllabus.AddTopic{
		UnitID: first.Syllabus.Units[0].ID, Title: "Graphs",
	}})
	require.Error(t, err)
}

func TestTheRemovedOnesThatAreReadHaveALimit(t *testing.T) {
	t.Parallel()

	school := newFixture()
	removed := make([]syllabus.Topic, 5002)

	for index := range removed {
		removed[index] = syllabus.Topic{ID: "r" + strconv.Itoa(index), Title: "Old " + strconv.Itoa(index)}
	}

	school.world.Database.State.Removed[subject] = removed
	made, err := school.change(0, &syllabus.Change{AddUnit: &syllabus.AddUnit{Label: "Unit 1"}})
	require.NoError(t, err)

	got, err := school.change(1, &syllabus.Change{AddTopic: &syllabus.AddTopic{
		UnitID: made.Syllabus.Units[0].ID, Title: "Old 4999",
	}})
	require.NoError(t, err)
	assert.Equal(t, "r4999", ids(&got)[0])

	got, err = school.change(2, &syllabus.Change{AddTopic: &syllabus.AddTopic{
		UnitID: made.Syllabus.Units[0].ID, Title: "Old 5001",
	}})
	require.NoError(t, err)
	assert.NotEqual(t, "r5001", ids(&got)[1], "the one removed longest ago is past the limit")
}

func TestAChangeThatChangesNothingKeepsTheVersionAndTheUndo(t *testing.T) {
	t.Parallel()

	school := newFixture()
	first, err := school.paste(0, "Unit 1\nGraphs\nSets theory\nSets theory")
	require.NoError(t, err)
	merged, err := school.merge(1)
	require.NoError(t, err)

	school.world.Now = school.world.Now.Add(time.Hour)
	audited := len(school.world.Database.State.Audit)
	unit, topic := first.Syllabus.Units[0].ID, ids(&merged)[0]

	for name, change := range map[string]syllabus.Change{
		"unit up":    {MoveUnit: &syllabus.Move{ID: unit, Direction: syllabus.Up}},
		"topic up":   {MoveTopic: &syllabus.Move{ID: topic, Direction: syllabus.Up}},
		"same title": {UpdateTopic: &syllabus.UpdateTopic{ID: topic, Title: new("Graphs")}},
	} {
		got, failed := school.change(2, &change)
		require.NoError(t, failed, name)
		assert.Equal(t, merged.Syllabus.Version, got.Syllabus.Version, name)
		assert.Equal(t, merged.Syllabus.UpdatedAt, got.Syllabus.UpdatedAt, name)
	}

	assert.Len(t, school.world.Database.State.Audit, audited)

	back, err := school.undo(2)
	require.NoError(t, err)
	assert.Equal(t, 3, back.Syllabus.Version)
}
