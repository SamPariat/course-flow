package bootstrap

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net"
	"net/http"
	"strconv"
	"time"

	"github.com/SamPariat/course-flow/apps/api/internal/adapters/inbound/httpapi"
	"github.com/SamPariat/course-flow/apps/api/internal/adapters/outbound/postgres"
	"github.com/SamPariat/course-flow/apps/api/internal/app/health"
	"github.com/SamPariat/course-flow/apps/api/internal/platform/logging"
)

const (
	exitOK     = 0
	exitFailed = 1
	exitUsage  = 2

	readHeaderTimeout  = 5 * time.Second
	requestTimeout     = 30 * time.Second
	idleTimeout        = 2 * time.Minute
	healthcheckTimeout = 3 * time.Second
	maxHeaderBytes     = 16 << 10
)

var errUnhealthy = errors.New("the API did not answer with 200")

// CLI runs the program's commands.
type CLI struct {
	out     io.Writer
	environ []string
}

// NewCLI returns the program. It logs to out and reads its settings from environ.
func NewCLI(out io.Writer, environ []string) *CLI {
	return &CLI{out: out, environ: environ}
}

// Run executes one command and returns the process's exit code.
func (c *CLI) Run(ctx context.Context, args []string) int {
	command := "serve"
	if len(args) > 0 {
		command = args[0]
	}

	config, err := loadConfig(c.environ)
	logger := logging.New(c.out, logging.Options{Service: "api", Release: config.Release, Level: config.LogLevel})

	if err != nil {
		logger.LogAttrs(ctx, slog.LevelError, "cannot start", slog.Any(logging.KeyError, err))

		return exitUsage
	}

	switch command {
	case "serve":
		err = serve(ctx, config, logger)
	case "migrate":
		err = migrate(ctx, config, logger)
	case "healthcheck":
		err = healthcheck(ctx, config)
	default:
		logger.LogAttrs(ctx, slog.LevelError, "unknown command", slog.String("allowed", "serve, migrate, healthcheck"))

		return exitUsage
	}

	if err != nil {
		logger.LogAttrs(ctx, slog.LevelError, "stopped", slog.Any(logging.KeyError, err))

		return exitFailed
	}

	return exitOK
}

func migrate(ctx context.Context, config *Config, logger *slog.Logger) error {
	database, err := openDatabase(ctx, config, logger)
	if err != nil {
		return err
	}
	defer database.Close()

	if err := postgres.NewMigrator(database, logger).Up(ctx); err != nil {
		return fmt.Errorf("migrate: %w", err)
	}

	return nil
}

func serve(ctx context.Context, config *Config, logger *slog.Logger) error {
	database, err := openDatabase(ctx, config, logger)
	if err != nil {
		return err
	}
	defer database.Close()

	if err = postgres.NewMigrator(database, logger).Up(ctx); err != nil {
		return fmt.Errorf("migrate: %w", err)
	}

	router, err := httpapi.NewRouter(httpapi.Dependencies{
		Logger:         logger,
		Now:            time.Now,
		Readiness:      health.NewCheckReadiness(logger, database),
		TrustedProxies: config.TrustedProxies,
		Release:        config.Release,
	})
	if err != nil {
		return fmt.Errorf("build router: %w", err)
	}

	return listen(ctx, config, router, logger)
}

func openDatabase(ctx context.Context, config *Config, logger *slog.Logger) (*postgres.Database, error) {
	limits := postgres.Limits{MaxConnections: config.DatabasePool}

	database, err := postgres.Open(ctx, config.DatabaseURL, limits, logger)
	if err != nil {
		return nil, fmt.Errorf("open database: %w", err)
	}

	return database, nil
}

// listen serves until ctx ends, then lets running requests finish.
func listen(ctx context.Context, config *Config, handler http.Handler, logger *slog.Logger) error {
	server := &http.Server{ //nolint:exhaustruct_v5 // The remaining defaults are right.
		Addr:              net.JoinHostPort("", strconv.Itoa(config.Port)),
		Handler:           handler,
		ReadHeaderTimeout: readHeaderTimeout,
		ReadTimeout:       requestTimeout,
		WriteTimeout:      requestTimeout,
		IdleTimeout:       idleTimeout,
		MaxHeaderBytes:    maxHeaderBytes,
		ErrorLog:          slog.NewLogLogger(logger.Handler(), slog.LevelWarn),
	}

	failed := make(chan error, 1)

	go func() {
		failed <- server.ListenAndServe()
	}()

	logger.LogAttrs(ctx, slog.LevelInfo, "listening", slog.Int("port", config.Port))

	select {
	case err := <-failed:
		return fmt.Errorf("listen: %w", err)
	case <-ctx.Done():
	}

	logger.LogAttrs(ctx, slog.LevelInfo, "shutting down")

	drain, cancel := context.WithTimeout(context.WithoutCancel(ctx), config.ShutdownTimeout)
	defer cancel()

	if err := server.Shutdown(drain); err != nil {
		return fmt.Errorf("shut down: %w", err)
	}

	return nil
}

// healthcheck asks the API in the same container whether it is up. The image has no shell or curl to do it with.
func healthcheck(ctx context.Context, config *Config) error {
	limited, cancel := context.WithTimeout(ctx, healthcheckTimeout)
	defer cancel()

	address := "http://" + net.JoinHostPort("127.0.0.1", strconv.Itoa(config.Port)) + "/healthz"

	request, err := http.NewRequestWithContext(limited, http.MethodGet, address, http.NoBody)
	if err != nil {
		return fmt.Errorf("build request: %w", err)
	}

	response, err := http.DefaultClient.Do(request)
	if err != nil {
		return fmt.Errorf("ask: %w", err)
	}
	defer response.Body.Close() //nolint:errcheck // Nothing was written, so closing cannot lose anything.

	if response.StatusCode != http.StatusOK {
		return errUnhealthy
	}

	return nil
}
