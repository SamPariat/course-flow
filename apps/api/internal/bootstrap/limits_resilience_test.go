//go:build integration

// cspell:words testpackage

package bootstrap //nolint:testpackage // It uses the harness, which is inside the package.

import (
	"log/slog"
	"net/http"
	"strconv"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/platform/logging"
)

func TestWrongCodesAreStillCountedAfterARestart(t *testing.T) {
	t.Parallel()

	system := newSystem(t)
	who := system.fresh()
	deviceGuess().all(t, who)
	ownerGuess().all(t, who)

	// A second API on the same database, as after a restart.
	config, err := loadConfig(environment(system.database, "OWNER_SETUP_CODE="))
	require.NoError(t, err)

	logger := logging.New(system.log, logging.Options{Service: "api", Release: "test", Level: slog.LevelInfo})
	database, err := openDatabase(t.Context(), config, logger)
	require.NoError(t, err)
	t.Cleanup(database.Close)

	system.handler, err = newHandler(config, database, logger, cheap())
	require.NoError(t, err)

	got := who.post(t, "/device-links/redeem", map[string]any{"code": "ZZZZ-ZZZZ"})
	assert.Equal(t, http.StatusTooManyRequests, got.status, got.body)
	assert.Equal(t, "429 TOO_MANY_REQUESTS", ownerGuess().send(t, who))
}

// The oldest of them runs out ten seconds from now, and that is when the next try is taken.
func TestTheWaitAfterWrongCodesIsTheWaitThereIs(t *testing.T) {
	t.Parallel()

	system := newSystem(t)
	who := system.fresh()
	deviceGuess().all(t, who)

	_, err := system.admin.Exec(t.Context(),
		"update courseflow.wrong_codes set at = at - interval '14 minutes 50 seconds'")
	require.NoError(t, err)

	got := who.post(t, "/device-links/redeem", map[string]any{"code": "ZZZZ-ZZZZ"})
	require.Equal(t, http.StatusTooManyRequests, got.status, got.body)

	wait, err := strconv.Atoi(got.header.Get("Retry-After"))
	require.NoError(t, err)
	assert.LessOrEqual(t, wait, 10)
}
