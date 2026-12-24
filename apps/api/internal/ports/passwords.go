package ports

import (
	"context"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
)

// Passwords hashes and compares passwords. Both are slow on purpose and use much memory, so only a few run at once and
// the others wait. Turns go round the callers, one each: caller is the network that the request came from, as the
// limits name it. Never call them inside a transaction. Both answer ErrBusy when their turn does not come in time.
type Passwords interface {
	Hash(ctx context.Context, caller string, password identity.Secret) (identity.PasswordHash, error)
	// Matches takes as long, and answers false, for an empty hash: nobody can tell from the time whether an address
	// has an account.
	Matches(
		ctx context.Context, caller string, password identity.Secret, hash identity.PasswordHash,
	) (bool, error)
}
