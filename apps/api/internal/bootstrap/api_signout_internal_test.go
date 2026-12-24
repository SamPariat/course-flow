//go:build integration

// cspell:words datname

package bootstrap

import (
	"context"
	"net/http"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// Somebody holds a copy of a browser's cookie. Its owner signs out everywhere while a request of the thief's is on its
// way, past the session check: nothing it was making may work afterwards.
func TestSigningOutEverywhereBeatsWhatIsOnItsWay(t *testing.T) {
	t.Parallel()

	story := &journey{system: newSystem(t)}
	story.ownerSignsIn(t)
	story.invite(t)

	for _, step := range []struct {
		name string
		run  func(t *testing.T)
	}{
		{"the password is not changed", story.passwordOnItsWay},
		{"no device code is made", story.deviceCodeOnItsWay},
		{"no sign-in link or invite is made", story.linksOnTheirWay},
	} {
		require.True(t, t.Run(step.name, step.run), "the later steps stand on this one")
	}
}

func (j *journey) ownerSignsIn(t *testing.T) {
	t.Helper()

	j.owner = j.browser()
	signedIn := j.owner.post(t, "/owner/session", map[string]any{
		"code": ownerCode, "password": password, "email": firstMail, "displayName": ownerName, "timeZone": "UTC",
	})
	require.Equal(t, http.StatusNoContent, signedIn.status, signedIn.body)
}

func signOutEverywhere(t *testing.T, who *browser) answer {
	t.Helper()

	return who.send(t, http.MethodDelete, "/api/v1/sessions", map[string]any{})
}

func (j *journey) passwordOnItsWay(t *testing.T) {
	t.Helper()

	thief := j.student.copyOf()
	both := j.behind(t, j.studentID,
		func() answer { return signOutEverywhere(t, j.student) },
		func() answer { return thief.changePassword(t, password, "canary thief passphrase") })

	assert.Equal(t, http.StatusNoContent, both[0].status, both[0].body)
	assert.Equal(t, "SIGNED_OUT", both[1].code(t), "%d %s", both[1].status, both[1].body)
	j.student.entered(t, studentMail)
}

func (j *journey) deviceCodeOnItsWay(t *testing.T) {
	t.Helper()

	thief := j.student.copyOf()
	both := j.behind(t, j.studentID,
		func() answer { return signOutEverywhere(t, j.student) },
		func() answer { return thief.post(t, "/device-links", map[string]any{}) })
	out, made := both[0], both[1]

	assert.Equal(t, http.StatusNoContent, out.status, out.body)
	assert.Equal(t, http.StatusUnauthorized, made.status, made.body)
	assert.Equal(t, "SIGNED_OUT", made.code(t))
	assert.Zero(t, j.count(t, "select count(*) from courseflow.device_links"))
}

func (j *journey) linksOnTheirWay(t *testing.T) {
	t.Helper()

	ownerID := j.owner.viewer(t).ID

	for name, ask := range map[string]struct {
		operation string
		variables map[string]any
	}{
		"a sign-in link for oneself":       {"CreateSignInLink", map[string]any{"personId": ownerID}},
		"a sign-in link for somebody else": {"CreateSignInLink", map[string]any{"personId": j.studentID}},
		"an invite for one's own address": {
			"InvitePeople", map[string]any{"people": []any{map[string]any{"email": firstMail}}},
		},
	} {
		thief := j.owner.copyOf()
		both := j.behind(t, ownerID,
			func() answer { return signOutEverywhere(t, j.owner) },
			func() answer { return thief.run(t, ask.operation, ask.variables) })
		out, made := both[0], both[1]

		assert.Equal(t, http.StatusNoContent, out.status, out.body)
		assert.Equal(t, "SIGNED_OUT", made.code(t), name)
		thief.signedOut(t)
		assert.Zero(t, j.count(t,
			"select count(*) from courseflow.invites where revoked_at is null and uses = 0"), name)

		j.ownerSignsIn(t)
	}
}

func (s *system) count(t *testing.T, sql string) int {
	t.Helper()

	var found int

	require.NoError(t, s.admin.QueryRow(t.Context(), sql).Scan(&found))

	return found
}

// behind holds a person's row, lines up the first request and then the second behind it, and lets go: the second has
// passed the session check while the first had not yet ended the session.
func (s *system) behind(t *testing.T, person string, first, second func() answer) [2]answer {
	t.Helper()

	watcher, err := pgx.Connect(t.Context(), s.database)
	require.NoError(t, err)

	defer func() { assert.NoError(t, watcher.Close(context.WithoutCancel(t.Context()))) }()

	holding, err := s.admin.Begin(t.Context())
	require.NoError(t, err)

	_, err = holding.Exec(t.Context(), "select 1 from courseflow.users where id = $1 for no key update", person)
	require.NoError(t, err)

	lineUp := func(request func() answer, position int) <-chan answer {
		answered := make(chan answer, 1)

		go func() { answered <- request() }()

		require.Eventually(t, func() bool {
			var waiting int

			err := watcher.QueryRow(t.Context(), `select count(*) from pg_stat_activity
				where datname = current_database() and wait_event_type = 'Lock'`).Scan(&waiting)

			return err == nil && waiting == position
		}, 10*time.Second, 10*time.Millisecond, "request %d does not wait", position)

		return answered
	}

	before, after := lineUp(first, 1), lineUp(second, 2)

	require.NoError(t, holding.Commit(t.Context()))

	return [2]answer{<-before, <-after}
}
