// Package bootstrap reads the settings and wires the API together. No other package knows every adapter.
package bootstrap

import (
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"time"

	"github.com/caarlos0/env/v11"
	"github.com/go-playground/validator/v10"

	"github.com/SamPariat/course-flow/apps/api/internal/platform/logging"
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
}

var errSettings = errors.New("settings are missing or wrong")

func loadConfig(environ []string) (*Config, error) {
	config := new(Config)

	options := env.Options{Environment: env.ToMap(environ)} //nolint:exhaustruct_v5 // The other defaults are right.
	if err := env.ParseWithOptions(config, options); err != nil {
		return config, fmt.Errorf("%w: %s", errSettings, namesOnly(err))
	}

	if err := validator.New(validator.WithRequiredStructEnabled()).Struct(config); err != nil {
		return config, fmt.Errorf("%w: %s", errSettings, invalidNames(err))
	}

	return config, nil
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
			names = append(names, wrong.Name+" cannot be read")
		}
	}

	return strings.Join(names, ", ")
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
