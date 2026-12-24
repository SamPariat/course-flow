package postgres

import (
	"errors"

	"github.com/jackc/pgx/v5/pgconn"
)

// stateOf returns PostgreSQL's five-character error code. The message is left out, because it can quote a row's values.
func stateOf(err error) string {
	if failure, ok := errors.AsType[*pgconn.PgError](err); ok {
		return failure.Code
	}

	return "connection"
}

var (
	errBadURL   = errors.New("DATABASE_URL is not a valid PostgreSQL address")
	errDatabase = errors.New("the database refused with code")
)
