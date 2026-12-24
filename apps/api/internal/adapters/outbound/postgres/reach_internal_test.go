package postgres

import (
	"context"
	"fmt"
	"io"
	"net"
	"testing"

	"github.com/jackc/pgx/v5/pgconn"
	"github.com/stretchr/testify/assert"
)

// Only what may pass by itself is worth another try, and no error says where the database is.
func TestWhichFailuresToConnectAreWorthAnotherTry(t *testing.T) {
	t.Parallel()

	const address = "canary-host.internal"

	for name, test := range map[string]struct {
		failure error
		again   bool
	}{
		"refused":          {&net.OpError{Op: "dial", Net: "tcp", Err: io.ErrClosedPipe}, true},
		"host not found":   {&net.DNSError{Err: "no such host", Name: address}, true},
		"timed out":        {context.DeadlineExceeded, true},
		"hung up":          {io.ErrUnexpectedEOF, true},
		"starting up":      {&pgconn.PgError{Code: "57P03"}, true},
		"shutting down":    {&pgconn.PgError{Code: "57P01"}, true},
		"too many at once": {&pgconn.PgError{Code: "53300"}, true},
		"wrong password":   {&pgconn.PgError{Code: "28P01", Message: address}, false},
		"missing database": {&pgconn.PgError{Code: "3D000"}, false},
		"anything else":    {io.ErrShortWrite, false},
	} {
		again, shown := whyUnreached(fmt.Errorf("connect to %s: %w", address, test.failure))

		assert.Equal(t, test.again, again, name)
		assert.NotContains(t, shown.Error(), "canary", name)
	}
}
