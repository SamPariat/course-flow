package bootstrap

import (
	"bytes"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const secretSetting = "SITE_PROXY_SECRET=canary-proxy-secret-0123456789abcdef" //nolint:gosec // Made up.

func TestConfigUsesDefaults(t *testing.T) {
	t.Parallel()

	config, err := loadConfig([]string{
		"DATABASE_URL=postgres://localhost/db", "SITE_URL=https://courseflow.example", secretSetting,
	})
	require.NoError(t, err)

	assert.Equal(t, 8080, config.Port)
	assert.Equal(t, "dev", config.Release)
	assert.Empty(t, config.TrustedProxies)
	assert.True(t, config.CookieSecure)
}

func TestConfigWritesTheOriginAsABrowserDoes(t *testing.T) {
	t.Parallel()

	for given, origin := range map[string]string{
		"https://CourseFlow.example":      "https://courseflow.example",
		"https://courseflow.example/":     "https://courseflow.example",
		"https://courseflow.example:443":  "https://courseflow.example",
		"https://courseflow.example:8443": "https://courseflow.example:8443",
		"http://localhost:80":             "http://localhost",
		"http://localhost:4300":           "http://localhost:4300",
		"http://127.0.0.1:4300":           "http://127.0.0.1:4300",
		"http://[::1]:4300":               "http://[::1]:4300",
		"https://[::1]:443":               "https://[::1]",
	} {
		config, err := loadConfig([]string{"DATABASE_URL=postgres://localhost/db", "SITE_URL=" + given, secretSetting})
		require.NoError(t, err, given)
		assert.Equal(t, origin, config.SiteURL, given)
	}
}

func TestConfigRefusesWrongSettings(t *testing.T) {
	t.Parallel()

	//nolint:gosec // Not a real password: the test checks that it is never repeated.
	const database = "DATABASE_URL=postgres://owner:canary-password@localhost/db"

	const site = "SITE_URL=https://courseflow.example"

	with := func(more ...string) []string { return append([]string{database, site, secretSetting}, more...) }
	siteURL := func(value string) []string { return []string{database, "SITE_URL=" + value} }

	const badSite = "SITE_URL has to be an origin"

	for name, test := range map[string]struct {
		environ []string
		says    string
	}{
		"no database":       {environ: []string{site}, says: "DATABASE_URL is not set"},
		"port is a word":    {environ: with("PORT=canary-password"), says: "PORT cannot be read"},
		"port out of range": {environ: with("PORT=70000"), says: `PORT breaks the rule "max"`},
		"proxy is a name": {
			environ: with("TRUSTED_PROXIES=example.com"),
			says:    `TRUSTED_PROXIES[0] breaks the rule "cidr|ip"`,
		},
		"no site":              {environ: []string{database}, says: "SITE_URL is not set"},
		"site over http":       {environ: siteURL("http://canary-password.example"), says: badSite},
		"site with a path":     {environ: siteURL("https://a.example/canary-password"), says: badSite},
		"site with a question": {environ: siteURL("https://a.example?canary-password"), says: badSite},
		"site with a user":     {environ: siteURL("https://canary-password@a.example"), says: badSite},
		"site with no scheme":  {environ: siteURL("canary-password.example"), says: badSite},
		"site of another kind": {environ: siteURL("ftp://localhost"), says: badSite},
		"open cookies on the web": {
			environ: with("COOKIE_SECURE=false"), says: "COOKIE_SECURE can be false only when SITE_URL is localhost",
		},
		"secure is a word": {environ: with("COOKIE_SECURE=canary-password"), says: "COOKIE_SECURE cannot be read"},
		"short owner code": {
			environ: with("OWNER_SETUP_CODE=canary-password"), says: "OWNER_SETUP_CODE must have at least 16",
		},
		"no proxy secret": {environ: []string{database, site}, says: "SITE_PROXY_SECRET is needed"},
		"short proxy secret": {
			environ: []string{database, site, "SITE_PROXY_SECRET=canary-password"},
			says:    "SITE_PROXY_SECRET must have at least 32",
		},
		"short proxy secret at home": {
			environ: []string{database, "SITE_URL=http://localhost", "SITE_PROXY_SECRET=canary-password"},
			says:    "SITE_PROXY_SECRET must have at least 32",
		},
		"proxy secret never filled in": {
			environ: []string{database, site, "SITE_PROXY_SECRET=$canary-password-canary-password-canary"},
			says:    "SITE_PROXY_SECRET starts with $",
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
			environ: []string{"DATABASE_URL=postgres://localhost/db", "SITE_URL=http://localhost"},
			args:    []string{"dance"}, exit: exitUsage, says: "unknown command",
		},
		"bad address": {
			environ: []string{
				"DATABASE_URL=postgres://owner:canary-password@local host:x/db", "SITE_URL=http://localhost",
			},
			args: []string{"migrate"}, exit: exitFailed, says: "DATABASE_URL is not a valid PostgreSQL address",
		},
		"nothing to check": {
			environ: []string{"DATABASE_URL=postgres://localhost/db", "PORT=1", "SITE_URL=http://localhost"},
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

// The website's host and the database at Supabase are reached over the open network.
func TestADatabaseAtSupabaseIsReachedEncryptedAndNotThroughTheTransactionPooler(t *testing.T) {
	t.Parallel()

	const (
		open   = "DATABASE_URL has to ask for encryption"
		pooled = "DATABASE_URL must not use port 6543"
		direct = "postgres://owner:canary-password@db.canary.supabase.co:5432/postgres" //nolint:gosec // Made up.
		shared = "postgres://owner:canary-password@aws-0-canary.pooler.supabase.com"    //nolint:gosec // Made up.
	)

	for name, test := range map[string]struct {
		url  string
		says []string
	}{
		"require":            {url: direct + "?sslmode=require"},
		"verify-full":        {url: direct + "?sslmode=verify-full&sslrootcert=system"},
		"the session pooler": {url: shared + ":5432/postgres?sslmode=require"},
		"no sslmode":         {url: direct, says: []string{open}},
		"prefer":             {url: direct + "?sslmode=prefer", says: []string{open}},
		"allow":              {url: direct + "?sslmode=allow", says: []string{open}},
		"disable":            {url: direct + "?sslmode=disable", says: []string{open}},
		//nolint:gosec // Made up.
		"capital letters": {
			url:  "postgres://o:canary-password@DB.CANARY.SUPABASE.CO./p",
			says: []string{open},
		},
		"the transaction pooler": {url: shared + ":6543/postgres?sslmode=require", says: []string{pooled}},
		"both wrong":             {url: shared + ":6543/postgres", says: []string{open, pooled}},
		"as keys and values": {
			url: "host=db.canary.supabase.co port=6543 sslmode=require", says: []string{pooled},
		},
		"the host in the query":   {url: "postgres://localhost/p?host=db.canary.supabase.co", says: []string{open}},
		"the second of two hosts": {url: "postgres://o@localhost,db.canary.supabase.co/p", says: []string{open}},
		//nolint:gosec // Made up.
		"somewhere else": {
			url: "postgres://owner:canary-password@localhost:6543/db?sslmode=disable",
		},
		"a name that only ends so": {url: "postgres://o@notsupabase.com/p?sslmode=disable"},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()

			_, err := loadConfig([]string{"DATABASE_URL=" + test.url, "SITE_URL=http://localhost"})
			if len(test.says) == 0 {
				require.NoError(t, err)

				return
			}

			require.ErrorIs(t, err, errSettings)

			for _, says := range test.says {
				require.ErrorContains(t, err, says)
			}

			assert.NotContains(t, strings.ToLower(err.Error()), "canary")
		})
	}
}

func TestTheSettingsCommandSaysWhatIsWrongByName(t *testing.T) {
	t.Parallel()

	for name, test := range map[string]struct {
		environ []string
		says    string
	}{
		"a missing setting": {environ: []string{"SITE_URL=http://localhost"}, says: "DATABASE_URL is not set"},
		"a short secret": {
			environ: []string{
				"DATABASE_URL=postgres://localhost/db", "SITE_URL=http://localhost",
				"OWNER_SETUP_CODE=canary-password",
			},
			says: "OWNER_SETUP_CODE must have at least 16",
		},
		"an address that cannot be read": {
			environ: []string{
				"DATABASE_URL=postgres://owner:canary-password@local host:x/db", "SITE_URL=http://localhost",
			},
			says: "DATABASE_URL is not a valid PostgreSQL address",
		},
		"a database that is not there": {
			environ: []string{
				"DATABASE_URL=postgres://owner:canary-password@127.0.0.1:1/db?sslmode=disable",
				"SITE_URL=http://localhost",
			},
			says: "DATABASE_URL: the database cannot be reached",
		},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()

			var out bytes.Buffer

			assert.Equal(t, exitFailed, NewCLI(&out, test.environ).Run(t.Context(), []string{"settings"}))
			assert.Contains(t, out.String(), test.says)
			assert.NotContains(t, out.String(), "canary-password")
			assert.NotContains(t, out.String(), "127.0.0.1")
		})
	}
}
