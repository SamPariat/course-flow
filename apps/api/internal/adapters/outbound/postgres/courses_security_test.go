//go:build integration

// cspell:words paralleltest tparallel

package postgres_test

import (
	"context"
	"fmt"
	"slices"
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/adapters/outbound/cedar"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// classroom is an assigned subject with three courses, and people who have each a different part in it. "adc" has two
// courses and nobody but the other editor.
type classroom struct {
	*world

	owner, editor, partial, tests, student, stranger identity.Person
	note                                             map[string]uuid.UUID
}

func newClassroom(t *testing.T) *classroom {
	t.Helper()

	db := hostedWorld(t)
	room := &classroom{world: db, note: map[string]uuid.UUID{}}
	room.owner = db.owner(t, "owner@example.com")
	all := []string{"os_full", "os_gate", "os_yt"}
	room.editor = db.editor(t, "editor@example.com", access.CourseGrant{Material: true}, all...)
	room.partial = db.editor(t, "partial@example.com", access.CourseGrant{Material: true}, "os_full", "cn_full")
	room.tests = db.editor(t, "tests@example.com", access.CourseGrant{Tests: true, Grades: true}, "os_full")
	room.student = db.student(t, "student@example.com")
	room.stranger = db.student(t, "stranger@example.com")

	db.exec(t, "update courseflow.catalog_courses set visibility = 'assigned'")
	db.exec(t, "insert into courseflow.course_members (user_id, course_id) values ($1, 'os_full')",
		room.student.ID.String())

	for _, course := range []string{"os_full", "os_gate", "cn_full"} {
		for _, published := range []bool{true, false} {
			id := uuid.New()
			room.note[fmt.Sprintf("%s %t", course, published)] = id
			db.exec(t, `insert into courseflow.material
				(id, course_id, kind, title, markdown, published, version, position, updated_at)
				values ($1, $2, 'note', 'n', 'n', $3, 1, 1, now())`, id.String(), course, published)
		}
	}

	return room
}

//nolint:gocritic // Tests pass people by value, as the port does.
func (c *classroom) rows(t *testing.T, person identity.Person, sql string, args ...any) int {
	t.Helper()

	var found int

	asStudent(t, c.world, person.ID, func(tx pgx.Tx) {
		require.NoError(t, tx.QueryRow(t.Context(), "select count(*) from ("+sql+") q", args...).Scan(&found))
	})

	return found
}

//nolint:tparallel // The subtests share one connection.
func TestWhoSeesWhatOfASubject(t *testing.T) {
	t.Parallel()

	room := newClassroom(t)
	// The courses of "os" that each may see, and whether they read its syllabus.
	//nolint:paralleltest // The subtests share one connection.
	for name, want := range map[string]struct {
		person          identity.Person
		courses, topics int
	}{
		"owner":    {room.owner, 3, 1},
		"editor":   {room.editor, 3, 1},
		"partial":  {room.partial, 1, 1},
		"tests":    {room.tests, 1, 1},
		"student":  {room.student, 1, 1},
		"stranger": {room.stranger, 0, 0},
	} {
		t.Run(name, func(t *testing.T) {
			assert.Equal(t, want.courses,
				room.rows(t, want.person, "select 1 from courseflow.catalog_courses where subject_id = 'os'"),
				"courses")
			assert.Equal(t, want.topics, min(1, room.rows(t, want.person,
				"select 1 from courseflow.topics where subject_id = 'os'")), "syllabus")
		})
	}
}

//nolint:tparallel // The subtests share one connection.
func TestOnlyWhoHoldsTheSwitchInEveryCourseChangesASyllabus(t *testing.T) {
	t.Parallel()

	room := newClassroom(t)

	//nolint:paralleltest // The subtests share one connection.
	for name, want := range map[string]struct {
		person identity.Person
		may    bool
	}{
		"owner":    {room.owner, true},
		"editor":   {room.editor, true},
		"partial":  {room.partial, false},
		"tests":    {room.tests, false},
		"student":  {room.student, false},
		"stranger": {room.stranger, false},
	} {
		t.Run(name, func(t *testing.T) {
			asStudent(t, room.world, want.person.ID, func(tx pgx.Tx) {
				for _, sql := range []string{
					"update courseflow.syllabuses set label = 'x' where subject_id = 'os'",
					"update courseflow.units set title = 'x' where subject_id = 'os'",
					"update courseflow.topics set title = 'x' where subject_id = 'os'",
					"update courseflow.subtopics set title = 'x' where subject_id = 'os'",
					"delete from courseflow.subtopics where subject_id = 'os'",
					`insert into courseflow.units (subject_id, id, position, label) values ('os', 'mine', 1, 'x')`,
					// An empty one: a unit with topics in the syllabus cannot go.
					"delete from courseflow.units where subject_id = 'os' and id = 'mine'",
					`insert into courseflow.syllabus_merges values ('os', 1, '{}', '{}')`,
				} {
					assert.Equal(t, want.may, affected(t, tx, sql) > 0, sql)
				}

				assert.Zero(t, affected(t, tx, "delete from courseflow.topics"), "a topic is never deleted")
			})
		})
	}
}

// A subject without a course is the owner's alone.
func TestASubjectWithoutACourseIsTheOwnersAlone(t *testing.T) {
	t.Parallel()

	room := newClassroom(t)
	room.exec(t, "insert into courseflow.subjects (id, name, short, slot) values ('empty', 'E', 'E', 1)")
	room.exec(t, `insert into courseflow.syllabuses (subject_id, version, kind, imported_at, updated_at)
		values ('empty', 1, 'manual', now(), now())`)

	const read = "select 1 from courseflow.syllabuses where subject_id = 'empty'"
	assert.Equal(t, 1, room.rows(t, room.owner, read))
	assert.Equal(t, 0, room.rows(t, room.editor, read))
	assert.Equal(t, 0, room.rows(t, room.editor, "select 1 from courseflow.subjects where id = 'empty'"))

	asStudent(t, room.world, room.editor.ID, func(tx pgx.Tx) {
		assert.Zero(t, affected(t, tx, "update courseflow.syllabuses set label = 'x' where subject_id = 'empty'"))
	})
}

// Changing the id in a row is not a way into what somebody may not write.
func TestAnEditorCannotReachAnotherCourseOrSubject(t *testing.T) {
	t.Parallel()

	room := newClassroom(t)
	mine := room.note["os_full true"].String()
	draft := room.note["cn_full false"].String()
	// "partial" edits os_full and cn_full, and neither of os_gate's notes.
	other := room.note["os_gate false"].String()

	asStudent(t, room.world, room.partial.ID, func(tx pgx.Tx) {
		assert.False(t, attempt(t.Context(), t, tx,
			"update courseflow.material set course_id = 'os_gate' where id = '"+mine+"'"), "moves material away")
		assert.False(t, attempt(
			t.Context(),
			t,
			tx,
			`insert into courseflow.material
				(course_id, kind, title, markdown, published, version, position, updated_at)
			values ('os_gate', 'note', 'x', 'x', true, 1, 9, now())`,
		), "publishes into another course")
		assert.False(t, attempt(t.Context(), t, tx,
			"update courseflow.topics set subject_id = 'cn' where subject_id = 'os'"), "moves a topic")
		assert.False(t, attempt(t.Context(), t, tx,
			"update courseflow.units set subject_id = 'cn' where subject_id = 'os'"), "moves a unit")
		assert.Zero(t, affected(t, tx,
			"update courseflow.catalog_courses set subject_id = 'cn' where id = 'os_gate'"), "moves a course")
		assert.Zero(t, affected(t, tx, "update courseflow.material set published = true where id = $1", other))
		assert.Zero(t, affected(t, tx, "delete from courseflow.material where id = $1", other))
	})

	assert.Equal(t, 1, room.rows(t, room.partial, "select 1 from courseflow.material where id = $1", draft),
		"reads the drafts of their own")
	assert.Zero(t, room.rows(t, room.partial, "select 1 from courseflow.material where id = $1", other),
		"reads the drafts of another course")
	assert.Zero(t, room.rows(t, room.tests, "select 1 from courseflow.material where not published"))
}

func TestAnEditorCannotSeeWhoHasTheCourseOrChangeTheCatalogue(t *testing.T) {
	t.Parallel()

	room := newClassroom(t)

	assert.Zero(t, room.rows(t, room.editor, "select 1 from courseflow.course_members"))
	assert.Equal(t, 3, room.rows(t, room.editor, "select 1 from courseflow.course_editors"), "their own")
	assert.Equal(t, 1, room.rows(t, room.editor, "select 1 from courseflow.users"), "themselves")

	asStudent(t, room.world, room.editor.ID, func(tx pgx.Tx) {
		for _, sql := range []string{
			"update courseflow.catalog_courses set visibility = 'everyone'",
			"update courseflow.subjects set name = 'x'",
			"delete from courseflow.course_members",
			"delete from courseflow.course_editors",
			"update courseflow.course_editors set tests = true",
		} {
			assert.Zero(t, affected(t, tx, sql), sql)
		}

		for _, sql := range []string{
			`insert into courseflow.course_members (user_id, course_id) values (gen_random_uuid(), 'os_full')`,
			fmt.Sprintf(`insert into courseflow.course_editors
				values ('%s', 'adc', true, false, true)`, room.editor.ID),
			`insert into courseflow.subjects (id, name, short, slot) values ('x', 'x', 'x', 1)`,
			`insert into courseflow.catalog_courses (id, position, name, colour, subject_id)
				values ('x', 99, 'x', '#123456', 'os')`,
		} {
			assert.False(t, attempt(t.Context(), t, tx, sql), sql)
		}
	})
}

func TestAnEditorWritesOnlyWhatTheyDidIntoTheAuditLog(t *testing.T) {
	t.Parallel()

	room := newClassroom(t)
	note := room.note["os_full true"].String()
	add := func(person identity.Person, action, target string) error {
		return room.as(t, person, func(ctx context.Context, store ports.AppStore) error {
			return store.AddAudit(ctx, ports.AuditEntry{Action: action, Target: target})
		})
	}

	require.NoError(t, add(room.editor, "material.add", note))
	require.NoError(t, add(room.editor, "syllabus.change", "os"))
	require.Error(t, add(room.editor, "course.give", note))
	require.Error(t, add(room.tests, "material.add", note))
	require.Error(t, add(room.student, "material.add", note))
}

// Row level security lets an order change no row of a course where the switch is not held, which is no success.
func TestAnOrderThatCannotBeWrittenIsRefused(t *testing.T) {
	t.Parallel()

	room := newClassroom(t)
	ids := []uuid.UUID{room.note["os_gate true"], room.note["os_gate false"]}

	err := room.as(t, room.partial, func(ctx context.Context, store ports.AppStore) error {
		return store.OrderMaterial(ctx, "os_gate", ids)
	})

	require.ErrorIs(t, err, ports.ErrNotFound)
}

func TestAStudentsProgressIsOnlyForWhatTheyCanSeeAndOnlyTheirs(t *testing.T) {
	t.Parallel()

	room := newClassroom(t)
	id := room.student.ID.String()
	insert := func(material string) string {
		return fmt.Sprintf(`insert into courseflow.material_progress (user_id, material_id, status, updated_at)
			values ('%s', '%s', 'completed', now())`, id, room.note[material])
	}

	asStudent(t, room.world, room.student.ID, func(tx pgx.Tx) {
		assert.True(t, attempt(t.Context(), t, tx, insert("os_full true")))
		assert.False(t, attempt(t.Context(), t, tx, insert("os_full false")), "a draft")
		assert.False(t, attempt(t.Context(), t, tx, insert("os_gate true")), "another course")
	})

	asStudent(t, room.world, room.stranger.ID, func(tx pgx.Tx) {
		assert.False(t, attempt(t.Context(), t, tx, insert("os_full true")), "in another's name")
	})

	room.exec(t, insert("os_full true"))
	assert.Zero(t, room.rows(t, room.owner, "select 1 from courseflow.material_progress"), "not even the owner")

	room.exec(t, "update courseflow.users set status = 'suspended' where id = $1", id)
	asStudent(t, room.world, room.student.ID, func(tx pgx.Tx) {
		assert.Zero(t, affected(t, tx, "update courseflow.material_progress set status = 'not_started'"))
	})
}

func TestASuspendedEditorWritesNothing(t *testing.T) {
	t.Parallel()

	room := newClassroom(t)
	room.exec(t, "update courseflow.users set status = 'suspended' where id = $1", room.editor.ID.String())

	asStudent(t, room.world, room.editor.ID, func(tx pgx.Tx) {
		assert.Zero(t, affected(t, tx, "update courseflow.material set title = 'x'"))
		assert.Zero(t, affected(t, tx, "update courseflow.topics set title = 'x'"))
	})
}

// The functions that see every course answer for the person asking and nobody else.
func TestTheFunctionsSayNothingAboutOtherPeople(t *testing.T) {
	t.Parallel()

	room := newClassroom(t)

	assert.Zero(t, room.rows(t, room.stranger, "select courseflow.readable_subjects()"))
	assert.Zero(t, room.rows(t, room.stranger, "select courseflow.editable_subjects()"))
	assert.Zero(t, room.rows(t, room.stranger, "select courseflow.material_courses()"))
	assert.Zero(t, room.rows(t, room.stranger, "select courseflow.subject_courses()"))
	assert.Equal(t, 1, room.rows(t, room.editor, "select courseflow.editable_subjects()"))
	assert.Zero(t, room.rows(t, room.stranger, "select courseflow.taken_topics(array['os-pdf-u1-t1'])"))
	assert.Equal(t, 1, room.rows(t, room.editor, "select courseflow.taken_topics(array['os-pdf-u1-t1'])"))
	// All of a readable subject's courses, also the hidden ones.
	assert.Equal(t, 3, room.rows(t, room.student, "select courseflow.subject_courses()"))
}

// Cedar is asked first and row level security checks again, so the two have to say the same.
func TestCedarAndSQLAnswerTheSame(t *testing.T) {
	t.Parallel()

	room := newClassroom(t)
	room.exec(t, "insert into courseflow.subjects (id, name, short, slot) values ('empty', 'E', 'E', 1)")
	room.exec(t, "update courseflow.catalog_courses set visibility = 'everyone' where id = 'adc'")

	authorizer, err := cedar.New()
	require.NoError(t, err)

	allows := func(viewer access.Viewer, action access.Action, on access.Resource) bool {
		may, failed := authorizer.Allows(t.Context(), viewer, action, on)
		require.NoError(t, failed)

		return may
	}

	var subjects []access.Subject

	room.do(t, room.owner, func(ctx context.Context, store ports.AppStore) error {
		subjects, err = store.ListSubjects(ctx)

		return err
	})
	require.Len(t, subjects, 6)

	grades := room.grader(t)
	people := []identity.Person{
		room.owner, room.editor, room.partial, room.tests, grades, room.student, room.stranger,
	}

	for _, person := range people {
		viewer := room.viewerOf(t, person)

		var listed []access.Subject

		room.do(t, person, func(ctx context.Context, store ports.AppStore) error {
			listed, err = store.ListSubjects(ctx)

			return err
		})

		for _, subject := range subjects {
			name := person.Email.Reveal() + " " + subject.ID
			read := slices.ContainsFunc(listed, func(s access.Subject) bool { return s.ID == subject.ID })
			assert.Equal(t, allows(viewer, access.ActionReadSubject, subject), read, "reads %s", name)

			edits := room.rows(t, person,
				"select 1 from courseflow.editable_subjects() as e (id) where e.id = $1", subject.ID) > 0
			assert.Equal(t, allows(viewer, access.ActionEditSyllabus, subject), edits, "edits %s", name)

			for _, course := range subject.Courses {
				sees := room.rows(t, person, "select 1 from courseflow.catalog_courses where id = $1", course.ID) > 0
				assert.Equal(t, allows(viewer, access.ActionReadCourse, course), sees, "%s sees %s", name, course.ID)

				writes := room.rows(t, person,
					"select 1 from courseflow.material_courses() as m (id) where m.id = $1", course.ID) > 0
				assert.Equal(t, allows(viewer, access.ActionEditCourseMaterial, course), writes,
					"%s writes %s", name, course.ID)
			}
		}
	}
}

// grader holds only the grades switch.
func (c *classroom) grader(t *testing.T) identity.Person {
	t.Helper()

	return c.world.editor(t, "grades@example.com", access.CourseGrant{Grades: true}, "os_gate", "cn_full")
}

// viewerOf is what signing in would know of the person.
//
//nolint:gocritic // Tests pass people by value, as the port does.
func (c *classroom) viewerOf(t *testing.T, person identity.Person) access.Viewer {
	t.Helper()

	found, err := c.admin.Query(t.Context(), `
		select course_id, bool_or(student), bool_or(material), bool_or(tests), bool_or(grades) from (
			select course_id, true as student, false as material, false as tests, false as grades
			from courseflow.course_members where user_id = $1
			union all
			select course_id, false, material, tests, grades from courseflow.course_editors where user_id = $1
		) held group by course_id`, person.ID.String())
	require.NoError(t, err)

	viewer := access.Viewer{ID: person.ID, Role: person.Role, Courses: map[string]access.CourseGrant{}}

	var (
		course string
		grant  access.CourseGrant
	)

	_, err = pgx.ForEachRow(found, []any{&course, &grant.Student, &grant.Material, &grant.Tests, &grant.Grades},
		func() error {
			viewer.Courses[course] = grant

			return nil
		})
	require.NoError(t, err)

	return viewer
}
