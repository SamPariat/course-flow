//go:build integration

package bootstrap

import (
	"net/http"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func spend(t *testing.T, on *browser, code string) answer {
	t.Helper()

	return on.post(t, "/device-links/redeem", map[string]any{"code": code})
}

// A code is a way in that stays on the screen. Signing out on a shared computer has to take it along.
func TestSigningOutEndsTheDeviceCode(t *testing.T) {
	t.Parallel()

	story := newCast(t)
	student := story.student(t)
	code := deviceCode(t, student.browser)

	got := student.browser.send(t, http.MethodDelete, "/api/v1/session", map[string]any{})
	require.Equal(t, http.StatusNoContent, got.status, got.body)

	assert.Equal(t, "LINK_UNKNOWN", spend(t, story.fresh(), code).code(t))
}

// The third device ends the one used longest ago, and whoever it was may have left a code behind.
func TestTheSessionThatMakesRoomTakesTheDeviceCodeAlong(t *testing.T) {
	t.Parallel()

	story := newCast(t)
	student := story.student(t)
	code := deviceCode(t, student.browser)

	story.fresh().entered(t, student.mail)
	story.fresh().entered(t, student.mail)
	student.browser.signedOut(t)

	assert.Equal(t, "LINK_UNKNOWN", spend(t, story.fresh(), code).code(t))
}

// Nothing ends with a second device, so the code is still good: also when redeeming it is what makes it the second.
func TestADeviceCodeOutlastsASignInThatEndsNoSession(t *testing.T) {
	t.Parallel()

	story := newCast(t)
	student := story.student(t)
	code := deviceCode(t, student.browser)

	story.fresh().entered(t, student.mail)

	got := spend(t, story.fresh(), code)
	assert.Equal(t, http.StatusNoContent, got.status, got.body)
}

// Somebody else signs in on the same computer: the session that was there ends, and its code with it.
func TestSomebodyElseSigningInOnTheBrowserEndsTheDeviceCode(t *testing.T) {
	t.Parallel()

	story := newCast(t)
	leaves, comes := story.student(t), story.student(t)
	code := deviceCode(t, leaves.browser)

	leaves.browser.entered(t, comes.mail)

	assert.Equal(t, "LINK_UNKNOWN", spend(t, story.fresh(), code).code(t))
}
