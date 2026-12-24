package postgres

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net"
	"slices"

	"github.com/jackc/pgx/v5/pgconn"
)

// The answers of a server that is there and takes no connection just now.
const (
	stateStartingUp   = "57P03"
	stateShuttingDown = "57P01"
	stateTooMany      = "53300"
)

var (
	errUnreachable = errors.New("the database cannot be reached")
	errNoConnect   = errors.New("connecting to the database failed")
)

// Reach connects once. When it fails, the answer says whether trying later may work: the database was refused, took too
// long, was not found, is starting up or shutting down, or has no connection left. The error never holds the address or
// the password, which the driver's does.
func (d *Database) Reach(ctx context.Context) (bool, error) {
	if err := d.pool.Ping(ctx); err != nil {
		return whyUnreached(err)
	}

	return false, nil
}

func whyUnreached(err error) (bool, error) {
	if refused, ok := errors.AsType[*pgconn.PgError](err); ok {
		passes := slices.Contains([]string{stateStartingUp, stateShuttingDown, stateTooMany}, refused.Code)

		return passes, fmt.Errorf("%w %s", errDatabase, refused.Code)
	}

	_, network := errors.AsType[*net.OpError](err)
	_, lookup := errors.AsType[*net.DNSError](err)

	if network || lookup || errors.Is(err, context.DeadlineExceeded) || errors.Is(err, io.EOF) ||
		errors.Is(err, io.ErrUnexpectedEOF) {
		return true, errUnreachable
	}

	return false, errNoConnect
}
