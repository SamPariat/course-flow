package postgres

import (
	"context"
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/adapters/outbound/postgres/queries"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// asked counts the statements sent to a database that has nobody in it, or somebody at every turn.
type asked struct {
	statements int
	somebody   bool
}

func (a *asked) Exec(context.Context, string, ...any) (pgconn.CommandTag, error) {
	a.statements++

	return pgconn.CommandTag{}, nil
}

func (a *asked) Query(context.Context, string, ...any) (pgx.Rows, error) {
	a.statements++

	return nil, pgx.ErrNoRows
}

func (a *asked) QueryRow(context.Context, string, ...any) pgx.Row {
	a.statements++

	return a
}

// Scan leaves what it is given as it was: only the number of statements is looked at.
func (a *asked) Scan(...any) error {
	if a.somebody {
		return nil
	}

	return pgx.ErrNoRows
}

// The time an answer takes must not say whether an address has an account.
func TestAnUnknownAddressCostsAsManyStatementsAsAKnownOne(t *testing.T) {
	t.Parallel()

	email, err := identity.ParseEmail("person@example.com")
	require.NoError(t, err)

	for name, find := range map[string]func(ctx context.Context, store *authStore) error{
		"by address": func(ctx context.Context, store *authStore) error {
			_, err := store.FindAccountByEmail(ctx, email)

			return err
		},
		"by id": func(ctx context.Context, store *authStore) error {
			_, err := store.FindAccount(ctx, uuid.New())

			return err
		},
		"the first owner": func(ctx context.Context, store *authStore) error {
			_, err := store.FindFirstOwner(ctx)

			return err
		},
	} {
		nobody, somebody := &asked{}, &asked{somebody: true}

		require.ErrorIs(t, find(t.Context(), &authStore{q: queries.New(nobody)}), ports.ErrNotFound, name)
		_ = find(t.Context(), &authStore{q: queries.New(somebody)})

		assert.Equal(t, somebody.statements, nobody.statements, name)
	}
}
