//go:build integration

// cspell:words testpackage

package bootstrap //nolint:testpackage // It needs the whole-API harness, which is in this package.

// What the API's log and the database's own log hold after refusals and failures that name people.

import (
	"context"
	"io"
	"net/http"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"github.com/testcontainers/testcontainers-go"
	container "github.com/testcontainers/testcontainers-go/modules/postgres"
)

// loggedSystem is newSystem on a database whose own log can be read.
func loggedSystem(t *testing.T) (*system, func() string) {
	t.Helper()

	server, err := container.Run(t.Context(), "postgres:17.12-alpine3.24", container.BasicWaitStrategies())
	testcontainers.CleanupContainer(t, server)
	require.NoError(t, err)

	address := server.MustConnectionString(t.Context(), "sslmode=disable")
	made := newSystem(t, "DATABASE_URL="+address)

	admin, err := pgx.Connect(t.Context(), address)
	require.NoError(t, err)
	t.Cleanup(func() { assert.NoError(t, admin.Close(context.WithoutCancel(t.Context()))) })

	made.database, made.admin = address, admin

	return made, func() string {
		reader, err := server.Logs(t.Context())
		require.NoError(t, err)

		written, err := io.ReadAll(reader)
		require.NoError(t, err)

		return string(written)
	}
}

func TestRefusalsAboutPeopleStayOutOfBothLogs(t *testing.T) {
	t.Parallel()

	made, databaseLog := loggedSystem(t)
	story := &journey{system: made}
	story.ownerSignsIn(t)

	person := story.member(t, "canary.person@gmail.com")
	other := story.member(t, "canary.other@gmail.com")
	assert.Equal(t, "WRONG_PASSWORD", other.signIn(t, person.mail, "canary wrong passphrase").code(t))

	// A class link, pressed twice at once, so that the database refuses the second account.
	var link newInvite

	story.owner.data(t, "CreateClassLink",
		map[string]any{"input": map[string]any{"label": "canary batch", "maxUses": 5, "validDays": 7}},
		"createClassLink", &link)

	join := joining(story.linkToken(t, link.URL), "canary.twice@gmail.com")
	one, two := story.browser(), story.browser()
	story.lineUpBehind(t, "lock table courseflow.passwords in exclusive mode",
		func() answer { return one.post(t, "/invites/accept", join) },
		func() answer { return two.post(t, "/invites/accept", join) })

	assert.Equal(t, "WRONG_PASSWORD", person.deleteAccount(t, "canary wrong passphrase").code(t))
	assert.Equal(t, "WRONG_PASSWORD", person.changePassword(t, "canary wrong passphrase", password).code(t))
	story.owner.run(t, "UpdateProfile", map[string]any{"input": map[string]any{"timeZone": "canary/zone"}})
	story.owner.run(t, "InvitePeople", map[string]any{"people": []any{map[string]any{"email": "canary bad"}}})

	assert.NotContains(t, strings.ToLower(story.log.String()), "canary", "the API's log")

	// PostgreSQL leaves the key out of a violation on a table with row level security, and does not log parameters.
	written := databaseLog()
	require.Contains(t, written, "users_email_key", "the violation happened and was logged")
	assert.NotContains(t, story.log.String(), "argon2id")
	assert.NotContains(t, strings.ToLower(written), "canary", "the database's log")
}

// A browser's report cannot make a second log line, whatever it holds.
func TestABrowserReportStaysOnItsOwnLine(t *testing.T) {
	t.Parallel()

	story := &journey{system: newSystem(t)}
	forged := `{"level":"ERROR","msg":"forged"}`
	entry := map[string]any{"level": "warn", "event": "script_failed", "stack": "at a\r\n" + forged + "\u2028" + forged}

	// The page's address may hold anything: the log's encoding is what keeps it on its line.
	entry["route"] = "/a\n" + forged
	got := story.browser().post(t, "/client-logs", map[string]any{"release": "1", "entries": []any{entry}})
	require.Equal(t, http.StatusNoContent, got.status, got.body)

	for _, field := range []string{"requestId", "errorCode"} {
		bad := map[string]any{"level": "warn", "event": "script_failed", field: "/a\n" + forged}
		refused := story.browser().post(t, "/client-logs", map[string]any{"release": "1", "entries": []any{bad}})
		assert.Equal(t, http.StatusUnprocessableEntity, refused.status, field)
	}

	for line := range strings.SplitSeq(story.log.String(), "\n") {
		assert.False(t, strings.HasPrefix(line, `{"level":"ERROR"`), line)
		assert.NotContains(t, line, `"msg":"forged"`)
	}
}
