//go:build integration

// cspell:words testpackage

package bootstrap //nolint:testpackage // It uses the harness, which is inside the package.

import (
	"net/http"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// A signed-in person can ask for 300 codes a minute. There is one code a person at most, and what of theirs has run out
// goes when they sign in again.
func TestCodesAndSessionsThatRanOutAreRemoved(t *testing.T) {
	t.Parallel()

	story := newCast(t)
	student := story.student(t)

	for range 3 {
		deviceCode(t, student.browser)
	}

	assert.Equal(t, 1, story.count(t, "select count(*) from courseflow.device_links"))

	_, err := story.admin.Exec(t.Context(),
		"update courseflow.login_sessions set expires_at = now() - interval '1 day' where user_id = $1", student.id)
	require.NoError(t, err)

	token := story.signInToken(t, student.id)
	got := story.fresh().post(t, "/invites/accept", acceptance(token))
	require.Equal(t, http.StatusNoContent, got.status, got.body)

	assert.Equal(t, 1, story.sessionsOf(t, student))
}
