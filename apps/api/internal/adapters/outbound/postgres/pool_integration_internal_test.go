//go:build integration

package postgres

import (
	"context"
	"errors"
	"log/slog"
	"testing"
	"time"
	"uuid"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"github.com/testcontainers/testcontainers-go"
	container "github.com/testcontainers/testcontainers-go/modules/postgres"

	"github.com/SamPariat/course-flow/apps/api/internal/adapters/outbound/received"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/platform/logging"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

var errStop = errors.New("stop")

// With one connection, whatever a transaction left behind is what the next one finds.
func TestNothingIsLeftOnAConnectionAfterATransaction(t *testing.T) {
	t.Parallel()

	server, err := container.Run(t.Context(), "postgres:17.12-alpine3.24", container.BasicWaitStrategies())
	testcontainers.CleanupContainer(t, server)
	require.NoError(t, err)

	logger := slog.New(slog.DiscardHandler)
	url := logging.NewSecret(server.MustConnectionString(t.Context(), "sslmode=disable"))
	database, err := Open(t.Context(), url, Limits{MaxConnections: 1}, logger)
	require.NoError(t, err)
	t.Cleanup(database.Close)

	documents, err := received.New()
	require.NoError(t, err)
	require.NoError(t, NewMigrator(database, documents, logger).Up(t.Context()))

	viewer := access.Viewer{ID: uuid.New()}

	for _, result := range []error{nil, errStop} {
		err := NewAppDatabase(database, time.Now).As(t.Context(), viewer, func(context.Context, ports.AppStore) error {
			return result
		})
		require.ErrorIs(t, err, result)

		var isSelf, isNobody bool

		require.NoError(t, database.pool.QueryRow(t.Context(),
			"select current_user = session_user, coalesce(current_setting('app.user_id', true), '') = ''",
		).Scan(&isSelf, &isNobody))
		assert.True(t, isSelf, "the role ends with the transaction")
		assert.True(t, isNobody, "so does who was asking")

		var prepared int

		require.NoError(t, database.pool.QueryRow(t.Context(),
			"select count(*) from pg_prepared_statements").Scan(&prepared))
		assert.Zero(t, prepared, "a transaction pooler would lose them")
	}
}
