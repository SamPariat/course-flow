//go:build integration

// cspell:words paralleltest

package postgres_test

import (
	"context"
	"encoding/json"
	"os"
	"strconv"
	"testing"
	"time"
	"uuid"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/material"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/syllabus"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// editor makes a student who holds the switches in the courses.
func (db *world) editor(t *testing.T, mail string, grant access.CourseGrant, courses ...string) identity.Person {
	t.Helper()

	person := db.student(t, mail)
	for _, course := range courses {
		db.exec(t, `insert into courseflow.course_editors (user_id, course_id, material, tests, grades)
			values ($1, $2, $3, $4, $5)`, person.ID.String(), course, grant.Material, grant.Tests, grant.Grades)
	}

	return person
}

//nolint:gocritic // Tests pass people by value.
func (db *world) do(t *testing.T, person identity.Person, work func(context.Context, ports.AppStore) error) {
	t.Helper()

	require.NoError(t, db.as(t, person, work))
}

func exported[T any](t *testing.T, name string) []T {
	t.Helper()

	//nolint:gosec // The names are those of the test.
	file, err := os.ReadFile("../../../../../../data/catalog/" + name)
	require.NoError(t, err)

	var read []T
	require.NoError(t, json.Unmarshal(file, &read))

	return read
}

func TestTheSeededSubjectsAreTheExportedCatalogue(t *testing.T) {
	t.Parallel()

	db := newWorld(t)
	owner := db.owner(t, "owner@example.com")

	subjects := exported[struct {
		ID    string `json:"id"`
		Name  string `json:"name"`
		Short string `json:"short"`
		Slot  int    `json:"slot"`
	}](t, "subjects.json")
	courses := exported[struct {
		ID         string `json:"id"`
		Name       string `json:"name"`
		Colour     string `json:"colour"`
		SubjectKey string `json:"subjectKey"`
	}](t, "courses.json")

	want := make([]access.Subject, 0, len(subjects))

	for _, subject := range subjects {
		made := access.Subject{
			ID: subject.ID, Name: subject.Name, Short: subject.Short, Slot: subject.Slot, Courses: []access.Course{},
		}

		for _, course := range courses {
			if course.SubjectKey == subject.ID {
				made.Courses = append(made.Courses, access.Course{
					ID: course.ID, Name: course.Name, Colour: course.Colour,
					Visibility: access.VisibilityEveryone, SubjectID: subject.ID,
				})
			}
		}

		want = append(want, made)
	}

	db.do(t, owner, func(ctx context.Context, store ports.AppStore) error {
		found, err := store.ListSubjects(ctx)
		assert.Equal(t, want, found)

		return err
	})
}

func TestTheCatalogueGrowsAtItsEnd(t *testing.T) {
	t.Parallel()

	db := newWorld(t)
	owner := db.owner(t, "owner@example.com")

	db.do(t, owner, func(ctx context.Context, store ports.AppStore) error {
		courses, subjects, err := store.HoldCatalogue(ctx)
		assert.Len(t, courses, 11)
		assert.ElementsMatch(t, []string{"daa", "os", "adc", "se", "cn"}, subjects)
		require.NoError(t, err)

		require.NoError(t, store.AddSubject(ctx, &access.Subject{ID: "maths", Name: "Maths", Short: "MA", Slot: 5}))
		require.NoError(t, store.AddCourse(ctx, &access.Course{
			ID: "algebra", Name: "Algebra", Colour: "#123456",
			Visibility: access.VisibilityAssigned, SubjectID: "maths",
		}))

		all, err := store.ListCourses(ctx)
		require.NoError(t, err)
		require.Len(t, all, 12)
		assert.Equal(t, "algebra", all[11].ID)

		made, err := store.FindSubject(ctx, "maths")
		require.NoError(t, err)
		assert.Equal(t, []access.Course{all[11]}, made.Courses)

		require.NoError(
			t,
			store.SaveSubject(ctx, &access.Subject{ID: "maths", Name: "Mathematics", Short: "MTH", Slot: 6}),
		)

		renamed := all[11]
		renamed.Name, renamed.SubjectID, renamed.Visibility = "Linear algebra", "os", access.VisibilityEveryone
		require.NoError(t, store.SaveCourse(ctx, &renamed))

		found, err := store.FindCourse(ctx, "algebra")
		assert.Equal(t, renamed, found)

		return err
	})

	for name, work := range map[string]struct {
		want error
		do   func(ctx context.Context, store ports.AppStore) error
	}{
		"a short code that another has, whatever its case": {
			ports.ErrConflict,
			func(ctx context.Context, store ports.AppStore) error {
				return store.AddSubject(ctx, &access.Subject{ID: "x", Name: "X", Short: "os", Slot: 1})
			},
		},
		"renaming to a short code that another has": {
			ports.ErrConflict,
			func(ctx context.Context, store ports.AppStore) error {
				return store.SaveSubject(ctx, &access.Subject{ID: "maths", Name: "X", Short: "Daa", Slot: 1})
			},
		},
		"a course of an unknown subject": {
			ports.ErrNotFound,
			func(ctx context.Context, store ports.AppStore) error {
				return store.AddCourse(ctx, &access.Course{
					ID: "y", Name: "Y", Colour: "#123456", Visibility: access.VisibilityAssigned, SubjectID: "nope",
				})
			},
		},
		"a course moved to an unknown subject": {
			ports.ErrNotFound,
			func(ctx context.Context, store ports.AppStore) error {
				return store.SaveCourse(ctx, &access.Course{
					ID: "os_full", Name: "Y", Colour: "#123456",
					Visibility: access.VisibilityAssigned, SubjectID: "nope",
				})
			},
		},
		"an unknown course": {
			ports.ErrNotFound,
			func(ctx context.Context, store ports.AppStore) error {
				_, err := store.FindCourse(ctx, "nope")

				return err
			},
		},
		"an unknown subject": {
			ports.ErrNotFound,
			func(ctx context.Context, store ports.AppStore) error {
				_, err := store.FindSubject(ctx, "nope")

				return err
			},
		},
		"no subject at all": {
			ports.ErrNotFound,
			func(ctx context.Context, store ports.AppStore) error {
				_, err := store.FindSubject(ctx, "")

				return err
			},
		},
	} {
		assert.ErrorIs(t, db.as(t, owner, work.do), work.want, name)
	}
}

func TestACourseIsGivenToStudentsAndTakenBack(t *testing.T) {
	t.Parallel()

	db := newWorld(t)
	owner := db.owner(t, "owner@example.com")
	first, second := db.student(t, "a@example.com"), db.student(t, "b@example.com")
	db.exec(
		t,
		"update courseflow.users set created_at = created_at + interval '1 hour' where id = $1",
		second.ID.String(),
	)

	db.do(t, owner, func(ctx context.Context, store ports.AppStore) error {
		given, err := store.GiveCourse(ctx, "os_full", []uuid.UUID{second.ID, first.ID, second.ID})
		require.NoError(t, err)
		assert.ElementsMatch(t, []uuid.UUID{first.ID, second.ID}, given)

		given, err = store.GiveCourse(ctx, "os_full", []uuid.UUID{first.ID})
		require.NoError(t, err)
		assert.Empty(t, given, "they had it")

		people, total, err := store.ListCourseStudents(ctx, "os_full", ports.PeopleQuery{Limit: 1})
		require.NoError(t, err)
		assert.Equal(t, 2, total)
		require.Len(t, people, 1)
		assert.Equal(t, second.ID, people[0].ID, "newest first")
		assert.Equal(t, []string{"os_full"}, people[0].CourseIDs)

		next, _, err := store.ListCourseStudents(ctx, "os_full", ports.PeopleQuery{
			Limit: 5, After: &ports.PeopleCursor{JoinedAt: people[0].JoinedAt, ID: people[0].ID},
		})
		require.NoError(t, err)
		require.Len(t, next, 1)
		assert.Equal(t, first.ID, next[0].ID)

		found, total, err := store.ListCourseStudents(ctx, "os_full", ports.PeopleQuery{Limit: 5, Search: "B@EXAMPLE"})
		require.NoError(t, err)
		assert.Equal(t, 1, total)
		require.Len(t, found, 1)

		taken, err := store.TakeCourse(ctx, "os_full", first.ID)
		require.NoError(t, err)
		assert.True(t, taken)

		taken, err = store.TakeCourse(ctx, "os_full", first.ID)
		require.NoError(t, err)
		assert.False(t, taken, "it was gone")

		_, total, err = store.ListCourseStudents(ctx, "os_full", ports.PeopleQuery{Limit: 5})
		assert.Equal(t, 1, total)

		return err
	})

	err := db.as(t, owner, func(ctx context.Context, store ports.AppStore) error {
		_, err := store.GiveCourse(ctx, "cn_full", []uuid.UUID{first.ID, uuid.New()})

		return err
	})
	require.ErrorIs(t, err, ports.ErrNotFound)
	assert.Zero(t, db.count(t, "select count(*) from courseflow.course_members where course_id = 'cn_full'"))
}

func TestAnEditorsSwitchesAreSetAndRemoved(t *testing.T) {
	t.Parallel()

	db := newWorld(t)
	owner := db.owner(t, "owner@example.com")
	person := db.student(t, "a@example.com")

	db.do(t, owner, func(ctx context.Context, store ports.AppStore) error {
		_, err := store.GiveCourse(ctx, "os_full", []uuid.UUID{person.ID})
		require.NoError(t, err)
		require.NoError(t, store.SetCourseEditor(ctx, "os_full", person.ID, access.CourseGrant{Material: true}))
		require.NoError(
			t,
			store.SetCourseEditor(ctx, "os_full", person.ID, access.CourseGrant{Tests: true, Grades: true}),
		)

		editors, err := store.ListCourseEditors(ctx, "os_full")
		require.NoError(t, err)
		require.Len(t, editors, 1)
		assert.Equal(t, person.ID, editors[0].Person.ID)
		assert.Equal(t, access.CourseGrant{Student: true, Tests: true, Grades: true}, editors[0].Grant)

		require.NoError(t, store.SetCourseEditor(ctx, "os_full", person.ID, access.CourseGrant{}))

		editors, err = store.ListCourseEditors(ctx, "os_full")
		assert.Empty(t, editors)

		return err
	})

	err := db.as(t, owner, func(ctx context.Context, store ports.AppStore) error {
		return store.SetCourseEditor(ctx, "os_full", uuid.New(), access.CourseGrant{Material: true})
	})
	require.ErrorIs(t, err, ports.ErrNotFound)
}

func note(course string, at time.Time) *material.Material {
	return &material.Material{
		ID: uuid.New(), CourseID: course, Kind: material.KindNote, Title: "Deadlocks", Markdown: "# text",
		Version: 1, UpdatedAt: at,
	}
}

func TestMaterialKeepsItsOrderAndCanComeBack(t *testing.T) {
	t.Parallel()

	db := newWorld(t)
	db.owner(t, "owner@example.com")
	editor := db.editor(t, "e@example.com", access.CourseGrant{Material: true}, "os_full")

	first, second := note("os_full", db.now), note("os_full", db.now)
	link := &material.Material{
		ID: uuid.New(), CourseID: "os_full", Kind: material.KindPDF, Title: "Slides",
		URL: "https://example.com/a.pdf", Version: 1, UpdatedAt: db.now,
	}

	order := func(ctx context.Context, store ports.AppStore) []uuid.UUID {
		ids, err := store.HoldMaterial(ctx, "os_full")
		require.NoError(t, err)

		return ids
	}

	db.do(t, editor, func(ctx context.Context, store ports.AppStore) error {
		for _, each := range []*material.Material{first, second, link} {
			require.NoError(t, store.AddMaterial(ctx, each))
		}

		assert.Equal(t, []uuid.UUID{first.ID, second.ID, link.ID}, order(ctx, store))
		require.NoError(t, store.OrderMaterial(ctx, "os_full", []uuid.UUID{link.ID, first.ID, second.ID}))
		assert.Equal(t, []uuid.UUID{link.ID, first.ID, second.ID}, order(ctx, store))

		listed, err := store.ListMaterial(ctx, "os_full", nil)
		require.NoError(t, err)
		require.Len(t, listed, 3)
		assert.Empty(t, listed[1].Markdown, "lists have no texts")

		found, err := store.FindMaterial(ctx, first.ID)
		require.NoError(t, err)
		assert.Equal(t, *first, found)

		deleted := db.now.Add(time.Hour)
		first.DeletedAt = &deleted
		require.NoError(t, store.SaveMaterial(ctx, first))
		assert.Equal(t, []uuid.UUID{link.ID, second.ID}, order(ctx, store))

		before := db.now
		gone, err := store.ListMaterial(ctx, "os_full", &before)
		require.NoError(t, err)
		require.Len(t, gone, 1)
		assert.Equal(t, first.ID, gone[0].ID)

		later := deleted.Add(time.Hour)
		gone, err = store.ListMaterial(ctx, "os_full", &later)
		require.NoError(t, err)
		assert.Empty(t, gone)

		first.DeletedAt = nil
		require.NoError(t, store.SaveMaterial(ctx, first))
		assert.Equal(t, []uuid.UUID{link.ID, second.ID, first.ID}, order(ctx, store), "back at the end")

		first.DeletedAt = &deleted
		require.NoError(t, store.SaveMaterial(ctx, first))
		require.NoError(t, store.PurgeMaterial(ctx, "os_full", deleted))
		_, err = store.FindMaterial(ctx, first.ID)
		require.NoError(t, err, "not before the time")
		require.NoError(t, store.PurgeMaterial(ctx, "os_full", later))
		_, err = store.FindMaterial(ctx, first.ID)
		require.ErrorIs(t, err, ports.ErrNotFound)

		return nil
	})

	require.ErrorIs(t, db.as(t, editor, func(ctx context.Context, store ports.AppStore) error {
		return store.AddMaterial(ctx, note("cn_full", db.now))
	}), ports.ErrNotFound)
}

func TestTheLibraryHasWhatIsPublishedInTheCoursesOfThePerson(t *testing.T) {
	t.Parallel()

	db := newWorld(t)
	owner := db.owner(t, "owner@example.com")
	student := db.student(t, "s@example.com")
	db.exec(t, "update courseflow.catalog_courses set visibility = 'assigned' where id = 'os_full'")
	db.exec(t, "insert into courseflow.course_members (user_id, course_id) values ($1, 'os_full')", student.ID.String())

	shown, draft, open := note("os_full", db.now), note("os_full", db.now), note("cn_full", db.now)
	shown.Published, open.Published = true, true

	db.do(t, owner, func(ctx context.Context, store ports.AppStore) error {
		for _, each := range []*material.Material{shown, draft, open} {
			require.NoError(t, store.AddMaterial(ctx, each))
		}

		library, err := store.ListLibrary(ctx)
		require.NoError(t, err)
		require.Len(t, library, 2, "also the owner sees only what is published")

		return nil
	})

	db.do(t, student, func(ctx context.Context, store ports.AppStore) error {
		library, err := store.ListLibrary(ctx)
		require.NoError(t, err)
		require.Len(t, library, 2)
		assert.Equal(t, open.ID, library[0].Material.ID, "by course, in the catalogue's order")
		assert.Equal(t, "cn_full", library[0].Course.ID)
		assert.Equal(t, "cn", library[0].Course.SubjectID)
		assert.Empty(t, library[1].Material.Markdown)
		assert.Equal(t, material.StatusNotStarted, library[1].Status)

		require.NoError(t, store.SetMaterialStatus(ctx, shown.ID, material.StatusInProgress, db.now))
		require.NoError(t, store.SetMaterialStatus(ctx, shown.ID, material.StatusCompleted, db.now))

		found, err := store.FindInLibrary(ctx, shown.ID)
		require.NoError(t, err)
		assert.Equal(t, material.StatusCompleted, found.Status)
		assert.Equal(t, "# text", found.Material.Markdown)

		_, err = store.FindInLibrary(ctx, draft.ID)
		require.ErrorIs(t, err, ports.ErrNotFound)

		return nil
	})

	setStatus := func(id uuid.UUID) error {
		return db.as(t, student, func(ctx context.Context, store ports.AppStore) error {
			return store.SetMaterialStatus(ctx, id, material.StatusCompleted, db.now)
		})
	}
	require.ErrorIs(t, setStatus(draft.ID), ports.ErrNotFound)
	require.ErrorIs(t, setStatus(uuid.New()), ports.ErrNotFound)

	// Losing the course hides it, and the progress is there again with it.
	db.exec(t, "delete from courseflow.course_members where user_id = $1", student.ID.String())
	require.ErrorIs(t, setStatus(shown.ID), ports.ErrNotFound)
	db.do(t, student, func(ctx context.Context, store ports.AppStore) error {
		_, err := store.FindInLibrary(ctx, shown.ID)
		require.ErrorIs(t, err, ports.ErrNotFound)

		return nil
	})
	db.exec(t, "insert into courseflow.course_members (user_id, course_id) values ($1, 'os_full')", student.ID.String())
	db.do(t, student, func(ctx context.Context, store ports.AppStore) error {
		found, err := store.FindInLibrary(ctx, shown.ID)
		assert.Equal(t, material.StatusCompleted, found.Status)

		return err
	})
}

func sample(version int, at time.Time) *syllabus.Syllabus {
	return &syllabus.Syllabus{
		SubjectID: "os", Version: version, UpdatedAt: at,
		Source: syllabus.Source{
			Kind: syllabus.KindPasted, Label: "Mine", FileName: "a.txt", Code: "C1", RawText: " raw \n text ",
			Readings: []string{"One", "Two"}, ImportedAt: at,
		},
		Units: []syllabus.Unit{
			{
				ID: "u1", Label: "Unit 1", Title: "First", Hours: "8 hrs",
				Flags: []syllabus.Flag{{Code: syllabus.FlagNote, Text: "check"}},
				Topics: []syllabus.Topic{
					{ID: "t1", Number: "1.1", Title: "One", Group: "G", Subtopics: []syllabus.Subtopic{
						{
							ID:    "s1",
							Title: "a",
						},
						{ID: "s2", Title: "b", Flags: []syllabus.Flag{{Code: syllabus.FlagNoTopics}}},
					}},
					{ID: "t2", Title: "Two", AddedByHand: true},
				},
			},
			{ID: "u2", Label: "Unit 2", Topics: []syllabus.Topic{{ID: "t3", Title: "Three"}}},
		},
	}
}

//nolint:gocritic // Tests pass people by value, as the port does.
func (db *world) state(t *testing.T, person identity.Person) ports.SyllabusState {
	t.Helper()

	var state ports.SyllabusState

	db.do(t, person, func(ctx context.Context, store ports.AppStore) error {
		var err error

		state, err = store.HoldSyllabus(ctx, "os")

		return err
	})

	return state
}

//nolint:gocritic // Tests pass people by value, as the port does.
func (db *world) save(t *testing.T, person identity.Person, next *syllabus.Syllabus) {
	t.Helper()

	db.do(t, person, func(ctx context.Context, store ports.AppStore) error {
		return store.SaveSyllabus(ctx, next)
	})
}

//nolint:gocritic // Tests pass people by value, as the port does.
func (db *world) found(t *testing.T, person identity.Person, subject string) syllabus.Syllabus {
	t.Helper()

	var made syllabus.Syllabus

	db.do(t, person, func(ctx context.Context, store ports.AppStore) error {
		var err error

		made, err = store.FindSyllabus(ctx, subject)

		return err
	})

	return made
}

func topicIDs(topics []syllabus.Topic) []string {
	ids := make([]string, 0, len(topics))
	for _, topic := range topics {
		ids = append(ids, topic.ID)
	}

	return ids
}

func TestASyllabusComesBackAsItWasSaved(t *testing.T) {
	t.Parallel()

	db := newWorld(t)
	owner := db.owner(t, "owner@example.com")
	// The five received ones are there already.
	db.exec(t, "delete from courseflow.syllabuses")

	state := db.state(t, owner)
	assert.Equal(t, ports.SyllabusState{}, state)

	made := sample(1, db.now)
	db.save(t, owner, made)
	assert.Equal(t, *made, db.found(t, owner, "os"))

	// A topic moves out of a unit that goes, another goes with it, and a line goes.
	next := sample(2, db.now.Add(time.Hour))
	next.Edited = true
	moved := next.Units[1].Topics[0]
	next.Units = next.Units[:1]
	next.Units[0].Topics = []syllabus.Topic{next.Units[0].Topics[0], moved}
	next.Units[0].Topics[0].Subtopics = next.Units[0].Topics[0].Subtopics[1:]
	db.save(t, owner, next)
	assert.Equal(t, *next, db.found(t, owner, "os"))

	state = db.state(t, owner)
	require.NotNil(t, state.Current)
	assert.Equal(t, 2, state.LastVersion)
	assert.Equal(t, []string{"t2"}, topicIDs(db.removed(t, owner, 10)))

	// The one removed last comes first.
	third := sample(3, db.now.Add(2*time.Hour))
	third.Units = []syllabus.Unit{{ID: "u1", Label: "Unit 1", Topics: []syllabus.Topic{{ID: "t3", Title: "Three"}}}}
	db.save(t, owner, third)
	gone := db.removed(t, owner, 10)
	require.Equal(t, []string{"t1", "t2"}, topicIDs(gone))
	assert.Len(t, gone[0].Subtopics, 1, "a removed topic keeps its lines")

	// One that is back loses the mark.
	db.save(t, owner, sample(4, db.now.Add(3*time.Hour)))
	assert.Empty(t, db.removed(t, owner, 10))
	assert.Zero(t, db.count(t, "select count(*) from courseflow.topics where removed_at is not null"))

	removedAt := db.now.Add(4 * time.Hour)
	db.do(t, owner, func(ctx context.Context, store ports.AppStore) error {
		return store.RemoveSyllabus(ctx, "os", removedAt)
	})

	state = db.state(t, owner)
	assert.Nil(t, state.Current)
	assert.Equal(t, 4, state.LastVersion, "the version outlives the syllabus")
	assert.ElementsMatch(t, []string{"t1", "t2", "t3"}, topicIDs(db.removed(t, owner, 10)))
	assert.Equal(t, 3, db.count(t, "select count(*) from courseflow.topics"), "a topic is never deleted")
	assert.Zero(t, db.count(t, "select count(*) from courseflow.syllabuses where raw_text <> ''"))

	err := db.as(t, owner, func(ctx context.Context, store ports.AppStore) error {
		_, err := store.FindSyllabus(ctx, "os")

		return err
	})
	require.ErrorIs(t, err, ports.ErrNotFound)

	again := sample(5, db.now.Add(5*time.Hour))
	db.save(t, owner, again)
	assert.Equal(t, *again, db.found(t, owner, "os"))
}

func TestAMergeIsKeptUntilItIsForgotten(t *testing.T) {
	t.Parallel()

	db := newWorld(t)
	owner := db.owner(t, "owner@example.com")
	db.exec(t, "delete from courseflow.syllabuses")

	before := sample(1, db.now)
	db.save(t, owner, before)

	merged := sample(2, db.now)
	merged.Units[0].Topics = merged.Units[0].Topics[:1]
	merge := &syllabus.Merge{Version: 2, Before: *before, Into: map[string]string{"t2": "t1"}}

	db.do(t, owner, func(ctx context.Context, store ports.AppStore) error {
		require.NoError(t, store.SaveSyllabus(ctx, merged))

		return store.SaveMerge(ctx, "os", merge)
	})

	state := db.state(t, owner)
	assert.Equal(t, merge, state.LastMerge)
	assert.Empty(t, db.removed(t, owner, 10), "a merged copy is not among the removed")
	assert.Equal(t, 1, db.count(t, "select count(*) from courseflow.topics where id = 't2' and merged_into = 't1'"))

	db.do(t, owner, func(ctx context.Context, store ports.AppStore) error {
		restored := merge.Before
		restored.Version = 3
		require.NoError(t, store.SaveSyllabus(ctx, &restored))

		return store.ForgetMerge(ctx, "os")
	})

	assert.Nil(t, db.state(t, owner).LastMerge)
	assert.Zero(t, db.count(t, "select count(*) from courseflow.topics where merged_into is not null"))
}

// largest is as much as one syllabus holds.
func largest(version int, at time.Time) *syllabus.Syllabus {
	made := sample(version, at)
	made.Units = nil

	for u := range syllabus.MostUnits {
		unit := syllabus.Unit{ID: "u" + strconv.Itoa(u), Label: "Unit", Title: "A title of a usual length"}

		for n := range syllabus.MostTopics / syllabus.MostUnits {
			id := unit.ID + "-t" + strconv.Itoa(n)
			topic := syllabus.Topic{ID: id, Number: "1.1", Title: "A topic with a title of a usual length"}

			for s := range syllabus.MostSubtopics / syllabus.MostTopics {
				topic.Subtopics = append(topic.Subtopics,
					syllabus.Subtopic{ID: id + "-s" + strconv.Itoa(s), Title: "A line under a topic"})
			}

			unit.Topics = append(unit.Topics, topic)
		}

		made.Units = append(made.Units, unit)
	}

	return made
}

// Not in parallel with the others, so that the time is the store's own.
//
//nolint:paralleltest // It measures.
func TestTheLargestSyllabusSavesAndLoadsQuickly(t *testing.T) {
	db := newWorld(t)
	owner := db.owner(t, "owner@example.com")
	editor := db.editor(t, "e@example.com", access.CourseGrant{Material: true}, "os_full", "os_gate", "os_yt")
	db.exec(t, "delete from courseflow.syllabuses")

	for name, person := range map[string]identity.Person{"owner": owner, "editor": editor} {
		version := db.state(t, person).LastVersion + 1
		big := largest(version, db.now)

		start := time.Now()

		db.save(t, person, big)

		saved := time.Since(start)

		start = time.Now()
		found := db.found(t, person, "os")
		loaded := time.Since(start)

		start = time.Now()

		db.state(t, person)

		held := time.Since(start)

		t.Logf("%s: saved in %v, loaded in %v, held in %v", name, saved, loaded, held)
		assert.Equal(t, big.Units, found.Units)
		// Far above what it takes, as other tests share the machine: this is for a query that grows with the square.
		assert.Less(t, saved, 5*time.Second)
		assert.Less(t, loaded, 5*time.Second)
		assert.Less(t, held, 5*time.Second)
	}
}
