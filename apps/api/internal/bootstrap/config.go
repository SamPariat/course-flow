// Package bootstrap reads the settings and wires the API together. No other package knows every adapter.
package bootstrap

import (
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/url"
	"reflect"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/caarlos0/env/v11"
	"github.com/go-playground/validator/v10"

	"github.com/SamPariat/course-flow/apps/api/internal/adapters/outbound/postgres"
	"github.com/SamPariat/course-flow/apps/api/internal/platform/logging"
)

const (
	shortestOwnerCode   = 16
	shortestProxySecret = 32
	// Supabase's transaction pooler, which cannot keep the locks that migrations need.
	transactionPoolerPort = 6543
)

// Config holds every setting. The README's settings table lists the same names.
type Config struct {
	Port            int            `env:"PORT"                  envDefault:"8080"       validate:"min=1,max=65535"`
	DatabaseURL     logging.Secret `env:"DATABASE_URL,required"`
	DatabasePool    int32          `env:"DATABASE_POOL"         envDefault:"8"          validate:"min=1,max=50"`
	LogLevel        slog.Level     `env:"LOG_LEVEL"             envDefault:"info"`
	Release         string         `env:"RENDER_GIT_COMMIT"     envDefault:"dev"        validate:"required,max=64"`
	TrustedProxies  []string       `env:"TRUSTED_PROXIES"       validate:"dive,cidr|ip"`
	ShutdownTimeout time.Duration  `env:"SHUTDOWN_TIMEOUT"      envDefault:"20s"        validate:"min=1s,max=5m"`

	// SiteURL is the website's origin. Cookies, links and redirects are made for it.
	SiteURL      string `env:"SITE_URL,required"`
	CookieSecure bool   `env:"COOKIE_SECURE"     envDefault:"true"`
	// OwnerSetupCode makes the first owner. Without it there is no way in with a code.
	OwnerSetupCode logging.Secret `env:"OWNER_SETUP_CODE"`
	// SiteProxySecret is what the website's host adds to each request it passes on. With it, the API answers nobody
	// else.
	SiteProxySecret logging.Secret `env:"SITE_PROXY_SECRET"`
}

var errSettings = errors.New("settings are missing or wrong")

func loadConfig(environ []string) (*Config, error) {
	config := new(Config)

	options := env.Options{Environment: env.ToMap(environ)} //nolint:exhaustruct_v5 // The other defaults are right.
	if err := env.ParseWithOptions(config, options); err != nil {
		return config, fmt.Errorf("%w: %s", errSettings, namesOnly(err))
	}

	validate := validator.New(validator.WithRequiredStructEnabled())
	validate.RegisterTagNameFunc(settingName)

	if err := validate.Struct(config); err != nil {
		return config, fmt.Errorf("%w: %s", errSettings, invalidNames(err))
	}

	if wrong := config.check(); len(wrong) > 0 {
		return config, fmt.Errorf("%w: %s", errSettings, strings.Join(wrong, ", "))
	}

	return config, nil
}

// check applies the rules that tags cannot say, and writes SITE_URL the way a browser writes an origin.
func (c *Config) check() []string {
	wrong := c.checkDatabase()

	site, ok := originOf(c.SiteURL)

	switch {
	case !ok:
		wrong = append(wrong,
			"SITE_URL has to be an origin such as https://example.com, and http only for localhost")
	case !c.CookieSecure && !site.isLocal:
		wrong = append(wrong, "COOKIE_SECURE can be false only when SITE_URL is localhost")
	default:
		c.SiteURL = site.url
	}

	wrong = append(wrong, c.checkProxySecret(ok && !site.isLocal)...)

	if code := c.OwnerSetupCode.Reveal(); code != "" && utf8.RuneCountInString(code) < shortestOwnerCode {
		wrong = append(wrong, "OWNER_SETUP_CODE must have at least 16 characters")
	}

	return wrong
}

// checkProxySecret asks for a long one when the site is not on this computer. A value that starts with "$" is the name
// of a variable that nobody filled in, which anybody could guess.
func (c *Config) checkProxySecret(required bool) []string {
	secret := c.SiteProxySecret.Reveal()

	switch {
	case secret == "" && required:
		return []string{"SITE_PROXY_SECRET is needed when SITE_URL is not this computer"}
	case strings.HasPrefix(secret, "$"):
		return []string{"SITE_PROXY_SECRET starts with $, so a variable was not filled in"}
	case secret != "" && utf8.RuneCountInString(secret) < shortestProxySecret:
		return []string{"SITE_PROXY_SECRET must have at least 32 characters"}
	default:
		return nil
	}
}

// checkDatabase holds a database at Supabase to encryption and to a connection that lasts. An address that cannot be
// read is reported when it is opened.
func (c *Config) checkDatabase() []string {
	servers, err := postgres.Servers(c.DatabaseURL)
	if err != nil {
		return nil
	}

	var open, pooled bool

	for _, server := range servers {
		host := strings.TrimSuffix(strings.ToLower(server.Host), ".")
		if strings.HasSuffix(host, ".supabase.com") || strings.HasSuffix(host, ".supabase.co") {
			open = open || !server.Encrypted
			pooled = pooled || server.Port == transactionPoolerPort
		}
	}

	var wrong []string
	if open {
		wrong = append(wrong,
			"DATABASE_URL has to ask for encryption at Supabase: sslmode=require, verify-ca or verify-full")
	}

	if pooled {
		wrong = append(wrong, "DATABASE_URL must not use port 6543 at Supabase, which is the transaction pooler")
	}

	return wrong
}

// origin is a site's address: scheme, host and port.
type origin struct {
	url string
	// isLocal is true for this computer.
	isLocal bool
}

// originOf reads a web address that is nothing but an origin. https is asked for, except on this computer.
func originOf(text string) (origin, bool) {
	address, err := url.Parse(text)
	if err != nil || address.Host == "" || address.Hostname() == "" {
		return origin{url: "", isLocal: false}, false
	}

	local := slices.Contains([]string{"localhost", "127.0.0.1", "::1"}, address.Hostname())

	if holdsMoreThanAnOrigin(address) || (address.Scheme != "https" && (address.Scheme != "http" || !local)) {
		return origin{url: "", isLocal: false}, false
	}

	host := withoutUsualPort(address.Scheme, strings.ToLower(address.Host))

	return origin{url: address.Scheme + "://" + host, isLocal: local}, true
}

func holdsMoreThanAnOrigin(address *url.URL) bool {
	return address.User != nil || address.RawQuery != "" || address.ForceQuery || address.Fragment != "" ||
		(address.Path != "" && address.Path != "/")
}

// withoutUsualPort leaves out the port that a browser leaves out of an origin.
func withoutUsualPort(scheme, host string) string {
	name, port, err := net.SplitHostPort(host)
	if err != nil || port != map[string]string{"https": "443", "http": "80"}[scheme] {
		return host
	}

	return strings.TrimSuffix(net.JoinHostPort(name, ""), ":")
}

// settingName is what a setting is called outside the program.
//
//nolint:gocritic // The validator fixes this signature.
func settingName(field reflect.StructField) string {
	name, _, _ := strings.Cut(field.Tag.Get("env"), ",")

	return name
}

// namesOnly reports which settings failed without repeating their values, which can be secrets.
func namesOnly(err error) string {
	failures, ok := errors.AsType[env.AggregateError](err)
	if !ok {
		return "unreadable"
	}

	names := make([]string, 0, len(failures.Errors))

	for _, failure := range failures.Errors {
		if missing, isMissing := errors.AsType[env.VarIsNotSetError](failure); isMissing {
			names = append(names, missing.Key+" is not set")
		} else if wrong, isWrong := errors.AsType[env.ParseError](failure); isWrong {
			names = append(names, nameOfField(wrong.Name)+" cannot be read")
		}
	}

	return strings.Join(names, ", ")
}

func nameOfField(field string) string {
	if found, ok := reflect.TypeFor[Config]().FieldByName(field); ok {
		return settingName(found)
	}

	return field
}

func invalidNames(err error) string {
	failures, ok := errors.AsType[validator.ValidationErrors](err)
	if !ok {
		return "unreadable"
	}

	names := make([]string, 0, len(failures))
	for _, failure := range failures {
		names = append(names, fmt.Sprintf("%s breaks the rule %q", failure.Field(), failure.Tag()))
	}

	return strings.Join(names, ", ")
}
