//go:build integration && devtools

// cspell:words testpackage nptel

package bootstrap //nolint:testpackage // It needs the whole-API harness, which is in this package.

// Who may do what with courses, syllabuses and material: through the whole API, and in the database itself. The
// website's operations are not saved yet, so these send their own, which only a devtools build takes.

import (
	"encoding/json"
	"maps"
	"net/http"
	"slices"
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// query sends a document of the test's own.
func (b *browser) query(t *testing.T, document string, variables map[string]any) answer {
	t.Helper()

	return b.send(t, http.MethodPost, "/api/graphql", map[string]any{"query": document, "variables": variables})
}

// must runs a document that has to work, and reads one of its fields.
func (b *browser) must(t *testing.T, document string, variables map[string]any, field string, into any) {
	t.Helper()

	got := b.query(t, document, variables)
	require.Empty(t, got.code(t), "%s: %s", document, got.body)

	var shape struct {
		Data map[string]json.RawMessage `json:"data"`
	}

	got.decode(t, &shape)
	require.NoError(t, json.Unmarshal(shape.Data[field], into), got.body)
}

const (
	// Every course is asked for with its subject and the subject's courses, which is where a hidden one would show.
	courseFields = `{ id name can { manage editMaterial }
		subject { id can { editSyllabus } courses { id subject { id courses { id } } } } }`
	ofSubject      = `{ id name subject { id courses { id } } }`
	materialFields = `{ id title markdown published version course ` + courseFields + ` }`
	syllabusFields = `{ version subject { id courses { id name } } units { id topics { id title name } } }`
)

// classCast is a subject with three assigned courses, one course of another subject, and somebody for each part.
type classCast struct {
	*journey

	actors map[string]*browser
	ids    map[string]string
	// The courses each may see, and the notes of os_full (published and draft), os_gate and cn_full.
	visible                              map[string][]string
	published, draft, sibling, elsewhere string
	unit, topic                          string
}

func everyCourse() []string {
	return []string{
		"se_nptel", "cn_full", "os_full", "adc_ef", "ab_dsa_algo", "adc", "os_gate", "os_yt", "cn_yt", "striver",
		"ab_yt_only",
	}
}

func newClassCast(t *testing.T) *classCast {
	t.Helper()

	story := &journey{system: newSystem(t)}
	story.ownerSignsIn(t)

	room := &classCast{
		journey: story,
		actors:  map[string]*browser{"owner": story.owner, "signed out": story.browser()},
		ids:     map[string]string{},
		visible: map[string][]string{
			"owner": everyCourse(), "editor of all": {"os_full", "os_gate", "os_yt"}, "editor of one": {"os_full"},
			"tests only": {"os_full"}, "grades only": {"os_full"}, "student": {"os_full"}, "stranger": {},
		},
	}

	for name, mail := range map[string]string{
		"editor of all": "canary.all@example.com", "editor of one": "canary.one@example.com",
		"tests only": "canary.tests@example.com", "grades only": "canary.grades@example.com",
		"student": "canary.pupil@example.com", "stranger": "canary.stranger@example.com",
		"suspended": "canary.suspended@example.com",
	} {
		who := story.member(t, mail)
		room.actors[name], room.ids[name] = who.browser, who.id
	}

	room.exec(t, "update courseflow.catalog_courses set visibility = 'assigned'")
	// Everybody came with os_full. Only the student and the suspended person keep it.
	room.exec(t, "delete from courseflow.course_members where user_id <> all($1)",
		[]string{room.ids["student"], room.ids["suspended"]})

	editor := func(who string, material, tests, grades bool, courses ...string) {
		for _, course := range courses {
			var done any

			room.owner.must(t, `mutation($input: CourseEditorInput!) { setCourseEditor(input: $input) { id } }`,
				map[string]any{"input": map[string]any{
					"courseId": course, "personId": room.ids[who],
					"material": material, "tests": tests, "grades": grades,
				}}, "setCourseEditor", &done)
		}
	}
	editor("editor of all", true, false, false, "os_full", "os_gate", "os_yt")
	editor("editor of one", true, false, false, "os_full")
	editor("tests only", false, true, false, "os_full")
	editor("grades only", false, false, true, "os_full")
	editor("suspended", true, true, true, "os_full")

	var done any

	room.owner.data(t, "SuspendPerson", map[string]any{"id": room.ids["suspended"]}, "suspendPerson", &done)
	room.owner.data(t, "SetFeatureFlag", map[string]any{"name": "COURSE_MATERIAL", "enabled": true},
		"setFeatureFlag", &done)

	room.published = room.publishedNote(t, "os_full")
	room.draft = room.draftNote(t, "os_full")
	room.sibling = room.publishedNote(t, "os_gate")
	room.elsewhere = room.publishedNote(t, "cn_full")

	var syllabus struct {
		Units []shownUnit
	}

	room.owner.must(t, `mutation { importSyllabus(input: {subjectId: "os", baseVersion: `+
		room.text(t, "select coalesce(max(version), 0)::text from courseflow.syllabuses where subject_id = 'os'")+
		`, text: "Unit 1: canary unit\ncanary topic"}) `+syllabusFields+` }`, nil, "importSyllabus", &syllabus)
	require.NotEmpty(t, syllabus.Units)
	require.NotEmpty(t, syllabus.Units[0].Topics)
	room.unit, room.topic = syllabus.Units[0].ID, syllabus.Units[0].Topics[0].ID

	return room
}

func (c *classCast) exec(t *testing.T, sql string, args ...any) {
	t.Helper()

	_, err := c.admin.Exec(t.Context(), sql, args...)
	require.NoError(t, err)
}

func (c *classCast) text(t *testing.T, sql string) string {
	t.Helper()

	var found string

	require.NoError(t, c.admin.QueryRow(t.Context(), sql).Scan(&found))

	return found
}

// draftNote has the owner add a note, which nobody else reads yet.
func (c *classCast) draftNote(t *testing.T, course string) string {
	t.Helper()

	var added struct{ ID string }

	c.owner.must(t, `mutation($input: AddMaterialInput!) { addMaterial(input: $input) { id } }`,
		map[string]any{"input": map[string]any{
			"courseId": course, "kind": "NOTE", "title": "canary note", "markdown": "canary words",
		}}, "addMaterial", &added)

	return added.ID
}

// publishedNote has the owner add a note and publish it.
func (c *classCast) publishedNote(t *testing.T, course string) string {
	t.Helper()

	id := c.draftNote(t, course)

	var done any

	c.owner.must(t, `mutation($id: UUID!) { setMaterialPublished(id: $id, published: true) { id } }`,
		map[string]any{"id": id}, "setMaterialPublished", &done)

	return id
}

// asked is one field of the schema, what to ask it with, and what each person is answered. Somebody left out of
// `want` is answered `otherwise`. An empty code is an answer.
type asked struct {
	field, document string
	variables       map[string]any
	otherwise       string
	want            map[string]string
}

// signedIn are the people with a session. The owner is last, as some of what the owner may ask changes things.
func signedIn() []string {
	return []string{
		"editor of all", "editor of one", "tests only", "grades only", "student", "stranger", "owner",
	}
}

func only(code string, who ...string) map[string]string {
	all := map[string]string{}
	for _, name := range who {
		all[name] = code
	}

	return all
}

func with(all ...map[string]string) map[string]string {
	out := map[string]string{}

	for _, one := range all {
		maps.Copy(out, one)
	}

	return out
}

// courseFieldsOfTheGrid are the fields about one course: the owner's, for a course that the named people see.
func ownerOfCourse(field, document string, variables map[string]any, owner string, seeing ...string) asked {
	return asked{
		field: field, document: document, variables: variables, otherwise: "NOT_FOUND",
		want: with(only("NOT_ALLOWED", seeing...), only(owner, "owner")),
	}
}

// grid is every query and mutation of courses, syllabuses and material. What would change something for somebody who
// is allowed is asked with an old version or a value that is refused later, so that the answer shows they got through.
func (c *classCast) grid() []asked {
	course := func(id string) map[string]any { return map[string]any{"id": id} }
	// What the owner gives the stranger in one row is taken back in a later one.
	person := func(course string) map[string]any {
		return map[string]any{"c": course, "p": c.ids["stranger"]}
	}
	allOfOS := []string{"editor of all", "editor of one", "tests only", "grades only", "student"}
	// Who sees os_full but may not change its material, and who may.
	reading := []string{"tests only", "grades only", "student"}
	writing := []string{"owner", "editor of all", "editor of one"}
	// Who may edit the syllabus of os.
	editing := []string{"owner", "editor of all"}
	notEditing := []string{"editor of one", "tests only", "grades only", "student"}

	ownerOnlyApp := func(field, document, owner string) asked {
		return asked{
			field: field, document: document, otherwise: "NOT_ALLOWED",
			want: only(owner, "owner"),
		}
	}
	syllabus := func(field, document string, variables map[string]any, allowed string) []asked {
		missing := map[string]any{}
		maps.Copy(missing, variables)

		missing["s"] = "no-such-subject"

		return []asked{
			{
				field: field, document: document, variables: variables, otherwise: "NOT_FOUND",
				want: with(only("NOT_ALLOWED", notEditing...), only(allowed, editing...)),
			},
			{field: field, document: document, variables: missing, otherwise: "NOT_FOUND"},
		}
	}
	materialOf := func(field, document string, variables func(id string) map[string]any, onPublished string) []asked {
		// A published note of os_full: those who read it are told they may not change it.
		return []asked{
			{
				field: field, document: document, variables: variables(c.published), otherwise: "NOT_FOUND",
				want: with(only("NOT_ALLOWED", reading...), only(onPublished, writing...)),
			},
			// A draft is not there for somebody who may not change it.
			{
				field: field, document: document, variables: variables(c.draft), otherwise: "NOT_FOUND",
				want: only(onPublished, writing...),
			},
			{
				field: field, document: document, variables: variables(c.sibling), otherwise: "NOT_FOUND",
				want: only(onPublished, editing...),
			},
			{
				field: field, document: document, variables: variables(uuid.New().String()),
				otherwise: "NOT_FOUND",
			},
		}
	}

	rows := []asked{
		{field: "courses", document: `{ courses ` + courseFields + ` }`},
		{field: "managedCourses", document: `{ managedCourses ` + courseFields + ` }`},
		{
			field: "course", document: `query($id: ID!) { course(id: $id) ` + courseFields + ` }`,
			variables: course("os_full"), otherwise: "", want: only("NOT_FOUND", "stranger"),
		},
		{
			field: "course", document: `query($id: ID!) { course(id: $id) ` + courseFields + ` }`,
			variables: course("os_gate"), otherwise: "NOT_FOUND", want: only("", editing...),
		},
		{
			field: "course", document: `query($id: ID!) { course(id: $id) ` + courseFields + ` }`,
			variables: course("no_such"), otherwise: "NOT_FOUND",
		},
		ownerOnlyApp("subjects", `{ subjects { id courses `+ofSubject+` } }`, ""),
		ownerOnlyApp("createCourse", `mutation { createCourse(input: {name: "canary new", colour: "#123456",
			subjectId: "no-such-subject"}) { id } }`, "NOT_FOUND"),
		ownerOnlyApp("updateSubject", `mutation { updateSubject(id: "os", input: {name: "Operating Systems",
			short: "OS"}) { id courses `+ofSubject+` } }`, ""),
		ownerOnlyApp("updateSubject", `mutation { updateSubject(id: "no-such", input: {name: "n", short: "s"})
			{ id } }`, "NOT_FOUND"),
		{
			field:    "library",
			document: `{ library { id status course ` + courseFields + ` } }`,
		},
	}

	for _, one := range []struct {
		field, document string
		variables       func(course string) map[string]any
	}{
		{"courseStudents", `query($c: ID!) { courseStudents(courseId: $c) { total nodes { id courses ` +
			courseFields + ` } } }`, func(id string) map[string]any { return map[string]any{"c": id} }},
		{"courseEditors", `query($c: ID!) { courseEditors(courseId: $c) { material person { id courses ` +
			courseFields + ` } } }`, func(id string) map[string]any { return map[string]any{"c": id} }},
		{
			"updateCourse", `mutation($c: ID!) { updateCourse(id: $c, input: {}) ` + courseFields + ` }`,
			func(id string) map[string]any { return map[string]any{"c": id} },
		},
		{"giveCourse", `mutation($c: ID!, $p: UUID!) { giveCourse(courseId: $c, personIds: [$p]) ` +
			courseFields + ` }`, person},
		{"takeCourse", `mutation($c: ID!, $p: UUID!) { takeCourse(courseId: $c, personId: $p) ` +
			courseFields + ` }`, person},
		{
			"setCourseEditor", `mutation($c: ID!, $p: UUID!) { setCourseEditor(input: {courseId: $c, personId: $p,
			material: false, tests: false, grades: false}) ` + courseFields + ` }`,
			func(id string) map[string]any { return map[string]any{"c": id, "p": c.ids["stranger"]} },
		},
	} {
		rows = append(
			rows,
			ownerOfCourse(one.field, one.document, one.variables("os_full"), "", allOfOS...),
			ownerOfCourse(one.field, one.document, one.variables("os_gate"), "", "editor of all"),
			asked{
				field:     one.field,
				document:  one.document,
				variables: one.variables("no_such"),
				otherwise: "NOT_FOUND",
			},
		)
	}

	rows = append(rows, asked{
		field: "syllabus", document: `query($s: ID!) { syllabus(subjectId: $s) ` + syllabusFields + ` }`,
		variables: map[string]any{"s": "os"}, want: only("NOT_FOUND", "stranger"),
	}, asked{
		field: "syllabus", document: `query($s: ID!) { syllabus(subjectId: $s) ` + syllabusFields + ` }`,
		variables: map[string]any{"s": "no-such-subject"}, otherwise: "NOT_FOUND",
	})
	rows = append(rows, syllabus("receivedSyllabi",
		`query($s: ID!) { receivedSyllabi(subjectId: $s) { id rawText units { topics { title } } } }`,
		map[string]any{"s": "os"}, "")...)
	rows = append(rows, syllabus("previewSyllabus",
		`query($s: ID!) { previewSyllabus(subjectId: $s, text: "Unit 1\ncanary") { units { title } } }`,
		map[string]any{"s": "os"}, "")...)

	const old = `, baseVersion: 999999`
	for field, document := range map[string]string{
		"importSyllabus": `mutation($s: ID!) { importSyllabus(input: {subjectId: $s` + old +
			`, text: "Unit 1\ncanary"}) { version } }`,
		"removeSyllabus": `mutation($s: ID!) { removeSyllabus(subjectId: $s` + old + `) { id } }`,
		"changeSyllabus": `mutation($s: ID!) { changeSyllabus(subjectId: $s` + old +
			`, change: {deleteUnit: "no-such"}) { version } }`,
		"mergeRepeatedTopics": `mutation($s: ID!) { mergeRepeatedTopics(subjectId: $s` + old + `) { version } }`,
		"undoMerge":           `mutation($s: ID!) { undoMerge(subjectId: $s` + old + `) { version } }`,
	} {
		rows = append(rows, syllabus(field, document, map[string]any{"s": "os"}, "CONFLICT")...)
	}

	list := `query($c: ID!) { courseMaterial(courseId: $c) ` + materialFields + ` }`
	rows = append(
		rows,
		asked{
			field: "courseMaterial", document: list, variables: map[string]any{"c": "os_full"}, otherwise: "NOT_FOUND",
			want: with(only("NOT_ALLOWED", reading...), only("", writing...)),
		},
		asked{
			field: "courseMaterial", document: list, variables: map[string]any{"c": "os_gate"}, otherwise: "NOT_FOUND",
			want: only("", editing...),
		},
		asked{
			field:     "courseMaterial",
			document:  list,
			variables: map[string]any{"c": "no_such"},
			otherwise: "NOT_FOUND",
		},
	)

	add := `mutation($c: ID!) { addMaterial(input: {courseId: $c, kind: NOTE, title: "canary", markdown: "m"}) ` +
		materialFields + ` }`
	rows = append(rows,
		asked{
			field: "addMaterial", document: add, variables: map[string]any{"c": "os_full"}, otherwise: "NOT_FOUND",
			want: with(only("NOT_ALLOWED", reading...), only("", writing...)),
		},
		asked{field: "addMaterial", document: add, variables: map[string]any{"c": "no_such"}, otherwise: "NOT_FOUND"},
	)

	id := func(id string) map[string]any { return map[string]any{"id": id} }
	rows = append(rows, materialOf("updateMaterial", `mutation($id: UUID!) { updateMaterial(input: {id: $id,
		baseVersion: 999, title: "canary"}) `+materialFields+` }`, id, "CONFLICT")...)
	rows = append(rows, materialOf("moveMaterial", `mutation($id: UUID!) { moveMaterial(id: $id, direction: UP) `+
		materialFields+` }`, id, "")...)
	// A material that was not deleted cannot be brought back.
	rows = append(rows, materialOf("restoreMaterial", `mutation($id: UUID!) { restoreMaterial(id: $id) `+
		materialFields+` }`, id, "NOT_FOUND")...)

	// To whoever may not edit the course's material, none of it is there.
	item := `query($id: UUID!) { materialItem(id: $id) ` + materialFields + ` }`
	rows = append(rows,
		asked{
			field: "materialItem", document: item, variables: id(c.published), otherwise: "NOT_FOUND",
			want: only("", writing...),
		},
		asked{
			field: "materialItem", document: item, variables: id(c.draft), otherwise: "NOT_FOUND",
			want: only("", writing...),
		},
		asked{
			field: "materialItem", document: item, variables: id(c.sibling), otherwise: "NOT_FOUND",
			want: only("", editing...),
		},
		asked{field: "materialItem", document: item, variables: id(uuid.New().String()), otherwise: "NOT_FOUND"},
	)

	read := `query($id: UUID!) { libraryMaterial(id: $id) { id markdown course ` + courseFields + ` } }`
	status := `mutation($id: UUID!) { setMaterialStatus(id: $id, status: COMPLETED) { id status course ` +
		courseFields + ` } }`

	for field, document := range map[string]string{"libraryMaterial": read, "setMaterialStatus": status} {
		rows = append(rows,
			asked{field: field, document: document, variables: id(c.published), want: only("NOT_FOUND", "stranger")},
			// A draft is in nobody's library, not even the owner's.
			asked{field: field, document: document, variables: id(c.draft), otherwise: "NOT_FOUND"},
			asked{
				field: field, document: document, variables: id(c.sibling), otherwise: "NOT_FOUND",
				want: only("", editing...),
			},
			asked{field: field, document: document, variables: id(uuid.New().String()), otherwise: "NOT_FOUND"},
		)
	}

	return rows
}

// lastly are the changes that would take something away from the rows above, so they are asked after them: each person
// who may gets a note of their own to publish and delete.
func (c *classCast) publishingAndDeleting(t *testing.T) {
	t.Helper()

	fields := map[string]string{
		"setMaterialPublished": `mutation($id: UUID!) { setMaterialPublished(id: $id, published: false) ` +
			materialFields + ` }`,
		"deleteMaterial": `mutation($id: UUID!) { deleteMaterial(id: $id) ` + materialFields + ` }`,
	}

	for field, document := range fields {
		for _, who := range signedIn() {
			got := c.actors[who].query(t, document, map[string]any{"id": c.draft})
			if slices.Contains([]string{"owner", "editor of all", "editor of one"}, who) {
				continue
			}

			assert.Equal(t, "NOT_FOUND", got.code(t), "%s runs %s: %s", who, field, got.body)
		}
	}

	for _, who := range []string{"owner", "editor of all", "editor of one"} {
		own := c.publishedNote(t, "os_full")
		for _, field := range []string{"setMaterialPublished", "deleteMaterial"} {
			got := c.actors[who].query(t, fields[field], map[string]any{"id": own})
			assert.Empty(t, got.code(t), "%s runs %s: %s", who, field, got.body)
		}
	}

	for _, who := range []string{"tests only", "grades only", "student"} {
		got := c.actors[who].query(t, fields["deleteMaterial"], map[string]any{"id": c.published})
		assert.Equal(t, "NOT_ALLOWED", got.code(t), "%s: %s", who, got.body)
	}
}

// showsOnly checks that an answer names no course that the person may not see.
func (c *classCast) showsOnly(t *testing.T, who string, got answer, why string) {
	t.Helper()

	for _, course := range everyCourse() {
		if !slices.Contains(c.visible[who], course) {
			assert.NotContains(t, got.body, `"`+course+`"`, "%s is shown a hidden course: %s", who, why)
		}
	}
}

func TestEveryCourseFieldForEveryKindOfCaller(t *testing.T) {
	t.Parallel()

	room := newClassCast(t)
	rows := room.grid()
	refusals := refusalsSeen{}

	// The owner is the last of signedIn, as some of what the owner may ask changes things.
	for _, who := range append(signedIn(), "suspended", "signed out") {
		for index := range rows {
			// Fewer than the burst that one person has.
			if index%40 == 0 {
				room.freshAllowances()
			}

			room.ask(t, who, &rows[index], refusals)
		}
	}

	for who, bodies := range refusals {
		assert.Len(t, bodies, 1, "%s tells what is hidden from what is missing: %v", who, bodies)
	}

	room.freshAllowances()
	room.publishingAndDeleting(t)
	room.everyFieldHasARow(t, rows)
	room.whatEachSeesInTheLists(t)
	room.theDatabaseAgrees(t)
}

// refusalsSeen are the different NOT_FOUND answers that each person was given by each field.
type refusalsSeen map[string]map[string]bool

// ask puts one row of the grid to one person.
func (c *classCast) ask(t *testing.T, who string, row *asked, refusals refusalsSeen) {
	t.Helper()

	want, isNamed := row.want[who]
	if !isNamed {
		want = row.otherwise
	}

	inside := who != "suspended" && who != "signed out"
	if !inside {
		want = "SIGNED_OUT"
	}

	got := c.actors[who].query(t, row.document, row.variables)
	assert.Equal(t, want, got.code(t), "%s runs %s with %v: %s", who, row.field, row.variables, got.body)

	if inside {
		c.showsOnly(t, who, got, row.field)
	} else {
		assert.NotContains(t, got.body, "canary", "%s runs %s", who, row.field)
	}

	// A refusal says the same about something hidden as about something that is not there.
	if want == "NOT_FOUND" {
		key := who + " " + row.field
		if refusals[key] == nil {
			refusals[key] = map[string]bool{}
		}

		refusals[key][got.body] = true
	}
}

type schemaType struct{ Fields []schemaField }

type schemaField struct{ Name string }

// permissions is what a page is told it may offer.
type permissions struct {
	OpenAdmin, ManageCourses, CreateCourses, Manage, EditMaterial, EditSyllabus bool
}

type withPermissions struct{ Can permissions }

// everyFieldHasARow asks the schema, so that a new field cannot be left out of the grid.
func (c *classCast) everyFieldHasARow(t *testing.T, rows []asked) {
	t.Helper()

	// These two are asked in publishingAndDeleting.
	covered := make([]string, 0, len(rows)+2)
	covered = append(covered, "setMaterialPublished", "deleteMaterial")

	for index := range rows {
		covered = append(covered, rows[index].field)
	}

	// What the other grid has, in api_access_security_test.go.
	elsewhere := []string{
		"viewer", "updateProfile", "people", "invites", "featureFlags", "previewPeopleUpload", "invitePeople",
		"createClassLink", "revokeInvite", "createSignInLink", "suspendPerson", "restorePerson", "signOutPerson",
		"removePerson", "setFeatureFlag", "setFeatureFlagException", "removeFeatureFlagException",
	}

	var schema struct {
		QueryType, MutationType schemaType
	}

	c.owner.must(t, `{ __schema { queryType { fields { name } } mutationType { fields { name } } } }`, nil,
		"__schema", &schema)

	for _, field := range append(schema.QueryType.Fields, schema.MutationType.Fields...) {
		assert.True(t, slices.Contains(covered, field.Name) || slices.Contains(elsewhere, field.Name),
			"%s needs a row in a grid", field.Name)
	}
}

type named struct {
	ID string `json:"id"`
}

func idsOf(all []named) []string {
	ids := make([]string, 0, len(all))
	for _, one := range all {
		ids = append(ids, one.ID)
	}

	slices.Sort(ids)

	return ids
}

// whatEachSeesInTheLists checks what is in the lists, and what the page is told it may offer.
func (c *classCast) whatEachSeesInTheLists(t *testing.T) {
	t.Helper()

	managed := map[string][]string{
		"owner": everyCourse(), "editor of all": {"os_full", "os_gate", "os_yt"}, "editor of one": {"os_full"},
		"tests only": {"os_full"}, "grades only": {"os_full"}, "student": {}, "stranger": {},
	}

	for _, who := range signedIn() {
		var courses, admin []named

		c.actors[who].must(t, `{ courses { id } }`, nil, "courses", &courses)
		assert.ElementsMatch(t, c.visible[who], idsOf(courses), who)
		c.actors[who].must(t, `{ managedCourses { id } }`, nil, "managedCourses", &admin)
		assert.ElementsMatch(t, managed[who], idsOf(admin), who)

		var library []struct{ Course named }

		c.actors[who].must(t, `{ library { course { id } } }`, nil, "library", &library)

		for _, one := range library {
			assert.Contains(t, c.visible[who], one.Course.ID, who)
		}

		var found withPermissions

		c.actors[who].must(t, `{ viewer { can { openAdmin manageCourses createCourses } } }`, nil, "viewer", &found)
		assert.Equal(t, len(managed[who]) > 0, found.Can.ManageCourses, who)
		assert.Equal(t, len(managed[who]) > 0, found.Can.OpenAdmin, who)
		assert.Equal(t, who == "owner", found.Can.CreateCourses, who)

		if who == "stranger" {
			continue
		}

		var course struct {
			Can     permissions
			Subject withPermissions
		}

		c.actors[who].must(t, `{ course(id: "os_full") { can { manage editMaterial }
			subject { can { editSyllabus } } } }`, nil, "course", &course)
		assert.Equal(t, who == "owner", course.Can.Manage, who)
		assert.Equal(t, who == "owner" || who == "editor of all" || who == "editor of one",
			course.Can.EditMaterial, who)
		assert.Equal(t, who == "owner" || who == "editor of all", course.Subject.Can.EditSyllabus, who)
	}
}

// theDatabaseAgrees asks the database itself, as the role the app uses, for each person.
func (c *classCast) theDatabaseAgrees(t *testing.T) {
	t.Helper()

	notes := []string{c.published, c.draft, c.sibling, c.elsewhere}
	full := []string{c.published, c.draft}
	all := []string{c.published, c.draft, c.sibling, c.elsewhere}

	for _, one := range []struct {
		who            string
		courses, reads []string
		writes         []string
		syllabus       bool
		editsSyllabus  bool
		owns           bool
	}{
		{
			who: "owner", courses: everyCourse(), reads: all, writes: all,
			syllabus: true, editsSyllabus: true, owns: true,
		},
		{
			who: "editor of all", courses: []string{"os_full", "os_gate", "os_yt"},
			reads: []string{c.published, c.draft, c.sibling}, writes: []string{c.published, c.draft, c.sibling},
			syllabus: true, editsSyllabus: true,
		},
		{who: "editor of one", courses: []string{"os_full"}, reads: full, writes: full, syllabus: true},
		{who: "tests only", courses: []string{"os_full"}, reads: []string{c.published}, syllabus: true},
		{who: "grades only", courses: []string{"os_full"}, reads: []string{c.published}, syllabus: true},
		{who: "student", courses: []string{"os_full"}, reads: []string{c.published}, syllabus: true},
		{who: "stranger"},
		// The API turns them away before this. The database still names the course, as it has since accounts came.
		{who: "suspended", courses: []string{"os_full"}},
		{who: "signed out"},
	} {
		// Read before the role is taken: it is the same connection.
		person := c.personOf(t, one.who)
		tx, err := c.admin.Begin(t.Context())
		require.NoError(t, err)
		_, err = tx.Exec(t.Context(), "set local role courseflow_app")
		require.NoError(t, err)
		_, err = tx.Exec(t.Context(), "select set_config('app.user_id', $1, true)", person)
		require.NoError(t, err)

		ids := func(sql string, args ...any) []string {
			rows, failed := tx.Query(t.Context(), sql, args...)
			require.NoError(t, failed, "%s: %s", one.who, sql)

			found, failed := pgx.CollectRows(rows, pgx.RowTo[string])
			require.NoError(t, failed, "%s: %s", one.who, sql)

			return found
		}

		assert.ElementsMatch(t, one.courses, ids("select id from courseflow.catalog_courses"), one.who)
		assert.ElementsMatch(t, one.reads,
			ids("select id::text from courseflow.material where id::text = any($1)", notes), one.who)
		assert.Equal(t, one.syllabus,
			len(ids("select id from courseflow.topics where subject_id = 'os'")) > 0, one.who)
		assert.ElementsMatch(t, one.writes, ids(
			"update courseflow.material set title = title where id::text = any($1) returning id::text", notes), one.who)
		assert.Equal(t, one.editsSyllabus, len(ids(
			"update courseflow.syllabuses set label = label where subject_id = 'os' returning subject_id")) > 0,
			one.who)
		assert.Equal(t, one.owns, len(ids(
			"update courseflow.catalog_courses set name = name where id = 'os_full' returning id")) > 0, one.who)
		require.NoError(t, tx.Rollback(t.Context()))
	}
}

// personOf is the id the database is given for somebody: none for who is signed out.
func (c *classCast) personOf(t *testing.T, who string) string {
	t.Helper()

	switch who {
	case "owner":
		return c.text(t, "select id::text from courseflow.users where role = 'owner'")
	case "signed out":
		return ""
	default:
		return c.ids[who]
	}
}
