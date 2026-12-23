package bootstrap

import (
	"bytes"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestConfigUsesDefaults(t *testing.T) {
	t.Parallel()

	config, err := loadConfig([]string{"DATABASE_URL=postgres://localhost/db"})
	require.NoError(t, err)

	assert.Equal(t, 8080, config.Port)
	assert.Equal(t, "dev", config.Release)
	assert.Empty(t, config.TrustedProxies)
}

func TestConfigRefusesWrongSettings(t *testing.T) {
	t.Parallel()

	//nolint:gosec // Not a real password: the test checks that it is never repeated.
	const database = "DATABASE_URL=postgres://owner:canary-password@localhost/db"

	for name, test := range map[string]struct {
		environ []string
		says    string
	}{
		"no database":       {environ: nil, says: "DATABASE_URL is not set"},
		"port is a word":    {environ: []string{database, "PORT=canary-password"}, says: "Port cannot be read"},
		"port out of range": {environ: []string{database, "PORT=70000"}, says: `Port breaks the rule "max"`},
		"proxy is a name": {
			environ: []string{database, "TRUSTED_PROXIES=example.com"},
			says:    `TrustedProxies[0] breaks the rule "cidr|ip"`,
		},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()

			_, err := loadConfig(test.environ)
			require.ErrorIs(t, err, errSettings)
			require.ErrorContains(t, err, test.says)
			assert.NotContains(t, err.Error(), "canary-password")
		})
	}
}

func TestProgramExplainsWhyItCannotStart(t *testing.T) {
	t.Parallel()

	for name, test := range map[string]struct {
		environ []string
		args    []string
		exit    int
		says    string
	}{
		"no settings": {environ: nil, args: nil, exit: exitUsage, says: "DATABASE_URL is not set"},
		"unknown command": {
			environ: []string{"DATABASE_URL=postgres://localhost/db"},
			args:    []string{"dance"}, exit: exitUsage, says: "unknown command",
		},
		"bad address": {
			environ: []string{"DATABASE_URL=postgres://owner:canary-password@local host:x/db"},
			args:    []string{"migrate"}, exit: exitFailed, says: "DATABASE_URL is not a valid PostgreSQL address",
		},
		"nothing to check": {
			environ: []string{"DATABASE_URL=postgres://localhost/db", "PORT=1"},
			args:    []string{"healthcheck"}, exit: exitFailed, says: "connection refused",
		},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()

			var out bytes.Buffer

			assert.Equal(t, test.exit, NewCLI(&out, test.environ).Run(t.Context(), test.args))
			assert.Contains(t, out.String(), test.says)
			assert.NotContains(t, out.String(), "canary-password")
		})
	}
}
