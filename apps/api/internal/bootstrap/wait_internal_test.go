package bootstrap

import (
	"context"
	"errors"
	"log/slog"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

var errNotThere = errors.New("not there")

func short() patience {
	return patience{
		within: 100 * time.Millisecond, perTry: 20 * time.Millisecond,
		first: time.Millisecond, longest: 4 * time.Millisecond,
	}
}

func TestWaitingForTheDatabase(t *testing.T) {
	t.Parallel()

	t.Run("goes on when it answers", func(t *testing.T) {
		t.Parallel()

		var log strings.Builder

		tries := 0
		err := waitFor(t.Context(), slog.New(slog.NewTextHandler(&log, nil)), short(),
			func(context.Context) (bool, error) {
				tries++
				if tries < 3 {
					return true, errNotThere
				}

				return false, nil
			})

		require.NoError(t, err)
		assert.Equal(t, 2, strings.Count(log.String(), "level=WARN"), "one for each try that failed")
	})

	t.Run("ends at once when trying again cannot help", func(t *testing.T) {
		t.Parallel()

		tries := 0
		err := waitFor(t.Context(), slog.New(slog.DiscardHandler), short(), func(context.Context) (bool, error) {
			tries++

			return false, errNotThere
		})

		require.ErrorIs(t, err, errNotThere)
		assert.Equal(t, 1, tries)
	})

	t.Run("gives up after its time", func(t *testing.T) {
		t.Parallel()

		started := time.Now()
		err := waitFor(t.Context(), slog.New(slog.DiscardHandler), short(), func(context.Context) (bool, error) {
			return true, errNotThere
		})

		require.ErrorIs(t, err, errNotThere)
		assert.GreaterOrEqual(t, time.Since(started), short().within)
		assert.Less(t, time.Since(started), 5*time.Second)
	})

	t.Run("ends when the program is stopped", func(t *testing.T) {
		t.Parallel()

		ctx, stop := context.WithCancel(t.Context())
		long := patience{within: time.Hour, perTry: time.Hour, first: time.Hour, longest: time.Hour}

		err := waitFor(ctx, slog.New(slog.DiscardHandler), long, func(context.Context) (bool, error) {
			stop()

			return true, errNotThere
		})

		require.ErrorIs(t, err, context.Canceled)
	})
}
