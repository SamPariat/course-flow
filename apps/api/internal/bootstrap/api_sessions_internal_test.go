//go:build integration

package bootstrap

import (
	"net/http"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// Each use of this stops the person's sessions looking equally fresh, without waiting an hour.
const agedSessions = `update courseflow.login_sessions set last_used_at = last_used_at - interval '1 hour',
	created_at = created_at - interval '1 hour' where user_id = $1`

func (c *cast) age(t *testing.T, person actor) {
	t.Helper()

	_, err := c.admin.Exec(t.Context(), agedSessions, person.id)
	require.NoError(t, err)
}

func (c *cast) sessionsOf(t *testing.T, person actor) int {
	t.Helper()

	var found int

	require.NoError(t, c.admin.QueryRow(t.Context(),
		"select count(*) from courseflow.login_sessions where user_id = $1", person.id).Scan(&found))

	return found
}

// redeem signs the browser in with a code that the other one makes.
func redeem(t *testing.T, on, showing *browser) answer {
	t.Helper()

	return on.post(t, "/device-links/redeem", map[string]any{"code": deviceCode(t, showing)})
}

func isSignedIn(t *testing.T, who *browser, person actor) {
	t.Helper()

	assert.Equal(t, person.id, who.viewer(t).ID)
}

func TestAThirdDeviceEndsTheOneUsedLongestAgo(t *testing.T) {
	t.Parallel()

	story := newCast(t)
	first := story.student(t)
	story.age(t, first)

	second, third := story.fresh(), story.fresh()
	require.Equal(t, http.StatusNoContent, redeem(t, second, first.browser).status)
	story.age(t, first)

	// The first showed the code and is still the one used longest ago.
	require.Equal(t, http.StatusNoContent, redeem(t, third, second).status)

	first.browser.signedOut(t)
	isSignedIn(t, second, first)
	isSignedIn(t, third, first)
	assert.Equal(t, 2, story.sessionsOf(t, first))
}

func TestTheSameBrowserTwiceIsOneDevice(t *testing.T) {
	t.Parallel()

	story := newCast(t)
	person := story.student(t)
	story.age(t, person)

	second := story.fresh()
	require.Equal(t, http.StatusNoContent, redeem(t, second, person.browser).status)

	// The first is the older of the two. Signing in again on the second must not end it.
	require.Equal(t, http.StatusNoContent, redeem(t, second, person.browser).status)

	isSignedIn(t, person.browser, person)
	isSignedIn(t, second, person)
	assert.Equal(t, 2, story.sessionsOf(t, person))
}

func TestSigningInEndsWhoeverElseWasInThatBrowser(t *testing.T) {
	t.Parallel()

	story := newCast(t)
	stays, leaves := story.student(t), story.student(t)
	stolen := leaves.browser.copyOf()

	require.Equal(t, http.StatusNoContent, redeem(t, leaves.browser, stays.browser).status)

	isSignedIn(t, leaves.browser, stays)
	stolen.signedOut(t)
	assert.Zero(t, story.sessionsOf(t, leaves))
}

func TestARefusedSignInEndsNothing(t *testing.T) {
	t.Parallel()

	story := newCast(t)
	person := story.student(t)
	second := story.fresh()
	require.Equal(t, http.StatusNoContent, redeem(t, second, person.browser).status)

	got := second.post(t, "/device-links/redeem", map[string]any{"code": "ZZZZ-ZZZZ"})
	require.Equal(t, "LINK_UNKNOWN", got.code(t))

	isSignedIn(t, person.browser, person)
	isSignedIn(t, second, person)
}

func TestSessionsThatRanOutDoNotCountAndAreDeleted(t *testing.T) {
	t.Parallel()

	story := newCast(t)
	person := story.student(t)
	second, third := story.fresh(), story.fresh()
	require.Equal(t, http.StatusNoContent, redeem(t, second, person.browser).status)

	// The newer of the two has run out, so the older one stays.
	story.age(t, person)
	_, err := story.admin.Exec(t.Context(), `update courseflow.login_sessions set expires_at = now() - interval '1 day'
		where id = (select id from courseflow.login_sessions where user_id = $1 order by created_at desc limit 1)`,
		person.id)
	require.NoError(t, err)

	require.Equal(t, http.StatusNoContent, redeem(t, third, person.browser).status)

	isSignedIn(t, person.browser, person)
	isSignedIn(t, third, person)
	second.signedOut(t)
	assert.Equal(t, 2, story.sessionsOf(t, person))
}

// One person signs in from many places at once, each with an address of its own.
func TestManySignInsAtOnceLeaveTwoSessions(t *testing.T) {
	t.Parallel()

	story := newCast(t)
	person := story.student(t)

	requests := make([]func() answer, 0, 8)
	for range cap(requests) {
		on := story.fresh()

		requests = append(requests, func() answer { return on.signIn(t, person.mail, password) })
	}

	assert.Equal(t, map[string]int{"204": 8}, tally(t, atOnce(requests...)))
	assert.Equal(t, 2, story.sessionsOf(t, person))
}

// Each use of the owner code sets the password again, which ends every other way in.
func TestManyUsesOfTheOwnerCodeAtOnceLeaveOneSession(t *testing.T) {
	t.Parallel()

	story := newCast(t)

	requests := make([]func() answer, 0, 12)
	for range cap(requests) {
		on := story.fresh()

		requests = append(requests, func() answer {
			return on.post(t, "/owner/session", map[string]any{"code": ownerCode, "password": password})
		})
	}

	assert.Equal(t, map[string]int{"204": 12}, tally(t, atOnce(requests...)))
	assert.Equal(t, 1, story.count(t, "select count(*) from courseflow.login_sessions"))
}

func TestOwnersHaveTwoDevicesToo(t *testing.T) {
	t.Parallel()

	story := newCast(t)

	for range 3 {
		story.fresh().entered(t, firstMail)
	}

	assert.Equal(t, 2, story.count(t, "select count(*) from courseflow.login_sessions"))
}

func TestSigningInAgainInTheSameBrowserIsOneDevice(t *testing.T) {
	t.Parallel()

	story := newCast(t)
	person := story.student(t)
	story.age(t, person)

	second := story.fresh()
	require.Equal(t, http.StatusNoContent, redeem(t, second, person.browser).status)
	second.entered(t, person.mail)

	isSignedIn(t, person.browser, person)
	isSignedIn(t, second, person)
	assert.Equal(t, 2, story.sessionsOf(t, person))
}
