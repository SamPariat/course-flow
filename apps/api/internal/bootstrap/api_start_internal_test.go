//go:build integration

package bootstrap

import (
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// Trying again cannot mend a wrong password or a database that is not there, and neither line says where it looked.
func TestAStartThatCannotBeMendedByWaitingEndsAtOnce(t *testing.T) {
	t.Parallel()

	for name, spoil := range map[string]func(*url.URL){
		"wrong password": func(address *url.URL) {
			address.User = url.UserPassword(address.User.Username(), "canary-pw")
		},
		"missing database": func(address *url.URL) { address.Path = "/canary_nothing" },
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()

			address, err := url.Parse(emptyDatabase(t))
			require.NoError(t, err)
			spoil(address)

			api := launch(t, address.String())

			require.True(t, api.exitsWithin(10*time.Second), "%s", api.log)
			assert.NotZero(t, api.command.ProcessState.ExitCode())
			assert.Contains(t, api.log.String(), `"level":"ERROR"`)
			assert.NotContains(t, api.log.String(), "canary-pw")
			assert.NotContains(t, api.log.String(), "canary_nothing")
			assert.NotContains(t, api.log.String(), address.Host)
		})
	}
}

// A stop ends the waiting, and each try so far is one warning without the address.
func TestAStopEndsTheWaitForTheDatabase(t *testing.T) {
	t.Parallel()

	api := launch(t, "postgres://owner:canary-pw@127.0.0.1:1/db?sslmode=disable")
	require.Eventually(t, func() bool { return strings.Count(api.log.String(), `"level":"WARN"`) >= 2 },
		20*time.Second, 50*time.Millisecond, "%s", api.log)

	api.signal(t)

	require.True(t, api.exitsWithin(5*time.Second), "%s", api.log)
	assert.Zero(t, api.command.ProcessState.ExitCode(), api.log)
	assert.NotContains(t, api.log.String(), "canary-pw")
	assert.NotContains(t, api.log.String(), "127.0.0.1:1")
}
