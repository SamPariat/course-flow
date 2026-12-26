package bootstrap

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"math"
	"net"
	"net/http"
	"runtime/debug"
	"strconv"
	"time"

	"github.com/SamPariat/course-flow/apps/api/internal/adapters/outbound/passwords"
	"github.com/SamPariat/course-flow/apps/api/internal/adapters/outbound/postgres"
	"github.com/SamPariat/course-flow/apps/api/internal/adapters/outbound/received"
	"github.com/SamPariat/course-flow/apps/api/internal/platform/logging"
)

const (
	exitOK     = 0
	exitFailed = 1
	exitUsage  = 2

	readHeaderTimeout = 5 * time.Second
	requestTimeout    = 30 * time.Second
	// How long requests that were cancelled at a stop get to tidy up, which is to give back the tries they counted.
	// With SHUTDOWN_TIMEOUT's default it stays under the 30 seconds after which Render kills.
	tidyWithin         = 5 * time.Second
	idleTimeout        = 2 * time.Minute
	healthcheckTimeout = 3 * time.Second
	maxHeaderBytes     = 16 << 10

	// The server has 512 MB. Go may otherwise let garbage grow to as much as what is in use, and a class that opens a
	// very long syllabus goes over it. Near this it clears away more often instead.
	softMemoryLimit = 384 << 20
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

		// "settings" answers yes or no, and this is a no.
		if command == "settings" {
			return exitFailed
		}

		return exitUsage
	}

	switch command {
	case "serve":
		err = serve(ctx, config, logger)
	case "migrate":
		err = migrate(ctx, config, logger)
	case "healthcheck":
		err = healthcheck(ctx, config)
	case "settings":
		err = checkSettings(ctx, config, logger)
	default:
		logger.LogAttrs(ctx, slog.LevelError, "unknown command",
			slog.String("allowed", "serve, migrate, healthcheck, settings"))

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

	if err := waitFor(ctx, logger, startPatience(), database.Reach); err != nil {
		return err
	}

	return bringUpToDate(ctx, database, logger)
}

// checkSettings says whether the program could start with these settings. It connects to the database once, without the
// start's patience, and changes nothing there.
func checkSettings(ctx context.Context, config *Config, logger *slog.Logger) error {
	database, err := openDatabase(ctx, config, logger)
	if err != nil {
		return err
	}
	defer database.Close()

	limited, cancel := context.WithTimeout(ctx, tryWithin)
	defer cancel()

	if _, err := database.Reach(limited); err != nil {
		return fmt.Errorf("DATABASE_URL: %w", err)
	}

	logger.LogAttrs(ctx, slog.LevelInfo, "settings are right, and the database answers")

	return nil
}

func serve(ctx context.Context, config *Config, logger *slog.Logger) error {
	database, err := openDatabase(ctx, config, logger)
	if err != nil {
		return err
	}
	defer database.Close()

	if err = waitFor(ctx, logger, startPatience(), database.Reach); err != nil {
		// Told to stop before there was anything to serve.
		if ctx.Err() != nil {
			return nil
		}

		return err
	}

	if failed := bringUpToDate(ctx, database, logger); failed != nil {
		return failed
	}

	handler, err := newHandler(config, database, logger, passwords.DefaultSettings())
	if err != nil {
		return err
	}

	return listen(ctx, config, handler, logger)
}

// bringUpToDate brings the database up to date, with the syllabi that came with CourseFlow.
func bringUpToDate(ctx context.Context, database *postgres.Database, logger *slog.Logger) error {
	documents, err := received.New()
	if err != nil {
		return fmt.Errorf("migrate: %w", err)
	}

	if err := postgres.NewMigrator(database, documents, logger).Up(ctx); err != nil {
		return fmt.Errorf("migrate: %w", err)
	}

	return nil
}

func openDatabase(ctx context.Context, config *Config, logger *slog.Logger) (*postgres.Database, error) {
	limits := postgres.Limits{MaxConnections: config.DatabasePool}

	database, err := postgres.Open(ctx, config.DatabaseURL, limits, logger)
	if err != nil {
		return nil, fmt.Errorf("open database: %w", err)
	}

	return database, nil
}

// limitMemory leaves a limit that was set with GOMEMLIMIT as it is.
func limitMemory() {
	if debug.SetMemoryLimit(-1) == math.MaxInt64 {
		debug.SetMemoryLimit(softMemoryLimit)
	}
}

// listen serves until ctx ends, then lets running requests finish.
func listen(ctx context.Context, config *Config, handler http.Handler, logger *slog.Logger) error {
	limitMemory()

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

	// Requests are not cancelled by the signal to stop, only when the time to finish them is up.
	requests, cancelRequests := context.WithCancel(context.WithoutCancel(ctx))
	defer cancelRequests()

	server.BaseContext = func(net.Listener) context.Context { return requests }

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

	err := server.Shutdown(drain)
	if err == nil {
		return nil
	}

	cancelRequests()

	// Shutdown again only waits: the listener is shut already. It returns when the handlers have.
	tidy, cancelTidy := context.WithTimeout(context.WithoutCancel(ctx), tidyWithin)
	defer cancelTidy()

	return errors.Join(fmt.Errorf("shut down: %w", err), server.Shutdown(tidy), server.Close())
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
