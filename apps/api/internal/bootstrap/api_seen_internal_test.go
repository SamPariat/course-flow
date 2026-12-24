//go:build integration

package bootstrap

import (
	"net/http"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// seen says whether the owner's list knows when the person was last here, and forgets it for the next way in.
func seen(t *testing.T, story *journey, mail string) bool {
	t.Helper()

	var known bool

	err := story.admin.QueryRow(t.Context(),
		"select last_seen_at is not null from courseflow.users where email = $1", mail).Scan(&known)
	require.NoError(t, err)

	_, err = story.admin.Exec(t.Context(), "update courseflow.users set last_seen_at = null where email = $1", mail)
	require.NoError(t, err)

	return known
}

func TestEveryWayInNotesThatThePersonWasHere(t *testing.T) {
	t.Parallel()

	story := &journey{system: newSystem(t)}
	story.ownerSignsIn(t)
	assert.True(t, seen(t, story, firstMail), "with the owner code, the first time")

	story.ownerSignsIn(t)
	assert.True(t, seen(t, story, firstMail), "with the owner code again")

	person := story.member(t, "new@example.com")
	assert.True(t, seen(t, story, person.mail), "by accepting an invite")

	var link struct {
		URL string `json:"url"`
	}

	story.owner.data(t, "CreateSignInLink", map[string]any{"personId": person.id}, "createSignInLink", &link)
	got := story.browser().post(t, "/invites/accept", acceptance(story.linkToken(t, link.URL)))
	require.Equal(t, http.StatusNoContent, got.status, got.body)
	assert.True(t, seen(t, story, person.mail), "by a sign-in link")

	// The link ended their other sessions.
	person.entered(t, person.mail)
	seen(t, story, person.mail)

	got = story.browser().post(t, "/device-links/redeem", map[string]any{"code": deviceCodeOf(t, person.browser)})
	require.Equal(t, http.StatusNoContent, got.status, got.body)
	assert.True(t, seen(t, story, person.mail), "by a device code")

	story.browser().entered(t, person.mail)
	assert.True(t, seen(t, story, person.mail), "by signing in")
}
