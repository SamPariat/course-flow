//go:build integration && devtools

// cspell:words testpackage ufeff ufffd udfff aalert vbscript mple

package bootstrap //nolint:testpackage // It needs the whole-API harness, which is in this package.

// Ways in that the grid of api_courses_security_test.go does not try: people who lost a right, ids of one subject used
// in another, hostile text and links, the switch, and names that look like others.

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"uuid"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const (
	setEditor = `mutation($c: ID!, $p: UUID!, $m: Boolean!) { setCourseEditor(input: {courseId: $c, personId: $p,
		material: $m, tests: false, grades: false}) { id } }`
	addLinkTo = `mutation($t: String!, $u: String!) { addMaterial(input: {courseId: "os_full", kind: PAGE,
		title: $t, url: $u}) { id url } }`
)

// reaches are what somebody who helps with os_full, or studies it, asks for.
func (c *classCast) reaches() map[string]asking {
	published := map[string]any{"id": c.published}

	return map[string]asking{
		"course":         {`{ course(id: "os_full") { id } }`, nil},
		"syllabus":       {`{ syllabus(subjectId: "os") { version } }`, nil},
		"courseMaterial": {`{ courseMaterial(courseId: "os_full") { id } }`, nil},
		"materialItem":   {`query($id: UUID!) { materialItem(id: $id) { markdown } }`, published},
		"libraryMaterial": {
			`query($id: UUID!) { libraryMaterial(id: $id) { markdown } }`, published,
		},
		"setMaterialStatus": {
			`mutation($id: UUID!) { setMaterialStatus(id: $id, status: COMPLETED) { id } }`, published,
		},
		"updateMaterial": {
			`mutation($id: UUID!) { updateMaterial(input: {id: $id, baseVersion: 1, title: "taken over"}) { id } }`,
			published,
		},
		"changeSyllabus": {
			`mutation { changeSyllabus(subjectId: "os", baseVersion: 1, change: {addUnit: {label: "mine"}})
			{ version } }`, nil,
		},
	}
}

func (c *classCast) reachesNothing(t *testing.T, who *browser, name string) {
	t.Helper()

	for field, ask := range c.reaches() {
		got := who.query(t, ask.document, ask.variables)
		assert.Contains(t, []string{"NOT_FOUND", "SIGNED_OUT"}, got.code(t), "%s runs %s: %s", name, field, got.body)
		assert.NotContains(t, got.body, "canary", "%s runs %s", name, field)
	}
}

func TestSomebodyWhoLostTheirRightReachesNothingMore(t *testing.T) {
	t.Parallel()

	room := newClassCast(t)
	before := room.text(
		t,
		"select concat_ws(' ', (select version from courseflow.syllabuses where subject_id = 'os'), "+
			"(select string_agg(title, ',' order by id) from courseflow.material))",
	)

	// The former editor was never given the course as a student.
	room.owner.must(t, setEditor, map[string]any{"c": "os_full", "p": room.ids["editor of one"], "m": false},
		"setCourseEditor", new(any))
	room.reachesNothing(t, room.actors["editor of one"], "a former editor")

	// The student loses the course.
	room.owner.must(t, `mutation($p: UUID!) { takeCourse(courseId: "os_full", personId: $p) { id } }`,
		map[string]any{"p": room.ids["student"]}, "takeCourse", new(any))
	room.reachesNothing(t, room.actors["student"], "a former student")

	// Somebody who was an owner and is a student again.
	room.exec(t, "update courseflow.users set role = 'owner' where id = $1", room.ids["stranger"])
	room.actors["stranger"].must(t, `{ subjects { id } }`, nil, "subjects", new(any))
	room.exec(t, "update courseflow.users set role = 'student' where id = $1", room.ids["stranger"])
	room.reachesNothing(t, room.actors["stranger"], "a former owner")

	// A removed person, with the session they had.
	stolen := room.actors["editor of all"].copyOf()
	room.owner.data(t, "RemovePerson", map[string]any{"id": room.ids["editor of all"]}, "removePerson", new(any))
	room.reachesNothing(t, stolen, "a removed person")

	after := room.text(t, "select concat_ws(' ', (select version from courseflow.syllabuses where subject_id = 'os'), "+
		"(select string_agg(title, ',' order by id) from courseflow.material))")
	assert.Equal(t, before, after, "somebody changed something")

	for _, who := range []string{"editor of one", "student", "stranger", "editor of all"} {
		tx, err := room.admin.Begin(t.Context())
		require.NoError(t, err)
		_, err = tx.Exec(t.Context(), "set local role courseflow_app")
		require.NoError(t, err)
		_, err = tx.Exec(t.Context(), "select set_config('app.user_id', $1, true)", room.ids[who])
		require.NoError(t, err)

		var seen int

		require.NoError(t, tx.QueryRow(t.Context(), `select
			(select count(*) from courseflow.material) + (select count(*) from courseflow.topics)
			+ (select count(*) from courseflow.subjects)
			+ (select count(*) from courseflow.taken_topics(array(select 'os-pdf-u1-t1')))`).Scan(&seen))
		assert.Zero(t, seen, "%s in SQL", who)
		require.NoError(t, tx.Rollback(t.Context()))
	}
}

func TestIDsOfOneSubjectDoNothingInAnother(t *testing.T) {
	t.Parallel()

	story := newOwner(t)

	var other shownSyllabus

	story.owner.must(t, `mutation($v: Int!) { importSyllabus(input: {subjectId: "cn", baseVersion: $v,
		text: "Unit 1: theirs\n- their topic\n  - with a line"}) `+shownFields+` }`,
		map[string]any{"v": atoi(t, story.versionOf(t, "cn"))}, "importSyllabus", &other)

	mine := story.imported(t, "Unit 1: mine\n- my topic")
	theirUnit, theirTopic := other.Units[0].ID, other.Units[0].Topics[0].ID
	myUnit, myTopic := mine.Units[0].ID, mine.Units[0].Topics[0].ID

	var theirLine string

	require.NoError(t, story.admin.QueryRow(t.Context(),
		"select coalesce((select id from courseflow.subtopics where subject_id = 'cn' limit 1), 'none')").
		Scan(&theirLine))

	for name, change := range map[string]map[string]any{
		"updateUnit":      {"updateUnit": map[string]any{"id": theirUnit, "title": "taken"}},
		"deleteUnit":      {"deleteUnit": theirUnit},
		"moveUnit":        {"moveUnit": map[string]any{"id": theirUnit, "direction": "UP"}},
		"addTopic":        {"addTopic": map[string]any{"unitId": theirUnit, "title": "taken"}},
		"updateTopic":     {"updateTopic": map[string]any{"id": theirTopic, "title": "taken"}},
		"deleteTopic":     {"deleteTopic": theirTopic},
		"moveTopic":       {"moveTopic": map[string]any{"id": theirTopic, "direction": "UP"}},
		"from theirs":     {"moveTopicToUnit": map[string]any{"id": theirTopic, "unitId": myUnit}},
		"into theirs":     {"moveTopicToUnit": map[string]any{"id": myTopic, "unitId": theirUnit}},
		"addSubtopic":     {"addSubtopic": map[string]any{"topicId": theirTopic, "title": "taken"}},
		"updateSubtopic":  {"updateSubtopic": map[string]any{"id": theirLine, "title": "taken"}},
		"deleteSubtopic":  {"deleteSubtopic": theirLine},
		"moveSubtopic":    {"moveSubtopic": map[string]any{"id": theirLine, "direction": "UP"}},
		"a missing topic": {"deleteTopic": "t-" + uuid.New().String()},
	} {
		got := story.owner.query(t, changeDocument, map[string]any{"s": "os", "v": mine.Version, "c": change})
		assert.Equal(t, "NOT_FOUND", got.code(t), "%s: %s", name, got.body)
	}

	var left shownSyllabus

	story.owner.must(t, `{ syllabus(subjectId: "cn") `+shownFields+` }`, nil, "syllabus", &left)
	assert.Equal(t, other, left)
}

// harmlessQuery sends a document and fails when the answer is a failure of the API's own.
func (j *journey) harmlessQuery(t *testing.T, document string, variables map[string]any, what string, value any) {
	t.Helper()

	j.freshAllowances()
	harmless(t, j.owner.query(t, document, variables), what, value)
}

func TestNoFreeTextOfCoursesAnswersWithAFailure(t *testing.T) {
	t.Parallel()

	story := newOwner(t)
	mine := story.imported(t, "Unit 1: mine\n- my topic")
	unit, topic := mine.Units[0].ID, mine.Units[0].Topics[0].ID

	var note struct{ ID string }

	story.owner.must(t, `mutation { addMaterial(input: {courseId: "os_full", kind: NOTE, title: "a",
		markdown: "m"}) { id } }`, nil, "addMaterial", &note)

	texts := append(hostile(), "\ufeff", "a\u2028b", "\U000E0041\U000E0042", "\ufffd\ud7ff", "'; drop table x; --",
		strings.Repeat("\U0001F600", 201), strings.Repeat("(", 2_000), strings.Repeat("a\u0301", 600))

	const change = `mutation($c: SyllabusChangeInput!) { changeSyllabus(subjectId: "os", baseVersion: %v, change: $c)
		{ version } }`

	for _, text := range texts {
		for what, ask := range map[string]asking{
			"course name": {`mutation($t: String!) { createCourse(input: {name: $t, colour: "#123456",
				subjectId: "os"}) { id } }`, nil},
			"course colour": {`mutation($t: String!) { updateCourse(id: "os_full", input: {colour: $t}) { id } }`, nil},
			"new name":      {`mutation($t: String!) { updateCourse(id: "os_full", input: {name: $t}) { id } }`, nil},
			"subject name": {`mutation($t: String!) { createCourse(input: {name: "n", colour: "#123456",
				newSubject: {name: $t, short: "zz"}}) { id } }`, nil},
			"short code": {`mutation($t: String!) { createCourse(input: {name: "n", colour: "#123456",
				newSubject: {name: "n", short: $t}}) { id } }`, nil},
			"renamed": {`mutation($t: String!) { updateSubject(id: "os", input: {name: $t, short: $t}) { id } }`, nil},
			"search":  {`query($t: String!) { courseStudents(courseId: "os_full", search: $t) { total } }`, nil},
			"after":   {`query($t: String!) { courseStudents(courseId: "os_full", after: $t) { total } }`, nil},
			"title": {`mutation($t: String!) { addMaterial(input: {courseId: "os_full", kind: NOTE, title: $t,
				markdown: "m"}) { id } }`, nil},
			"markdown": {`mutation($t: String!) { addMaterial(input: {courseId: "os_full", kind: NOTE, title: "t",
				markdown: $t}) { id } }`, nil},
			"url":     {addLinkTo, map[string]any{"u": text}},
			"url arg": {addLinkTo, map[string]any{"u": "https://example.com/" + text}},
			"label": {`mutation($t: String!) { importSyllabus(input: {subjectId: "se", baseVersion: 999,
				text: "- a", label: $t, fileName: $t}) { version } }`, nil},
			"preview": {`query($t: String!) { previewSyllabus(subjectId: "os", text: $t) { mode } }`, nil},
			"lines":   {`query($t: String!) { previewSyllabus(subjectId: "os", text: $t, mode: LINES) { mode } }`, nil},
			"paragraph": {
				`query($t: String!) { previewSyllabus(subjectId: "os", text: $t, mode: PARAGRAPH) { mode } }`, nil,
			},
		} {
			variables := map[string]any{"t": text}
			if ask.variables != nil {
				variables["u"] = ask.variables["u"]
				variables["t"] = "t"
			}

			story.harmlessQuery(t, ask.document, variables, what, text)
		}

		// The syllabus itself, written by every change and by an import.
		for what, one := range map[string]map[string]any{
			"addUnit":     {"addUnit": map[string]any{"label": text, "title": text}},
			"updateUnit":  {"updateUnit": map[string]any{"id": unit, "label": text, "title": text, "hours": text}},
			"addTopic":    {"addTopic": map[string]any{"unitId": unit, "title": text, "group": text}},
			"updateTopic": {"updateTopic": map[string]any{"id": topic, "number": text, "group": text}},
			"addSubtopic": {"addSubtopic": map[string]any{"topicId": topic, "title": text}},
		} {
			story.harmlessQuery(t, strings.Replace(change, "%v", story.versionOfOS(t), 1),
				map[string]any{"c": one}, what, text)
		}

		story.harmlessQuery(t, `mutation($t: String!) { importSyllabus(input: {subjectId: "cn", baseVersion: `+
			story.versionOf(t, "cn")+`, text: $t}) { version } }`, map[string]any{"t": "Unit 1\n- " + text},
			"imported", text)
		story.harmlessQuery(t, `mutation($t: String, $i: UUID!) { updateMaterial(input: {id: $i, baseVersion: 1,
			title: $t, markdown: $t}) { version } }`, map[string]any{"t": text, "i": note.ID}, "updated note", text)
	}
}

func (j *journey) versionOf(t *testing.T, subject string) string {
	t.Helper()

	var found string

	require.NoError(t, j.admin.QueryRow(t.Context(), `select coalesce(max(version) filter
		(where removed_at is null), 0)::text from courseflow.syllabuses where subject_id = $1`, subject).Scan(&found))

	return found
}

func (j *journey) versionOfOS(t *testing.T) string {
	t.Helper()

	return j.versionOf(t, "os")
}

// bytesOf sends a GraphQL request as it is written, which need not be JSON or UTF-8.
func (b *browser) bytesOf(t *testing.T, body string) answer {
	t.Helper()

	request := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/api/graphql", strings.NewReader(body))
	request.RemoteAddr = b.address
	request.Header.Set("Origin", siteURL)
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set(headerSecret, proxySecret)

	for name, value := range b.cookies {
		request.AddCookie(&http.Cookie{Name: name, Value: value}) //nolint:gosec // What a browser sends back.
	}

	recorder := httptest.NewRecorder()
	b.system.handler.ServeHTTP(recorder, request)

	return answer{status: recorder.Code, header: recorder.Result().Header, body: recorder.Body.String()}
}

func TestOddSyllabusJSONAndOddRequestsAnswerWithoutAFailure(t *testing.T) {
	t.Parallel()

	story := newOwner(t)

	documents := []string{
		strings.Repeat("[", 100_000),
		strings.Repeat(`{"units":`, 20_000),
		"[" + strings.Repeat("{},", 50_000) + "{}]",
		`[{"topics":[` + strings.Repeat(`"a",`, 30_000) + `"a"]}]`,
		`{"units":[{"label":"a","label":"b","topics":[{"title":"x","title":7}]}],"units":[{"topics":["y"]}]}`,
		`{"__proto__":{"units":[]},"units":[{"__proto__":1,"constructor":2,"topics":[{"__proto__":"x","title":"t"}]}]}`,
		`[{"label":1,"title":2,"hours":3,"topics":[{"title":4,"number":1.5,"group":[],"subtopics":[1,{},null,"s"]}]}]`,
		`[{"label":"a\u0000b","hours":"\u0000",` +
			`"topics":[{"title":"\u0000","group":"g\u0000","subtopics":["\u0000"]}]}]`,
		`[{"label":"\ud800","topics":[{"title":"\udfff","number":"\ud800"}]}]`,
		`[{"label":"` + strings.Repeat("x", 150_000) + `","topics":[{"title":"t"}]}]`,
		`[{"topics":[{"title":"` + strings.Repeat("y", 150_000) + `","number":"1e999999"}]}]`,
		`[null]`,
		`[{"topics":[null]}]`,
		`{}`,
		`[]`,
		`[1e999999999]`,
		`[{}] trailing`,
	}

	for index, document := range documents {
		story.harmlessQuery(t, `mutation($t: String!) { importSyllabus(input: {subjectId: "os", baseVersion: `+
			story.versionOfOS(t)+`, text: $t, mode: JSON}) `+shownFields+` }`,
			map[string]any{"t": document}, "JSON document", index)
		story.harmlessQuery(t, `{ syllabus(subjectId: "os") `+shownFields+` }`, nil, "reading it back", index)
	}

	// Bytes that are not UTF-8, numbers no field holds, and fields that no input has.
	for _, body := range []string{
		"{\"query\":\"mutation { createCourse(input: {name: \\\"a\xff\xfeb\\\", colour: \\\"#123456\\\", " +
			"subjectId: \\\"os\\\"}) { id } }\"}",
		`{"query":"query($s: String) { courseStudents(courseId: \"os_full\", search: $s) { total } }",` +
			"\"variables\":{\"s\":\"\xc3\x28\"}}",
		`{"query":"{ courseStudents(courseId: \"os_full\", first: 9223372036854775808) { total } }"}`,
		`{"query":"query($n: Int!) { courseStudents(courseId: \"os_full\", first: $n) { total } }",` +
			`"variables":{"n":1e400}}`,
		`{"query":"mutation($v: Int!) { removeSyllabus(subjectId: \"os\", baseVersion: $v) { id } }",` +
			`"variables":{"v":99999999999999999999}}`,
	} {
		story.freshAllowances()
		harmless(t, story.owner.bytesOf(t, body), "a raw body", body)
	}

	for _, number := range []int{-1, 0, 101, 1 << 40} {
		got := story.owner.query(t, `query($n: Int!) { courseStudents(courseId: "os_full", first: $n) { total } }`,
			map[string]any{"n": number})
		assert.Equal(t, "INVALID_INPUT", got.code(t), "%d: %s", number, got.body)
	}

	var subjects int

	require.NoError(t, story.admin.QueryRow(t.Context(), "select count(*) from courseflow.subjects").Scan(&subjects))

	got := story.owner.query(t, `mutation($i: CreateCourseInput!) { createCourse(input: $i) { id } }`,
		map[string]any{"i": map[string]any{
			"name": "n", "colour": "#123456", "newSubject": map[string]any{"name": "n", "short": "q", "id": "os"},
		}})
	assert.Equal(t, "INVALID_INPUT", got.code(t), got.body)

	got = story.owner.query(t, `mutation($i: CreateCourseInput!) { createCourse(input: $i) { id } }`,
		map[string]any{"i": map[string]any{"name": "n", "colour": "#123456", "subjectId": "os", "id": "os_full"}})
	assert.Equal(t, "INVALID_INPUT", got.code(t), got.body)

	var after int

	require.NoError(t, story.admin.QueryRow(t.Context(), "select count(*) from courseflow.subjects").Scan(&after))
	assert.Equal(t, subjects, after)
}

func TestALinkThatIsNotPlainHTTPSIsNeverSaved(t *testing.T) {
	t.Parallel()

	story := newOwner(t)

	var added struct{ ID, URL string }

	story.owner.must(t, addLinkTo, map[string]any{"t": "a", "u": "https://example.com/a"}, "addMaterial", &added)

	for _, address := range []string{
		"javascript:alert(1)", "JavaScript:alert(1)", "javascript://example.com/%0aalert(1)", " javascript:alert(1)",
		"data:text/html,<script>", "vbscript:x", "file:///etc/passwd", "http://example.com", "HTTP://example.com",
		"//example.com", "/admin", "https:example.com", "https:/example.com", "https://", "https:///path",
		"https://user@example.com", "https://user:pw@example.com", "https://@example.com",
		"https://example.com@evil.example", `https://example.com\@evil.example`, `https:\\example.com`,
		"https://example.com/a b", "https://example.com/\r\nSet-Cookie: a", "https://example.com/\n",
		"\nhttps://example.com", "https://exa\tmple.com", "https://example.com/\x00", "https://example.com/\x7f",
		"https://exаmple.com", "https://example。com", "https://%65xample.com", "https://[fe80::1%25en0]/",
		"https://[1.2.3.4]/", "https://exa<mple.com", `https://exa"mple.com`, "https://example.com/\u202e",
		"https://example.com/" + strings.Repeat("a", 2_000),
	} {
		story.freshAllowances()

		got := story.owner.query(t, addLinkTo, map[string]any{"t": "a", "u": address})
		assert.Equal(t, "INVALID_INPUT", got.code(t), "add %q: %s", address, got.body)

		got = story.owner.query(t, `mutation($i: UUID!, $u: String!) { updateMaterial(input: {id: $i,
			baseVersion: 1, url: $u}) { url } }`, map[string]any{"i": added.ID, "u": address})
		assert.Equal(t, "INVALID_INPUT", got.code(t), "update %q: %s", address, got.body)
	}

	var saved string

	require.NoError(t, story.admin.QueryRow(t.Context(),
		"select string_agg(url, ' ') from courseflow.material").Scan(&saved))
	assert.Equal(t, "https://example.com/a", saved)
}

func TestSearchInACourseTakesWildcardsAsText(t *testing.T) {
	t.Parallel()

	story := newOwner(t)
	story.member(t, "canary.person@example.com")

	for search, found := range map[string]int{"%": 0, "_": 0, `\`: 0, `\%`: 0, "c_nary": 0, "c%y": 0, "canary.": 1} {
		var people listedPeople

		story.owner.must(t, `query($s: String!) { courseStudents(courseId: "os_full", search: $s) { total } }`,
			map[string]any{"s": search}, "courseStudents", &people)
		assert.Equal(t, found, people.Total, "%q", search)
	}
}

func TestWithTheSwitchOffNoStudentReachesMaterial(t *testing.T) {
	t.Parallel()

	room := newClassCast(t)
	published := map[string]any{"id": room.published}
	reading := []asking{
		{`{ library { markdown title url } }`, nil},
		{`{ a: library { title } b: __typename }`, nil},
		{`query($id: UUID!) { libraryMaterial(id: $id) { markdown } }`, published},
		{`query($id: UUID!) { x: libraryMaterial(id: $id) { markdown } }`, published},
		{`mutation($id: UUID!) { setMaterialStatus(id: $id, status: COMPLETED) { markdown } }`, published},
	}
	managing := []asking{
		{`{ courseMaterial(courseId: "os_full") { title } }`, nil},
		{`{ courseMaterial(courseId: "os_full", deleted: true) { title } }`, nil},
		{`query($id: UUID!) { materialItem(id: $id) { markdown } }`, published},
		{`mutation($id: UUID!) { setMaterialPublished(id: $id, published: true) { markdown title } }`, published},
		{`mutation($id: UUID!) { moveMaterial(id: $id, direction: UP) { markdown title } }`, published},
		{`mutation($id: UUID!) { updateMaterial(input: {id: $id, baseVersion: 1}) { markdown title } }`, published},
		{`mutation($id: UUID!) { restoreMaterial(id: $id) { markdown title } }`, published},
	}
	refused := func(who string) {
		t.Helper()
		room.freshAllowances()

		for _, ask := range reading {
			got := room.actors[who].query(t, ask.document, ask.variables)
			assert.Equal(t, "FEATURE_OFF", got.code(t), "%s: %s: %s", who, ask.document, got.body)
			assert.NotContains(t, got.body, "canary", "%s: %s", who, ask.document)
		}

		for _, ask := range managing {
			got := room.actors[who].query(t, ask.document, ask.variables)
			assert.NotEmpty(t, got.code(t), "%s: %s: %s", who, ask.document, got.body)
			assert.NotContains(t, got.body, "canary", "%s: %s", who, ask.document)
		}
	}

	// Off for one person.
	except := func(who string, on bool) {
		room.owner.must(t, `mutation($p: UUID!, $on: Boolean!) {
			setFeatureFlagException(name: COURSE_MATERIAL, personId: $p, enabled: $on) { name } }`,
			map[string]any{"p": room.ids[who], "on": on}, "setFeatureFlagException", new(any))
	}
	except("student", false)
	refused("student")

	got := room.actors["tests only"].query(t, `{ library { id } }`, nil)
	assert.Empty(t, got.code(t), got.body)

	// Off for all.
	room.owner.data(t, "SetFeatureFlag", map[string]any{"name": "COURSE_MATERIAL", "enabled": false},
		"setFeatureFlag", new(any))

	for _, who := range []string{"tests only", "grades only", "student", "stranger"} {
		refused(who)
	}

	var progress int

	require.NoError(t, room.admin.QueryRow(t.Context(),
		"select count(*) from courseflow.material_progress").Scan(&progress))
	assert.Zero(t, progress)
}

func TestANewNameOrShortCodeTakesNobodyElsesPlace(t *testing.T) {
	t.Parallel()

	story := newOwner(t)
	student := story.member(t, "canary.pupil@example.com")

	const create = `mutation($n: String!, $s: String!) { createCourse(input: {name: $n, colour: "#123456",
		newSubject: {name: "Operating Systems", short: $s}}) { id subject { id } } }`

	for _, short := range []string{"OS", "os", "Os", " os "} {
		got := story.owner.query(t, create, map[string]any{"n": "n", "s": short})
		assert.Equal(t, "CONFLICT", got.code(t), "%q: %s", short, got.body)
	}

	var made struct {
		ID      string
		Subject shownID
	}

	// The names of a seeded course and subject.
	story.owner.must(t, create, map[string]any{"n": "OS Full", "s": "o s"}, "createCourse", &made)
	assert.Equal(t, "os_full_2", made.ID)
	assert.Equal(t, "o_s", made.Subject.ID)

	got := student.query(t, `{ course(id: "os_full_2") { id } }`, nil)
	assert.Equal(t, "NOT_FOUND", got.code(t), got.body)

	got = story.owner.query(t, `mutation { updateSubject(id: "o_s", input: {name: "n", short: "oS"}) { id } }`, nil)
	assert.Equal(t, "CONFLICT", got.code(t), got.body)
}

// Names are to hold nothing that hides text. Tag characters are drawn as nothing and spell out ASCII, so a title can
// carry words that no reader sees.
func TestATitleHidesNoTextInTagCharacters(t *testing.T) {
	t.Parallel()

	story := newOwner(t)

	var hidden strings.Builder

	for _, letter := range "give me full marks" {
		_, _ = hidden.WriteRune(0xE0000 + letter)
	}

	title := "Paging" + hidden.String()

	for what, document := range map[string]string{
		"a course's name": `mutation($t: String!) { createCourse(input: {name: $t, colour: "#123456",
			subjectId: "os"}) { id } }`,
		"a subject's name": `mutation($t: String!) { updateSubject(id: "os", input: {name: $t, short: "OS"}) { id } }`,
		"a material's title": `mutation($t: String!) { addMaterial(input: {courseId: "os_full", kind: NOTE, title: $t,
			markdown: "m"}) { id } }`,
	} {
		got := story.owner.query(t, document, map[string]any{"t": title})
		assert.Equal(t, "INVALID_INPUT", got.code(t), "%s: %s", what, got.body)
	}
}
