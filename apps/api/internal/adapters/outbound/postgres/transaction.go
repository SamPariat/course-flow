package postgres

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/SamPariat/course-flow/apps/api/internal/adapters/outbound/postgres/queries"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// The roles of the migrations. "Local" means the role ends with the transaction, so the next one to get this
// connection, here or behind a pooler, starts as nobody in particular.
const (
	asApp  = "set local role courseflow_app"
	asAuth = "set local role courseflow_auth"
)

// PostgreSQL's codes for what a use case can act on.
const (
	stateUniqueViolation     = "23505"
	stateForeignKeyViolation = "23503"
	stateRestrictViolation   = "23001"
	stateRefused             = "42501"
)

// inTransaction runs work in one transaction, which is kept only when work succeeds. prepare says who is asking.
func (d *Database) inTransaction(
	ctx context.Context,
	prepare func(ctx context.Context, tx pgx.Tx) error,
	work func(q *queries.Queries) error,
) error {
	// Read committed is named because the rules for the last owner and the last use of an invite count on it.
	options := pgx.TxOptions{IsoLevel: pgx.ReadCommitted} //nolint:exhaustruct_v5 // The other defaults are right.

	err := pgx.BeginTxFunc(ctx, d.pool, options, func(tx pgx.Tx) error {
		if err := prepare(ctx, tx); err != nil {
			return storeError("take a role", err)
		}

		return work(queries.New(tx))
	})
	if err != nil {
		return fmt.Errorf("transaction: %w", err)
	}

	return nil
}

// storeError turns what PostgreSQL answered into what a use case looks for. PostgreSQL's own words are dropped, because
// they can quote a row's values.
func storeError(doing string, err error) error {
	if errors.Is(err, pgx.ErrNoRows) {
		return fmt.Errorf("%s: %w", doing, ports.ErrNotFound)
	}

	failure, ok := errors.AsType[*pgconn.PgError](err)
	if !ok {
		return fmt.Errorf("%s: %w", doing, err)
	}

	switch failure.Code {
	case stateUniqueViolation, stateRestrictViolation:
		return fmt.Errorf("%s: %w", doing, ports.ErrConflict)
	case stateForeignKeyViolation:
		return fmt.Errorf("%s: %w", doing, ports.ErrNotFound)
	default:
		return fmt.Errorf("%s: %w %s", doing, errDatabase, failure.Code)
	}
}

// changedOne answers for a statement that should have changed a row.
func changedOne(doing string, rows int64, err error) error {
	if err != nil {
		return storeError(doing, err)
	}

	if rows == 0 {
		return fmt.Errorf("%s: %w", doing, ports.ErrNotFound)
	}

	return nil
}

// written is done for a change that row level security may refuse, as when a switch was taken away a moment ago.
// Something the person may not reach is "not found".
func written(doing string, err error) error {
	if failure, ok := errors.AsType[*pgconn.PgError](err); ok && failure.Code == stateRefused {
		return fmt.Errorf("%s: %w", doing, ports.ErrNotFound)
	}

	return done(doing, err)
}

// done is storeError for a statement that answers with nothing else.
func done(doing string, err error) error {
	if err != nil {
		return storeError(doing, err)
	}

	return nil
}
