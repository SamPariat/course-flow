//go:build integration

// cspell:words gochecknoglobals postgrestest rolname plpgsql

package postgres_test

import (
	"context"
	"net/url"
	"strings"
	"sync"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/adapters/outbound/postgres/postgrestest"
	"github.com/SamPariat/course-flow/apps/api/internal/platform/logging"
)

// hosted is a server where the tables are owned as at Supabase: by somebody who is not a superuser. A superuser passes
// all row level security, so only there does it show what the functions that see every course can see.
//
//nolint:gochecknoglobals // As shared.
var (
	hosted     = postgrestest.NewServer()
	hostedRole sync.Once
)

func hostedWorld(t *testing.T) *world {
	t.Helper()

	address := hosted.Empty(t)
	admin := direct(t, address)

	hostedRole.Do(func() {
		_, err := admin.Exec(context.Background(), `create role hosted login password 'local-only' nosuperuser;
			grant courseflow_app, courseflow_auth to hosted with admin option, inherit false, set true`)
		require.NoError(t, err)
	})

	parsed, err := url.Parse(address.Reveal())
	require.NoError(t, err)

	name := pgx.Identifier{strings.TrimPrefix(parsed.Path, "/")}.Sanitize()
	_, err = admin.Exec(t.Context(), "alter database "+name+" owner to hosted")
	require.NoError(t, err)

	parsed.User = url.UserPassword("hosted", "local-only")

	return openWorld(t, logging.NewSecret(parsed.String()), address)
}
