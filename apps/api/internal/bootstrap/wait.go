package bootstrap

import (
	"context"
	"fmt"
	"log/slog"
	"time"
)

// patience is how long the start waits for a database that cannot be reached.
type patience struct {
	// within is all the time there is, and perTry what one try may take of it.
	within, perTry time.Duration
	// first is the pause after the first try. Each pause is twice the one before, up to longest.
	first, longest time.Duration
}

// How long the start waits in all, what one try may take of it, and the first and longest pause between two tries.
const (
	startWithin  = 2 * time.Minute
	tryWithin    = 10 * time.Second
	firstPause   = 500 * time.Millisecond
	longestPause = 10 * time.Second
)

// growth is how much longer each pause is than the one before.
const growth = 2

func startPatience() patience {
	return patience{
		within: startWithin, perTry: tryWithin, first: firstPause, longest: longestPause,
	}
}

// waitFor tries to reach the database until it answers, trying again cannot help, the time is up or ctx ends.
func waitFor(
	ctx context.Context, logger *slog.Logger, limits patience,
	reach func(context.Context) (bool, error),
) error {
	limited, cancel := context.WithTimeout(ctx, limits.within)
	defer cancel()

	pause := limits.first

	for try := 1; ; try++ {
		attempt, done := context.WithTimeout(limited, limits.perTry)
		again, err := reach(attempt)

		done()

		if err == nil {
			return nil
		}

		if ctx.Err() != nil {
			return fmt.Errorf("stopped while waiting for the database: %w", ctx.Err())
		}

		if !again {
			return err
		}

		logger.LogAttrs(ctx, slog.LevelWarn, "database cannot be reached", slog.Int("try", try))

		select {
		case <-limited.Done():
			if ctx.Err() != nil {
				return fmt.Errorf("stopped while waiting for the database: %w", ctx.Err())
			}

			return fmt.Errorf("gave up after %s: %w", limits.within, err)
		case <-time.After(pause):
		}

		pause = min(growth*pause, limits.longest)
	}
}
