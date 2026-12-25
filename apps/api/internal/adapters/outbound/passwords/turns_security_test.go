// cspell:words testpackage

package passwords //nolint:testpackage // It needs the held hasher, which is in this package.

import (
	"context"
	"strconv"
	"testing"
	"testing/synctest"

	"github.com/stretchr/testify/assert"
)

// Turns go round so that whoever sends many waits for their own. A handful of networks, which one IPv6 /48 has 65,536
// of, must not take every place in the queue: the next person would be refused at once, without waiting for a turn.
func TestAFewCallersCannotTakeEveryPlaceInTheQueue(t *testing.T) {
	t.Parallel()

	synctest.Test(t, func(t *testing.T) {
		work := newHeld()
		ctx, cancel := context.WithCancel(t.Context())

		// Also when the assertion fails, everybody who waits is let go.
		defer func() {
			cancel()
			close(work.release)
			synctest.Wait()
		}()

		for caller := range 4 {
			work.queued(ctx, "attacker "+strconv.Itoa(caller), mostWaitingForCaller)
		}

		somebody := work.hashFor(ctx, "somebody else")

		synctest.Wait()
		assert.False(t, ended(somebody), "refused at once")
	})
}
