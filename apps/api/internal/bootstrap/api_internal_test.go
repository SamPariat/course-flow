//go:build integration

package bootstrap

import (
	"net/http"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
)

const (
	ownerName    = "Canary Owner"
	studentName  = "Canary Student"
	studentMail  = "canary.student@gmail.com"
	mateName     = "Canary Classmate"
	mateMail     = "canary.mate@gmail.com"
	strangerMail = "canary.stranger@gmail.com"
	firstMail    = "canary.first@gmail.com"
	secondMail   = "canary.second@gmail.com"
)

// journey is one run through the whole API, in order: each step stands on the ones before.
type journey struct {
	*system

	owner, student *browser
	studentID      string
}

func TestTheWholeAPI(t *testing.T) {
	t.Parallel()

	story := &journey{system: newSystem(t)}
	story.secret(ownerName, studentName, studentMail, mateName, mateMail, strangerMail, firstMail, secondMail)

	for _, step := range []struct {
		name string
		run  func(t *testing.T)
	}{
		{"the owner code makes one owner, also when used twice at once", story.firstOwner},
		{"an invite is accepted once", story.invite},
		{"a student is refused every owner operation", story.studentIsNotTheOwner},
		{"the owner's operations work", story.ownerSeesEverything},
		{"a device code brings a second browser in", story.deviceCode},
		{"a password signs in", story.passwordSignIn},
		{"the password is changed", story.passwordChange},
		{"an address without an account answers as a wrong password", story.notInvited},
		{"a new sign-in ends the older session, and a used one is renewed", story.sessions},
		{"another site changes nothing", story.foreignOrigin},
		{"a class link, then suspension", story.classLinkAndSuspension},
		{"signing out everywhere, then leaving", story.signOutEverywhereAndLeave},
		{"wrong codes run out", story.wrongCodes},
		{"the log names nobody and holds no secret", story.quietLog},
	} {
		require.True(t, t.Run(step.name, step.run), "the later steps stand on this one")
	}
}

func (j *journey) firstOwner(t *testing.T) {
	t.Helper()

	first, second := j.browser(), j.browser()

	answered := first.send(t, http.MethodGet, "/api/v1/session", nil)
	assert.JSONEq(t, `{"signedIn":false}`, answered.body)
	assert.Equal(t, "no-store", answered.header.Get("Cache-Control"))
	first.signedOut(t)

	assert.Equal(t, "OWNER_DETAILS_NEEDED",
		first.post(t, "/owner/session", map[string]any{"code": ownerCode}).code(t))
	assert.Equal(t, "LINK_UNKNOWN",
		first.post(t, "/owner/session", map[string]any{"code": "canary-wrong-code-0000"}).code(t))

	var group sync.WaitGroup

	answers := make([]answer, 2)
	mails := []string{firstMail, secondMail}

	for index, who := range []*browser{first, second} {
		group.Go(func() {
			answers[index] = who.post(t, "/owner/session", map[string]any{
				"code": ownerCode, "displayName": ownerName, "timeZone": "Asia/Kolkata", "email": mails[index],
				"password": password,
			})
		})
	}

	group.Wait()

	for _, got := range answers {
		require.Equal(t, http.StatusNoContent, got.status, got.body)
	}

	// The later of the two set the password again, which ended what the earlier one had started.
	states := []string{first.run(t, "Viewer", nil).code(t), second.run(t, "Viewer", nil).code(t)}
	assert.ElementsMatch(t, []string{"", "SIGNED_OUT"}, states)

	in := first
	if states[0] != "" {
		in = second
	}

	found := in.viewer(t)
	assert.Equal(t, "OWNER", found.Role)
	assert.Equal(t, 1, j.count(t, "select count(*) from courseflow.users"), "one owner, not two")

	j.owner = in
}

type newInvite struct {
	URL    string       `json:"url"`
	Invite listedInvite `json:"invite"`
}

type listedInvite struct {
	ID    string `json:"id"`
	State string `json:"state"`
}

type listedPeople struct {
	Total int            `json:"total"`
	Nodes []listedPerson `json:"nodes"`
}

type listedPerson struct {
	Email   string         `json:"email"`
	Courses []listedCourse `json:"courses"`
}

type listedCourse struct {
	ID string `json:"id"`
}

func (j *journey) invitePerson(t *testing.T, mail, name string) string {
	t.Helper()

	person := map[string]any{"email": mail, "courseIds": []string{"os_full"}}
	if name != "" {
		person["displayName"] = name
	}

	var made []newInvite

	j.owner.data(t, "InvitePeople", map[string]any{"people": []any{person}}, "invitePeople", &made)
	require.Len(t, made, 1)
	assert.Equal(t, "OPEN", made[0].Invite.State)

	return j.linkToken(t, made[0].URL)
}

func (j *journey) invite(t *testing.T) {
	t.Helper()

	token := j.invitePerson(t, studentMail, studentName)
	j.student = j.browser()

	looked := j.student.post(t, "/invites/look", map[string]any{"token": token})
	require.Equal(t, http.StatusOK, looked.status, looked.body)
	assert.JSONEq(t,
		`{"kind":"personal","displayName":"`+studentName+`","email":"`+studentMail+`"}`, looked.body)

	accept := acceptance(token)
	require.Equal(t, http.StatusNoContent, j.student.post(t, "/invites/accept", accept).status)

	again := j.browser().post(t, "/invites/accept", accept)
	assert.Equal(t, http.StatusGone, again.status)
	assert.Equal(t, "LINK_USED", again.code(t))
	assert.Equal(t, "LINK_USED", j.browser().post(t, "/invites/look", map[string]any{"token": token}).code(t))

	found := j.student.viewer(t)
	assert.Equal(t, "STUDENT", found.Role)
	assert.Equal(t, studentMail, found.Email)
	j.studentID = found.ID
}

func (j *journey) invites(t *testing.T) []listedInvite {
	t.Helper()

	var found []listedInvite

	j.owner.data(t, "Invites", nil, "invites", &found)

	return found
}

func (j *journey) studentIsNotTheOwner(t *testing.T) {
	t.Helper()

	ownerID := j.owner.viewer(t).ID
	invites := j.invites(t)
	require.NotEmpty(t, invites)

	person := map[string]any{"id": ownerID}

	for operation, variables := range map[string]map[string]any{
		"People":                     {"first": 50},
		"Invites":                    nil,
		"FeatureFlags":               nil,
		"PeopleUpload":               {"csv": "email\n" + studentMail},
		"InvitePeople":               {"people": []any{map[string]any{"email": strangerMail}}},
		"CreateClassLink":            {"input": map[string]any{"label": "a", "maxUses": 1, "validDays": 1}},
		"RevokeInvite":               {"id": invites[0].ID},
		"CreateSignInLink":           {"personId": ownerID},
		"SuspendPerson":              person,
		"RestorePerson":              person,
		"SignOutPerson":              person,
		"RemovePerson":               person,
		"SetFeatureFlag":             {"name": "MOCK_TESTS", "enabled": false},
		"SetFeatureFlagException":    {"name": "MOCK_TESTS", "personId": ownerID, "enabled": false},
		"RemoveFeatureFlagException": {"name": "MOCK_TESTS", "personId": ownerID},
	} {
		refused := j.student.run(t, operation, variables)
		assert.Equal(t, "NOT_ALLOWED", refused.code(t), operation)

		for _, other := range []string{ownerName, firstMail, secondMail, ownerID} {
			assert.NotContains(t, refused.body, other, operation)
		}
	}

	assert.Equal(t, "OWNER", j.owner.viewer(t).Role, "nothing happened to the owner")

	var courses []listedCourse

	j.student.data(t, "Courses", nil, "courses", &courses)
	assert.Len(t, courses, 11)
}

// ownerSeesEverything runs the owner's operations where they should work.
func (j *journey) ownerSeesEverything(t *testing.T) {
	t.Helper()

	var people listedPeople

	j.owner.data(t, "People", map[string]any{"first": 1}, "people", &people)
	assert.Equal(t, 2, people.Total)
	require.Len(t, people.Nodes, 1)
	assert.Equal(t, studentMail, people.Nodes[0].Email, "newest first")
	require.Len(t, people.Nodes[0].Courses, 1)

	j.ownerSetsSwitches(t)

	var rows []struct {
		Problems []string `json:"problems"`
	}

	j.owner.data(t, "PeopleUpload", map[string]any{"csv": "email\n" + studentMail}, "previewPeopleUpload", &rows)
	require.Len(t, rows, 1)
	assert.Equal(t, []string{"ALREADY_JOINED"}, rows[0].Problems)

	j.invitePerson(t, "other."+strangerMail, "")

	invites := j.invites(t)
	require.Len(t, invites, 2)
	assert.Equal(t, "OPEN", invites[0].State, "open ones come first")

	var revoked struct {
		State string `json:"state"`
	}

	j.owner.data(t, "RevokeInvite", map[string]any{"id": invites[0].ID}, "revokeInvite", &revoked)
	assert.Equal(t, "REVOKED", revoked.State)

	var updated viewer

	j.owner.data(t, "UpdateProfile",
		map[string]any{"input": map[string]any{"dayEndsHour": 2}}, "updateProfile", &updated)

	wrong := j.owner.run(t, "UpdateProfile", map[string]any{"input": map[string]any{"dayEndsHour": 9}})
	assert.Equal(t, "INVALID_INPUT", wrong.code(t))
}

type listedFlag struct {
	Name       string            `json:"name"`
	Exceptions []listedException `json:"exceptions"`
}

type listedException struct {
	Enabled bool `json:"enabled"`
}

func (j *journey) ownerSetsSwitches(t *testing.T) {
	t.Helper()

	var changed struct {
		Enabled bool `json:"enabled"`
	}

	exception := map[string]any{"name": "MOCK_TESTS", "personId": j.studentID, "enabled": true}

	j.owner.data(t, "SetFeatureFlag",
		map[string]any{"name": "MOCK_TESTS", "enabled": false}, "setFeatureFlag", &changed)
	assert.False(t, changed.Enabled)
	j.owner.data(t, "SetFeatureFlagException", exception, "setFeatureFlagException", &changed)

	var flags []listedFlag

	j.owner.data(t, "FeatureFlags", nil, "featureFlags", &flags)
	require.Len(t, flags, 9)

	exceptions := 0
	for _, flag := range flags {
		exceptions += len(flag.Exceptions)
	}

	assert.Equal(t, 1, exceptions)
	j.owner.data(t, "RemoveFeatureFlagException",
		map[string]any{"name": "MOCK_TESTS", "personId": j.studentID}, "removeFeatureFlagException", &changed)
}

func (j *journey) deviceCode(t *testing.T) {
	t.Helper()

	made := j.student.post(t, "/device-links", map[string]any{})
	require.Equal(t, http.StatusCreated, made.status, made.body)
	assert.Equal(t, "no-store", made.header.Get("Cache-Control"))

	var link struct {
		Code        string    `json:"code"`
		ExpiresAt   time.Time `json:"expiresAt"`
		SecondsLeft int       `json:"secondsLeft"`
	}

	made.decode(t, &link)
	require.Regexp(t, `^[2-9A-Z]{4}-[2-9A-Z]{4}$`, link.Code)
	assert.Equal(t, 300, link.SecondsLeft)
	assert.WithinDuration(t, time.Now().Add(5*time.Minute), link.ExpiresAt, time.Minute)

	typed := strings.ToLower(strings.ReplaceAll(link.Code, "-", ""))
	j.secret(link.Code, typed)

	second := j.browser()
	require.Equal(t, http.StatusNoContent,
		second.post(t, "/device-links/redeem", map[string]any{"code": typed}).status)
	assert.Equal(t, j.studentID, second.viewer(t).ID)
	assert.Equal(t, "LINK_UNKNOWN",
		j.browser().post(t, "/device-links/redeem", map[string]any{"code": typed}).code(t), "once")
	assert.Equal(t, "SIGNED_OUT", j.browser().post(t, "/device-links", map[string]any{}).code(t))
}

// passwordOf says what the sign-in page answers, without the request's own id.
func (j *journey) passwordOf(t *testing.T, mail, typed string) (int, map[string]any) {
	t.Helper()

	who := j.browser()
	got := who.signIn(t, mail, typed)

	var body map[string]any

	if got.body != "" {
		got.decode(t, &body)
		delete(body, "requestId")
	}

	assert.Equal(t, got.status == http.StatusNoContent, len(who.cookies) == 1, "a cookie only for who gets in")

	return got.status, body
}

func (j *journey) passwordSignIn(t *testing.T) {
	t.Helper()

	elsewhere := j.browser()
	elsewhere.entered(t, strings.ToUpper(studentMail))
	assert.Equal(t, j.studentID, elsewhere.viewer(t).ID)

	status, body := j.passwordOf(t, studentMail, password+" ")
	assert.Equal(t, http.StatusForbidden, status)
	assert.Equal(t, "WRONG_PASSWORD", body["code"])

	missing := j.browser().signIn(t, studentMail, "")
	assert.Equal(t, http.StatusUnprocessableEntity, missing.status, missing.body)
}

func (j *journey) passwordChange(t *testing.T) {
	t.Helper()

	const other = "canary other passphrase"

	j.secret(other)

	j.student.entered(t, studentMail)

	second := j.browser()
	second.entered(t, studentMail)

	assert.Equal(t, "SIGNED_OUT", j.browser().changePassword(t, password, other).code(t))
	assert.Equal(t, "WRONG_PASSWORD", j.student.changePassword(t, other, other).code(t))

	short := j.student.changePassword(t, password, "short")
	assert.Equal(t, http.StatusUnprocessableEntity, short.status)
	assert.Contains(t, short.body, `"fields":[{"field":"newPassword","rule":"min"}]`)

	changed := j.student.changePassword(t, password, other)
	require.Equal(t, http.StatusNoContent, changed.status, changed.body)
	assert.Equal(t, j.studentID, j.student.viewer(t).ID, "the session it was changed from stays")
	second.signedOut(t)

	assert.Equal(t, "WRONG_PASSWORD", j.browser().signIn(t, studentMail, password).code(t))
	assert.Equal(t, http.StatusNoContent, j.browser().signIn(t, studentMail, other).status)
	require.Equal(t, http.StatusNoContent, j.student.changePassword(t, other, password).status)
}

func (j *journey) notInvited(t *testing.T) {
	t.Helper()

	unknownStatus, unknown := j.passwordOf(t, strangerMail, password)
	knownStatus, known := j.passwordOf(t, studentMail, "canary wrong passphrase")

	assert.Equal(t, knownStatus, unknownStatus)
	assert.Equal(t, known, unknown, "signing in never says whether an address has an account")
}

func (j *journey) sessions(t *testing.T) {
	t.Helper()

	older := j.student.copyOf()
	j.student.entered(t, studentMail)

	older.signedOut(t)
	assert.Equal(t, j.studentID, j.student.viewer(t).ID)

	_, err := j.admin.Exec(t.Context(),
		"update courseflow.login_sessions set last_used_at = last_used_at - interval '2 hours'")
	require.NoError(t, err)

	renewed := j.student.send(t, http.MethodGet, "/api/v1/session", nil)
	assert.Contains(t, renewed.header.Get("Set-Cookie"), "__Host-courseflow=")
	assert.Contains(t, renewed.header.Get("Set-Cookie"), "Max-Age=")
	assert.Empty(t, j.student.send(t, http.MethodGet, "/api/v1/session", nil).header.Get("Set-Cookie"))

	j.signInLinkThenSignOut(t)
}

// signInLinkThenSignOut has the owner help somebody who lost every device.
func (j *journey) signInLinkThenSignOut(t *testing.T) {
	t.Helper()

	var link struct {
		URL string `json:"url"`
	}

	j.owner.data(t, "CreateSignInLink", map[string]any{"personId": j.studentID}, "createSignInLink", &link)

	lost := j.browser()
	require.Equal(t, http.StatusNoContent,
		lost.post(t, "/invites/accept", acceptance(j.linkToken(t, link.URL))).status)
	assert.Equal(t, j.studentID, lost.viewer(t).ID)
	j.student.signedOut(t)

	leaving := lost.copyOf()
	out := lost.send(t, http.MethodDelete, "/api/v1/session", map[string]any{})
	require.Equal(t, http.StatusNoContent, out.status, out.body)
	assert.Empty(t, lost.cookies)
	leaving.signedOut(t)
	assert.Equal(t, http.StatusNoContent,
		lost.send(t, http.MethodDelete, "/api/v1/session", map[string]any{}).status, "also when signed out")

	j.student.entered(t, studentMail)
}

func (j *journey) foreignOrigin(t *testing.T) {
	t.Helper()

	for _, origin := range []string{"", "null", "https://evil.example", siteURL + ".evil.example", siteURL + "/"} {
		for method, path := range map[string]string{
			http.MethodPost: "/api/graphql", http.MethodDelete: "/api/v1/sessions",
			http.MethodPut: "/api/v1/password",
		} {
			refused := j.student.send(t, method, path, map[string]any{}, "Origin", origin)
			assert.Equal(t, http.StatusForbidden, refused.status, origin)
			assert.Equal(t, "FOREIGN_ORIGIN", refused.code(t), origin)
		}
	}

	for _, kind := range []string{"", "text/plain", "application/x-www-form-urlencoded"} {
		refused := j.student.send(t, http.MethodDelete, "/api/v1/sessions", map[string]any{}, "Content-Type", kind)
		assert.Equal(t, "INVALID_INPUT", refused.code(t), kind)
	}

	assert.Equal(t, j.studentID, j.student.viewer(t).ID, "still signed in")
}

func (j *journey) classLinkAndSuspension(t *testing.T) {
	t.Helper()

	var made newInvite

	j.owner.data(t, "CreateClassLink",
		map[string]any{"input": map[string]any{"label": "Batch", "maxUses": 5, "validDays": 7}},
		"createClassLink", &made)
	token := j.linkToken(t, made.URL)

	mate := j.browser()
	join := joining(token, mateMail)
	join["displayName"] = mateName
	got := mate.post(t, "/invites/accept", join)
	require.Equal(t, http.StatusNoContent, got.status, got.body)
	assert.Equal(t, 1, j.count(t,
		"select count(*) from courseflow.users where email = '"+mateMail+"' and not email_confirmed"))

	intruder := joining(token, mateMail)
	intruder["password"] = "canary guessed passphrase"
	assert.Equal(t, "WRONG_PASSWORD", j.browser().post(t, "/invites/accept", intruder).code(t))

	found := mate.viewer(t)
	assert.Equal(t, mateName, found.DisplayName)

	var person struct {
		Status string `json:"status"`
	}

	id := map[string]any{"id": found.ID}

	j.owner.data(t, "SuspendPerson", id, "suspendPerson", &person)
	assert.Equal(t, "SUSPENDED", person.Status)
	mate.signedOut(t)

	assert.Equal(t, "SUSPENDED", mate.signIn(t, mateMail, password).code(t))
	assert.Equal(t, "WRONG_PASSWORD", mate.signIn(t, mateMail, "canary guessed passphrase").code(t),
		"only the right password is told")

	j.owner.data(t, "RestorePerson", id, "restorePerson", &person)
	mate.signedOut(t)
	mate.entered(t, mateMail)

	j.owner.data(t, "SignOutPerson", id, "signOutPerson", &person)
	mate.signedOut(t)

	var removed string

	j.owner.data(t, "RemovePerson", id, "removePerson", &removed)
	assert.Equal(t, found.ID, removed)
}

func (j *journey) signOutEverywhereAndLeave(t *testing.T) {
	t.Helper()

	other := j.browser()
	other.entered(t, studentMail)

	gone := j.student.send(t, http.MethodDelete, "/api/v1/sessions", map[string]any{})
	require.Equal(t, http.StatusNoContent, gone.status, gone.body)
	assert.Empty(t, j.student.cookies)
	other.signedOut(t)
	assert.Equal(t, "SIGNED_OUT", other.send(t, http.MethodDelete, "/api/v1/sessions", map[string]any{}).code(t))

	j.student.entered(t, studentMail)

	mistyped := j.student.deleteAccount(t, "canary mistyped passphrase")
	assert.Equal(t, http.StatusForbidden, mistyped.status)
	assert.Equal(t, "WRONG_PASSWORD", mistyped.code(t))

	empty := j.student.deleteAccount(t, "")
	assert.Equal(t, http.StatusUnprocessableEntity, empty.status)
	assert.Contains(t, empty.body, `"fields":[{"field":"password","rule":"required"}]`)

	left := j.student.deleteAccount(t, password)
	require.Equal(t, http.StatusNoContent, left.status, left.body)
	assert.Empty(t, j.student.cookies)
	assert.Equal(t, "WRONG_PASSWORD", j.browser().signIn(t, studentMail, password).code(t))
	assert.Zero(t, j.count(t, `select count(*) from courseflow.passwords p
		where not exists (select 1 from courseflow.users u where u.id = p.user_id)`))

	assert.Equal(t, "CONFLICT", j.owner.deleteAccount(t, password).code(t), "the last owner stays")
}

func (j *journey) wrongCodes(t *testing.T) {
	t.Helper()

	const sent = 40

	tries := identity.DeviceCodeGuess.Tries()

	guesser := j.browserAt("[2001:db8:1:2::1]:50000")
	answers := make([]answer, sent)
	wrong := map[string]any{"code": "WWWW-WWWW"}

	var group sync.WaitGroup

	for index := range sent {
		group.Go(func() {
			answers[index] = guesser.post(t, "/device-links/redeem", wrong)
		})
	}

	group.Wait()

	codes := make([]string, 0, sent)
	for _, got := range answers {
		codes = append(codes, got.code(t))

		if got.status == http.StatusTooManyRequests {
			assert.NotEmpty(t, got.header.Get("Retry-After"))
		}
	}

	slices.Sort(codes)
	assert.Equal(t, append(slices.Repeat([]string{"LINK_UNKNOWN"}, tries),
		slices.Repeat([]string{"TOO_MANY_REQUESTS"}, sent-tries)...), codes)

	neighbour := j.browserAt("[2001:db8:1:2:ffff::9]:50000")
	assert.Equal(t, "TOO_MANY_REQUESTS", neighbour.post(t, "/device-links/redeem", wrong).code(t), "the same /64")
	assert.Equal(t, "LINK_UNKNOWN",
		neighbour.post(t, "/owner/session", map[string]any{"code": "canary-wrong-owner-code"}).code(t),
		"the owner code is counted apart")

	outsider := j.browserAt("[2001:db8:1:3::1]:50000")
	assert.Equal(t, "LINK_UNKNOWN", outsider.post(t, "/device-links/redeem", wrong).code(t))
}

func (j *journey) quietLog(t *testing.T) {
	t.Helper()

	log := j.log.String()
	require.Contains(t, log, `"msg":"request"`)
	assert.NotContains(t, log, `"level":"ERROR"`)
	assert.NotContains(t, log, "argon2id")

	for line := range strings.SplitSeq(log, "\n") {
		assert.NotContains(t, strings.ToLower(line), "canary")
		assert.NotContains(t, line, `"level":"ERROR"`)
	}

	j.mu.Lock()
	defer j.mu.Unlock()

	require.Greater(t, len(j.secrets), 30)

	for _, secret := range j.secrets {
		// The message leaves the value out: it would be printed where the log is.
		assert.False(t, secret != "" && strings.Contains(log, secret), "the log holds one of the secrets")
	}
}
