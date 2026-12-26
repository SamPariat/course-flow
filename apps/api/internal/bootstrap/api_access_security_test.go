//go:build integration

// cspell:words testpackage tparallel paralleltest

package bootstrap //nolint:testpackage // It needs the whole-API harness, which is in this package.

// Who may do what, through the whole API, and what is left of a way in once it was ended.

import (
	"net/http"
	"slices"
	"testing"
	"uuid"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// member is somebody with a session and everything an attack on them needs.
type member struct {
	*browser

	id, mail string
}

// member invites an address and accepts the invite, so that a person with a session exists.
func (j *journey) member(t *testing.T, mail string) member {
	t.Helper()

	token := j.invitePerson(t, mail, "")
	who := j.browser()
	got := who.post(t, "/invites/accept", acceptance(token))
	require.Equal(t, http.StatusNoContent, got.status, got.body)

	return member{browser: who, id: who.viewer(t).ID, mail: mail}
}

// ownerOnly is every owner operation, with variables that would work for the owner.
func ownerOnly(person, invite string) map[string]map[string]any {
	id := map[string]any{"id": person}

	return map[string]map[string]any{
		"People":           {"first": 50},
		"Invites":          nil,
		"FeatureFlags":     nil,
		"PeopleUpload":     {"csv": "email\nnobody@example.com"},
		"InvitePeople":     {"people": []any{map[string]any{"email": "canary.new@example.com"}}},
		"CreateClassLink":  {"input": map[string]any{"label": "a", "maxUses": 1, "validDays": 1}},
		"RevokeInvite":     {"id": invite},
		"CreateSignInLink": {"personId": person},
		"SuspendPerson":    id, "RestorePerson": id, "SignOutPerson": id, "RemovePerson": id,
		"SetFeatureFlag":             {"name": "MOCK_TESTS", "enabled": false},
		"SetFeatureFlagException":    {"name": "MOCK_TESTS", "personId": person, "enabled": false},
		"RemoveFeatureFlagException": {"name": "MOCK_TESTS", "personId": person},
	}
}

// forEveryone is what every signed-in person may ask.
func forEveryone() map[string]map[string]any {
	return map[string]map[string]any{
		"Viewer":        nil,
		"Courses":       nil,
		"UpdateProfile": {"input": map[string]any{"dayEndsHour": 3}},
	}
}

// courseOperations are those of courses, syllabuses and material. Who may do what with each field is the grid of
// api_courses_security_test.go; here they are only refused to whoever has no session.
func courseOperations() []string {
	return []string{
		"AddMaterial", "ChangeSyllabus", "CourseEditors", "CourseMaterial", "CourseStudents", "CreateCourse",
		"DeleteMaterial", "GiveCourse", "ImportSyllabus", "Library", "LibraryNote", "ManagedCourses",
		"MaterialItem", "MergeRepeatedTopics", "MoveMaterial", "PreviewSyllabus", "ReceivedSyllabi", "RemoveSyllabus",
		"RestoreMaterial", "SetCourseEditor", "SetMaterialPublished", "SetMaterialStatus", "Subjects", "Syllabus",
		"SyllabusSubjects", "TakeCourse", "UndoMerge", "UpdateCourse", "UpdateMaterial", "UpdateSubject",
	}
}

func TestEveryOperationForEveryKindOfCaller(t *testing.T) {
	t.Parallel()

	story := &journey{system: newSystem(t)}
	story.ownerSignsIn(t)

	victim := story.member(t, "canary.victim@example.com")
	other := story.member(t, "canary.other@example.com")
	editor := story.member(t, "canary.editor@example.com")
	suspended := story.member(t, "canary.suspended@example.com")
	removed := story.member(t, "canary.removed@example.com")

	_, err := story.admin.Exec(t.Context(), `insert into courseflow.course_editors
		(user_id, course_id, material, tests, grades) values ($1, 'os_full', true, 'yes', true)`, editor.id)
	require.NoError(t, err)

	var done any

	story.owner.data(t, "SuspendPerson", map[string]any{"id": suspended.id}, "suspendPerson", &done)
	story.owner.data(t, "RemovePerson", map[string]any{"id": removed.id}, "removePerson", &done)

	story.invitePerson(t, "canary.open@example.com", "")
	invite := story.invites(t)[0].ID

	refused := ownerOnly(victim.id, invite)
	require.Len(t, story.saved, len(refused)+len(forEveryone())+len(courseOperations()),
		"a new operation needs a row in this test")

	for who, caller := range map[string]struct {
		browser *browser
		code    string
	}{
		"a student": {other.browser, "NOT_ALLOWED"}, "the person named": {victim.browser, "NOT_ALLOWED"},
		"an editor": {editor.browser, "NOT_ALLOWED"}, "suspended": {suspended.browser, "SIGNED_OUT"},
		"removed": {removed.browser, "SIGNED_OUT"}, "signed out": {story.browser(), "SIGNED_OUT"},
	} {
		for operation, variables := range refused {
			got := caller.browser.run(t, operation, variables)
			assert.Equal(t, caller.code, got.code(t), "%s runs %s: %s", who, operation, got.body)
			assert.NotContains(t, got.body, "@example.com", "%s runs %s", who, operation)
		}

		if caller.code == "SIGNED_OUT" {
			for _, operation := range courseOperations() {
				assert.Equal(t, caller.code, caller.browser.run(t, operation, nil).code(t), "%s: %s", who, operation)
			}

			for operation, variables := range forEveryone() {
				assert.Equal(t, caller.code, caller.browser.run(t, operation, variables).code(t), operation)
			}

			got := caller.browser.send(t, http.MethodDelete, "/api/v1/sessions", map[string]any{})
			assert.Equal(t, "SIGNED_OUT", got.code(t), who)
			assert.Equal(t, "SIGNED_OUT", caller.browser.deleteAccount(t, password).code(t), who)
			assert.Equal(t, "SIGNED_OUT", caller.browser.changePassword(t, password, password).code(t), who)

			got = caller.browser.post(t, "/device-links", map[string]any{})
			assert.Equal(t, "SIGNED_OUT", got.code(t), who)
		}
	}

	assert.Equal(t, 1, story.count(t, "select count(*) from courseflow.users where id = '"+victim.id+
		"' and status = 'active'"), "nothing happened to the person named")

	story.wrongAndSwappedIDs(t, victim.id, invite)
	story.noPersonReadsAPassword(t, story.owner.viewer(t).ID, other.id, editor.id, victim.id)
}

// noPersonReadsAPassword asks the database itself, as the role the app uses for each kind of person.
func (j *journey) noPersonReadsAPassword(t *testing.T, people ...string) {
	t.Helper()

	require.Positive(t, j.count(t, "select count(*) from courseflow.passwords"), "there is something to read")

	for _, person := range people {
		for _, statement := range []string{
			"select hash from courseflow.passwords",
			"update courseflow.passwords set updated_at = now()",
			"delete from courseflow.passwords",
		} {
			tx, err := j.admin.Begin(t.Context())
			require.NoError(t, err)
			_, err = tx.Exec(t.Context(), "set local role courseflow_app")
			require.NoError(t, err)
			_, err = tx.Exec(t.Context(), "select set_config('app.user_id', $1, true)", person)
			require.NoError(t, err)

			_, err = tx.Exec(t.Context(), statement)
			require.ErrorContains(t, err, "permission denied", "%s: %s", person, statement)
			require.NoError(t, tx.Rollback(t.Context()))
		}
	}
}

// wrongAndSwappedIDs has the owner name what is not there, or is something else.
func (j *journey) wrongAndSwappedIDs(t *testing.T, person, invite string) {
	t.Helper()

	nobody := uuid.New().String()

	for name, asked := range map[string]struct{ personID, inviteID string }{
		"missing": {nobody, nobody}, "swapped": {invite, person},
	} {
		for operation, variables := range ownerOnly(asked.personID, asked.inviteID) {
			switch operation {
			case "RevokeInvite", "CreateSignInLink", "SuspendPerson", "RestorePerson", "SignOutPerson",
				"RemovePerson", "SetFeatureFlagException":
				got := j.owner.run(t, operation, variables)
				assert.Equal(t, "NOT_FOUND", got.code(t), "%s %s: %s", name, operation, got.body)
			default:
			}
		}
	}

	for _, malformed := range []any{"1", "' or 1=1 --", "", nil, 7} {
		got := j.owner.run(t, "RemovePerson", map[string]any{"id": malformed})
		assert.Equal(t, "INVALID_INPUT", got.code(t), "%v", malformed)
	}
}

// The courses a person sees through the API are those the database itself gives them.
func TestCoursesAgreeBetweenTheAPIAndTheDatabase(t *testing.T) {
	t.Parallel()

	story := &journey{system: newSystem(t)}
	story.ownerSignsIn(t)

	_, err := story.admin.Exec(t.Context(),
		"update courseflow.catalog_courses set visibility = 'assigned' where id in ('striver', 'adc')")
	require.NoError(t, err)

	plain := story.member(t, "canary.plain@example.com")
	editor := story.member(t, "canary.editor@example.com")
	idle := story.member(t, "canary.idle@example.com")

	_, err = story.admin.Exec(t.Context(), `insert into courseflow.course_editors
		(user_id, course_id, grades) values ($1, 'striver', true), ($2, 'striver', false)`, editor.id, idle.id)
	require.NoError(t, err)

	for _, who := range []member{plain, editor, idle} {
		var shown []listedCourse

		who.data(t, "Courses", nil, "courses", &shown)

		fromAPI := make([]string, 0, len(shown))
		for _, course := range shown {
			fromAPI = append(fromAPI, course.ID)
		}

		tx, err := story.admin.Begin(t.Context())
		require.NoError(t, err)
		_, err = tx.Exec(t.Context(), "set local role courseflow_app")
		require.NoError(t, err)
		_, err = tx.Exec(t.Context(), "select set_config('app.user_id', $1, true)", who.id)
		require.NoError(t, err)

		var fromSQL []string

		require.NoError(t, tx.QueryRow(t.Context(),
			"select array_agg(id order by position) from courseflow.catalog_courses").Scan(&fromSQL))
		require.NoError(t, tx.Rollback(t.Context()))

		assert.Equal(t, fromSQL, fromAPI, who.mail)
		assert.Equal(t, who.id == editor.id, slices.Contains(fromAPI, "striver"), who.mail)
		assert.NotContains(t, fromAPI, "adc", who.mail)
	}
}

// held is every way in that existed before something ended them, without the password, which stays.
type held struct {
	person                   member
	code, signInLink, invite string
	linkMadeByThem           string
	thief                    *browser
}

// collect makes one of every way in for a new person. They are a second owner,
// so that they can make a link for somebody else too.
func (j *journey) collect(t *testing.T, mail string, somebody member) held {
	t.Helper()

	got := held{person: j.member(t, mail)}
	got.invite = j.invitePerson(t, mail, "")

	var link struct {
		URL string `json:"url"`
	}

	j.owner.data(t, "CreateSignInLink", map[string]any{"personId": got.person.id}, "createSignInLink", &link)
	got.signInLink = j.linkToken(t, link.URL)

	_, err := j.admin.Exec(t.Context(), "update courseflow.users set role = 'owner' where id = $1", got.person.id)
	require.NoError(t, err)
	got.person.data(t, "CreateSignInLink", map[string]any{"personId": somebody.id}, "createSignInLink", &link)
	got.linkMadeByThem = j.linkToken(t, link.URL)

	var code struct {
		Code string `json:"code"`
	}

	made := got.person.post(t, "/device-links", map[string]any{})
	require.Equal(t, http.StatusCreated, made.status, made.body)
	made.decode(t, &code)
	got.code = code.Code

	got.thief = got.person.copyOf()

	return got
}

// nothingWorks tries each way in, one by one.
func (j *journey) nothingWorks(t *testing.T, old *held, signingIn string) {
	t.Helper()

	old.person.copyOf().signedOut(t)
	old.thief.copyOf().signedOut(t)

	refused := func(path string, body map[string]any) {
		who := j.browser()
		got := who.post(t, path, body)
		assert.GreaterOrEqual(t, got.status, 400, "%s still lets somebody in: %s", path, got.body)
		assert.Empty(t, who.cookies, path)
	}

	refused("/device-links/redeem", map[string]any{"code": old.code})

	for _, token := range []string{old.signInLink, old.invite, old.linkMadeByThem} {
		refused("/invites/accept", acceptance(token))
	}

	assert.Equal(t, "SIGNED_OUT", old.thief.copyOf().changePassword(t, password, password+" more").code(t),
		"the thief changes the password")
	assert.Equal(t, signingIn, outcome(t, j.browser().signIn(t, old.person.mail, password)), "with the password")
}

//nolint:tparallel // The subtests share one connection.
func TestNoOldWayInOutlivesWhatEndsAccess(t *testing.T) {
	t.Parallel()

	story := &journey{system: newSystem(t)}
	story.ownerSignsIn(t)
	somebody := story.member(t, "canary.somebody@example.com")

	owner := func(operation string) func(*testing.T, *held) {
		return func(t *testing.T, old *held) {
			t.Helper()

			got := story.owner.run(t, operation, map[string]any{"id": old.person.id})
			require.NotContains(t, got.body, `"errors"`)
		}
	}

	//nolint:paralleltest // The subtests share one connection.
	for _, event := range []struct {
		name, signingIn string
		end             func(*testing.T, *held)
	}{
		{"signing out everywhere", "204", func(t *testing.T, old *held) {
			t.Helper()
			require.Equal(t, http.StatusNoContent, signOutEverywhere(t, old.person.copyOf()).status)
		}},
		{"the owner signs them out", "204", owner("SignOutPerson")},
		{"suspending", "403 SUSPENDED", owner("SuspendPerson")},
		{"removing", "403 WRONG_PASSWORD", owner("RemovePerson")},
		{"deleting their own account", "403 WRONG_PASSWORD", func(t *testing.T, old *held) {
			t.Helper()

			got := old.person.copyOf().deleteAccount(t, password)
			require.Equal(t, http.StatusNoContent, got.status, got.body)
		}},
	} {
		t.Run(event.name, func(t *testing.T) {
			old := story.collect(t, "canary."+uuid.New().String()[:8]+"@example.com", somebody)
			event.end(t, &old)
			story.nothingWorks(t, &old, event.signingIn)
		})
	}
}

// Somebody sends "delete my account" while the owner suspends them. A suspended account is kept: deleted, it can be
// made again through a class link, and the suspension is gone.
//
//nolint:tparallel // The subtests share one connection.
func TestADeletionOnItsWayDoesNotOutrunWhatEndedAccess(t *testing.T) {
	t.Parallel()

	story := &journey{system: newSystem(t)}
	story.ownerSignsIn(t)

	//nolint:paralleltest // The subtests share one connection.
	for name, end := range map[string]func(t *testing.T, who member) answer{
		"suspending": func(t *testing.T, who member) answer {
			t.Helper()

			return story.owner.run(t, "SuspendPerson", map[string]any{"id": who.id})
		},
		"signing out everywhere": func(t *testing.T, who member) answer {
			t.Helper()

			return signOutEverywhere(t, who.copyOf())
		},
	} {
		t.Run(name, func(t *testing.T) {
			who := story.member(t, "canary."+uuid.New().String()[:8]+"@example.com")
			leaving := who.copyOf()
			both := story.behind(t, who.id,
				func() answer { return end(t, who) },
				func() answer {
					return leaving.deleteAccount(t, password)
				})

			assert.Equal(t, "SIGNED_OUT", both[1].code(t), "%d %s", both[1].status, both[1].body)
			assert.Equal(t, 1, story.count(t,
				"select count(*) from courseflow.users where id = '"+who.id+"'"), "the account is gone")
		})
	}
}
