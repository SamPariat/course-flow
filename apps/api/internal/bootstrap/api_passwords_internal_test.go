//go:build integration

// cspell:words creme brulee

package bootstrap

import (
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/adapters/outbound/passwords"
)

const wrongPassword = "canary wrong passphrase"

// noSecretInTheLog looks for every password, link, token and hash of this run.
func (s *system) noSecretInTheLog(t *testing.T) {
	t.Helper()

	log := s.log.String()

	s.mu.Lock()
	defer s.mu.Unlock()

	for _, secret := range s.secrets {
		assert.False(t, secret != "" && strings.Contains(log, secret), "the log holds one of the secrets")
	}

	assert.NotContains(t, strings.ToLower(log), "canary")
}

func TestANewPasswordIsHeldToTheRules(t *testing.T) {
	t.Parallel()

	story := &journey{system: newSystem(t)}
	story.ownerSignsIn(t)
	token := story.invitePerson(t, "canary.person@example.com", "")

	for typed, rule := range map[string]string{
		"": "required", "seven77": "min", strings.Repeat("é", 129): "max", "password123": "common",
		"canary.person@example.com": "own_address", "Canary.Person": "own_address",
	} {
		body := acceptance(token)
		body["password"] = typed
		got := story.browser().post(t, "/invites/accept", body)

		assert.Equal(t, http.StatusUnprocessableEntity, got.status, "%q: %s", typed, got.body)
		assert.Contains(t, got.body, `"field":"password","rule":"`+rule+`"`, "%q", typed)
	}

	// Nothing was spent, and exactly the longest will do.
	body := acceptance(token)
	body["password"] = strings.Repeat("é7", 64)
	assert.Equal(t, http.StatusNoContent, story.browser().post(t, "/invites/accept", body).status)
}

// What was typed is what counts: nothing is trimmed or cut off, and one letter written two ways is the same letter.
func TestAPasswordIsTakenAsTypedInOneUnicodeForm(t *testing.T) {
	t.Parallel()

	story := &journey{system: newSystem(t)}
	story.ownerSignsIn(t)

	const (
		mail       = "canary.person@example.com"
		composed   = "  canary cr\u00e8me br\u00fbl\u00e9e  "
		decomposed = "  canary cre\u0300me bru\u0302le\u0301e  "
	)

	story.secret(composed, decomposed)

	body := acceptance(story.invitePerson(t, mail, ""))
	body["password"] = composed
	require.Equal(t, http.StatusNoContent, story.browser().post(t, "/invites/accept", body).status)

	assert.Equal(t, http.StatusNoContent, story.browser().signIn(t, mail, decomposed).status)
	assert.Equal(t, http.StatusNoContent, story.browser().signIn(t, " CANARY.Person@Example.COM ", composed).status)

	for _, typed := range []string{strings.TrimSpace(composed), composed + " ", composed[:len(composed)-1]} {
		assert.Equal(t, "WRONG_PASSWORD", story.browser().signIn(t, mail, typed).code(t), "%q", typed)
	}

	var stored string

	require.NoError(t, story.admin.QueryRow(t.Context(), `select p.hash from courseflow.passwords p
		join courseflow.users u on u.id = p.user_id where u.email = $1`, mail).Scan(&stored))
	assert.True(t, strings.HasPrefix(stored, "$argon2id$"))
	story.secret(stored)
	story.noSecretInTheLog(t)
}

// Characters are counted as they are kept, however the keyboard sent them.
func TestAPasswordsCharactersAreCountedInOneUnicodeForm(t *testing.T) {
	t.Parallel()

	story := &journey{system: newSystem(t)}
	story.ownerSignsIn(t)

	const (
		mail       = "canary.counted@example.com"
		decomposed = "e\u0301"
	)

	body := acceptance(story.invitePerson(t, mail, ""))
	body["password"] = strings.Repeat(decomposed, 4)
	short := story.browser().post(t, "/invites/accept", body)
	assert.Contains(t, short.body, `"field":"password","rule":"min"`, "eight as sent, four as kept")

	body["password"] = strings.Repeat(decomposed+"7", 50)
	long := story.browser()
	require.Equal(t, http.StatusNoContent, long.post(t, "/invites/accept", body).status, "150 as sent, 100 as kept")

	changed := long.changePassword(t, strings.Repeat("\u00e97", 50), strings.Repeat(decomposed, 4))
	assert.Contains(t, changed.body, `"field":"newPassword","rule":"min"`)
}

// wrong sends that many wrong passwords, each of which is compared.
func wrong(t *testing.T, who *browser, mail string, times int) {
	t.Helper()

	for index := range times {
		require.Equal(t, "403 WRONG_PASSWORD", outcome(t, who.signIn(t, mail, wrongPassword)), "try %d", index+1)
	}
}

func TestWrongPasswordsForOneAddressFromOneCallerRunOut(t *testing.T) {
	t.Parallel()

	story := newCast(t)
	person, other := story.student(t), story.student(t)
	who := story.fresh()

	// Right ones give their try back.
	for range 12 {
		story.fresh().entered(t, person.mail)
		who.entered(t, person.mail)
	}

	// Those sign-ins took the place of their first browser's session.
	person.browser.entered(t, person.mail)
	wrong(t, who, person.mail, 10)

	refused := who.signIn(t, person.mail, password)
	assert.Equal(t, "429 TOO_MANY_REQUESTS", outcome(t, refused), "the right one too")
	assert.NotEmpty(t, refused.header.Get("Retry-After"))

	// The same count whichever way the password is offered.
	joined := who.post(t, "/invites/accept", joining(story.classToken(t, 5), person.mail))
	assert.Equal(t, "429 TOO_MANY_REQUESTS", outcome(t, joined))

	signedIn := person.browser.elsewhere()
	signedIn.address = who.address
	assert.Equal(t, "429 TOO_MANY_REQUESTS", outcome(t, signedIn.changePassword(t, password, password+" new")))
	assert.Equal(t, "429 TOO_MANY_REQUESTS", outcome(t, signedIn.deleteAccount(t, password)))

	// Neither the address from elsewhere nor the caller with another address is held back.
	story.fresh().entered(t, person.mail)
	who.entered(t, other.mail)
}

func TestWrongPasswordsForOneAddressFromEverywhereRunOut(t *testing.T) {
	t.Parallel()

	story := newCast(t)
	person := story.student(t)

	for range 5 {
		wrong(t, story.fresh(), person.mail, 10)
	}

	assert.Equal(t, "429 TOO_MANY_REQUESTS", outcome(t, story.fresh().signIn(t, person.mail, password)))
}

func TestWrongPasswordsFromOneCallerRunOut(t *testing.T) {
	t.Parallel()

	story := newCast(t)
	person := story.student(t)
	who := story.fresh()

	for index := range 10 {
		wrong(t, who, fmt.Sprintf("canary.nobody%d@example.com", index), 10)
	}

	assert.Equal(t, "429 TOO_MANY_REQUESTS", outcome(t, who.signIn(t, person.mail, password)))
	story.fresh().entered(t, person.mail)
}

// An owner's invite to an address that somebody joined with through a class link gives it to whom it belongs.
func TestAPersonalInviteTakesAnUnconfirmedAccountOver(t *testing.T) {
	t.Parallel()

	story := newCast(t)

	const (
		mail   = "canary.claimed@example.com"
		wanted = "canary rightful passphrase"
	)

	story.secret(wanted)

	squatter := story.fresh()
	join := joining(story.classToken(t, 5), mail)
	join["displayName"] = "Canary Squatter"
	require.Equal(t, http.StatusNoContent, squatter.post(t, "/invites/accept", join).status)

	confirmed := "select count(*) from courseflow.users where email = '" + mail + "' and email_confirmed"
	assert.Zero(t, story.count(t, confirmed))

	// A sign-in link sets a password and confirms nothing: the owner made it for the person, not for the address.
	link := acceptance(story.signInToken(t, squatter.viewer(t).ID))
	require.Equal(t, http.StatusNoContent, squatter.post(t, "/invites/accept", link).status)
	assert.Zero(t, story.count(t, confirmed))

	story.owner = story.owner.elsewhere()
	accept := acceptance(story.invitePerson(t, mail, ""))
	accept["password"] = wanted

	rightful := story.fresh()
	require.Equal(t, http.StatusNoContent, rightful.post(t, "/invites/accept", accept).status)

	squatter.signedOut(t)
	assert.Equal(t, "WRONG_PASSWORD", story.fresh().signIn(t, mail, password).code(t))
	assert.Equal(t, studentName, rightful.viewer(t).DisplayName, "the name typed with the invite")
	assert.Equal(t, 1, story.count(t, confirmed))
}

func TestAClassLinkForAMemberChangesNothingButTheirCourses(t *testing.T) {
	t.Parallel()

	story := newCast(t)
	person := story.student(t)
	token := story.classToken(t, 1)

	join := joining(token, person.mail)
	join["displayName"] = "Canary Other Name"
	require.Equal(t, http.StatusNoContent, story.fresh().post(t, "/invites/accept", join).status)

	// They had the course from their invite, so no use was taken.
	assert.Equal(t, 1, story.count(t, "select count(*) from courseflow.invites where kind = 'class' and uses = 0"))
	assert.Equal(t, studentName, person.browser.viewer(t).DisplayName)

	story.owner = story.owner.elsewhere()
	got := story.owner.run(t, "SetFeatureFlag", map[string]any{"name": "OPEN_CLASS_LINKS", "enabled": false})
	require.NotContains(t, got.body, `"errors"`)

	off := story.fresh().post(t, "/invites/accept", joining(token, person.mail))
	assert.Equal(t, "FEATURE_OFF", off.code(t), off.body)
}

// The owner code is the way back for an owner who lost their password.
func TestTheOwnerCodeSetsANewPassword(t *testing.T) {
	t.Parallel()

	story := newCast(t)

	const wanted = "canary replacement passphrase"

	story.secret(wanted)

	before := story.owner.copyOf()
	after := story.fresh()
	got := after.post(t, "/owner/session", map[string]any{"code": ownerCode, "password": wanted})
	require.Equal(t, http.StatusNoContent, got.status, got.body)

	before.signedOut(t)
	assert.Equal(t, "WRONG_PASSWORD", story.fresh().signIn(t, firstMail, password).code(t))
	assert.Equal(t, http.StatusNoContent, story.fresh().signIn(t, firstMail, wanted).status)
	assert.Equal(t, 1, story.count(t, "select count(*) from courseflow.users"))
}

// Only so many passwords are worked on at once. Who gets no turn in time is told to come back, and loses no try.
func TestWhenEveryTurnAtHashingIsTakenTheAnswerIsToComeBack(t *testing.T) {
	t.Parallel()

	require.Equal(t, 2, passwords.DefaultSettings().AtOnce, "what the program runs with: the server has 512 MB")

	story := &journey{system: newSystem(t)}
	story.rewire(t, story.database,
		passwords.Settings{MemoryKiB: 64 << 10, Rounds: 3, Lanes: 1, AtOnce: 1, Wait: time.Millisecond, Reserve: 0})

	requests := make([]func() answer, 0, 6)
	for range cap(requests) {
		who := story.fresh()

		requests = append(requests, func() answer { return who.signIn(t, "canary.nobody@example.com", wrongPassword) })
	}

	answers := atOnce(requests...)
	found := tally(t, answers)
	assert.Positive(t, found["403 WRONG_PASSWORD"], "%v", found)
	assert.Positive(t, found["429 TOO_MANY_REQUESTS"], "%v", found)
	assert.Len(t, found, 2, "%v", found)

	for _, got := range answers {
		if got.status == http.StatusTooManyRequests {
			// Picked at random, so that they do not all come back together.
			wait, err := strconv.Atoi(got.header.Get("Retry-After"))
			require.NoError(t, err)
			assert.True(t, wait >= 3 && wait <= 15, "%d seconds", wait)
		}
	}

	// Three counts for each wrong password that was compared, and none for those that got no turn.
	assert.Equal(t, 3*found["403 WRONG_PASSWORD"], story.count(t, "select count(*) from courseflow.wrong_codes"))
}

// Only the website's host is answered, and only it is believed about who is asking.
func TestBehindTheWebsitesHostAFakedHeaderGainsNoTries(t *testing.T) {
	t.Parallel()

	story := newCast(t)
	person := story.student(t)

	const host = "10.200.0.1:443"

	attempt := func(secret, forwarded, other, typed string) string {
		return outcome(t, story.browserAt(host).send(t, http.MethodPost, "/api/v1/session",
			map[string]any{"email": person.mail, "password": typed},
			headerSecret, secret, "X-Forwarded-For", forwarded, "X-Vercel-Forwarded-For", other))
	}

	for _, secret := range []string{"", "$SITE_PROXY_SECRET", proxySecret + "x"} {
		assert.Equal(t, "403 NOT_ALLOWED", attempt(secret, "203.0.113.1", "", password), "%q", secret)
		assert.Equal(t, "403 NOT_ALLOWED", attempt(secret, "203.0.113.1", "", wrongPassword), "%q", secret)
	}

	assert.Zero(t, story.count(t, "select count(*) from courseflow.wrong_codes"), "nothing was counted")

	for index := range 10 {
		forged := fmt.Sprintf("198.51.100.%d", index)
		require.Equal(t, "403 WRONG_PASSWORD",
			attempt(proxySecret, "203.0.113.1, "+forged, forged, wrongPassword), "try %d", index+1)
	}

	assert.Equal(t, "429 TOO_MANY_REQUESTS", attempt(proxySecret, "203.0.113.1", "198.51.100.99", password))
	assert.Equal(t, "204", attempt(proxySecret, "203.0.113.2", "", password), "another visitor behind the same host")

	story.noSecretInTheLog(t)
}
