//go:build integration

package bootstrap

import (
	"net/http"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const claimedMail = "canary.claimed@example.com"

// squatting is somebody who joined through a class link with another person's address, and the invite that the owner
// then sent to that address.
func squatting(t *testing.T) (*cast, actor, string) {
	t.Helper()

	story := newCast(t)
	squatter := actor{mail: claimedMail, browser: story.fresh()}

	join := joining(story.classToken(t, 5), claimedMail)
	join["displayName"] = "Canary Squatter"
	got := squatter.browser.post(t, "/invites/accept", join)
	require.Equal(t, http.StatusNoContent, got.status, got.body)
	squatter.id = squatter.browser.viewer(t).ID

	story.owner = story.owner.elsewhere()

	invite := story.invitePerson(t, claimedMail, "")

	return story, squatter, invite
}

// Nothing proves that whoever joined with a class link holds the address, so nothing they do to their own account takes
// the invite from the person who does.
func TestASquatterCannotEndTheInviteOfTheAddress(t *testing.T) {
	t.Parallel()

	for name, act := range map[string]func(t *testing.T, story *cast, squatter actor) answer{
		"a new password": func(t *testing.T, _ *cast, squatter actor) answer {
			t.Helper()

			return squatter.browser.changePassword(t, password, password+" again")
		},
		"signing out everywhere": func(t *testing.T, _ *cast, squatter actor) answer {
			t.Helper()

			return signOutEverywhere(t, squatter.browser)
		},
		"deleting the account": func(t *testing.T, _ *cast, squatter actor) answer {
			t.Helper()

			return squatter.browser.deleteAccount(t, password)
		},
		"a sign-in link": func(t *testing.T, story *cast, squatter actor) answer {
			t.Helper()

			return squatter.browser.post(t, "/invites/accept", acceptance(story.signInToken(t, squatter.id)))
		},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()

			story, squatter, invite := squatting(t)
			got := act(t, story, squatter)
			require.Equal(t, http.StatusNoContent, got.status, got.body)

			rightful := story.fresh()
			accepted := rightful.post(t, "/invites/accept", acceptance(invite))
			require.Equal(t, http.StatusNoContent, accepted.status, accepted.body)
			assert.Equal(t, claimedMail, rightful.viewer(t).Email)
			assert.Equal(t, 1, story.count(t,
				"select count(*) from courseflow.users where email = '"+claimedMail+"' and email_confirmed"))
		})
	}
}

func TestWhatTheOwnerDoesToASquatterEndsTheInvite(t *testing.T) {
	t.Parallel()

	for _, operation := range []string{"SuspendPerson", "SignOutPerson", "RemovePerson"} {
		t.Run(operation, func(t *testing.T) {
			t.Parallel()

			story, squatter, invite := squatting(t)
			story.owner = story.owner.elsewhere()
			got := story.owner.run(t, operation, map[string]any{"id": squatter.id})
			require.NotContains(t, got.body, `"errors"`)

			accepted := story.fresh().post(t, "/invites/accept", acceptance(invite))
			assert.Equal(t, "LINK_EXPIRED", accepted.code(t), accepted.body)
		})
	}
}

// Somebody whose address is confirmed still ends it.
func TestAConfirmedPersonsNewPasswordEndsTheInviteOfTheirAddress(t *testing.T) {
	t.Parallel()

	story := newCast(t)
	person := story.student(t)
	story.owner = story.owner.elsewhere()
	invite := story.invitePerson(t, person.mail, "")

	got := person.browser.changePassword(t, password, password+" again")
	require.Equal(t, http.StatusNoContent, got.status, got.body)

	accepted := story.fresh().post(t, "/invites/accept", acceptance(invite))
	assert.Equal(t, "LINK_EXPIRED", accepted.code(t), accepted.body)
}

// The address is confirmed only after the other ways in are ended, and all that was the squatter's still goes.
func TestTheInviteEndsWhatTheSquatterHad(t *testing.T) {
	t.Parallel()

	story, squatter, invite := squatting(t)
	code := deviceCode(t, squatter.browser)
	link := story.signInToken(t, squatter.id)

	got := story.fresh().post(t, "/invites/accept", acceptance(invite))
	require.Equal(t, http.StatusNoContent, got.status, got.body)

	squatter.browser.signedOut(t)
	assert.Equal(t, "LINK_UNKNOWN", story.fresh().post(t, "/device-links/redeem", map[string]any{"code": code}).code(t))
	assert.Equal(t, "LINK_EXPIRED", story.fresh().post(t, "/invites/accept", acceptance(link)).code(t))
	assert.Zero(t, story.count(t, `select count(*) from courseflow.invites
		where kind <> 'class' and revoked_at is null and uses < max_uses`))
}
