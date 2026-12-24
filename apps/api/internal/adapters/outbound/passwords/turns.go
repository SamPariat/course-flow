package passwords

import (
	"context"
	"fmt"
	"slices"
	"sync"
	"time"

	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// How many may wait for a turn, in all and for one caller. The first bounds what waiting requests can use. The second
// leaves room for others while one network floods, and is twice a class behind one network.
const (
	mostWaiting          = 200
	mostWaitingForCaller = 60
)

// turns says who may work. They go round the callers that have somebody waiting, one each, so that whoever sends many
// waits for their own and not everybody else for them.
type turns struct {
	mu   sync.Mutex
	free int
	// waiting holds each caller's own queue, the longest waiting first. A caller with nobody waiting is not in it.
	waiting map[string][]*waiter
	// round is the callers in waiting, the one whose turn is next first.
	round []string
	total int
}

// waiter is one who waits. granted is closed when the turn is theirs.
type waiter struct{ granted chan struct{} }

func newTurns(atOnce int) *turns {
	return &turns{mu: sync.Mutex{}, free: atOnce, waiting: map[string][]*waiter{}, round: nil, total: 0}
}

// take waits for a turn, which release gives back. It takes none when it answers an error: ports.ErrBusy when there is
// no room to wait or the turn does not come in time, and the context's own when that ends.
func (t *turns) take(ctx context.Context, caller string, wait time.Duration) error {
	// Somebody who has left already does not start, though there is a turn.
	if err := ctx.Err(); err != nil {
		return fmt.Errorf("wait for a turn: %w", err)
	}

	own, err := t.join(caller)
	if err != nil {
		return err
	}

	late := time.NewTimer(wait)
	defer late.Stop()

	select {
	case <-own.granted:
		// Both may have happened, and select picks either.
		if err = ctx.Err(); err != nil {
			t.release()
		}
	case <-ctx.Done():
		err = ctx.Err()

		t.leave(caller, own)
	case <-late.C:
		err = ports.ErrBusy

		t.leave(caller, own)
	}

	if err != nil {
		return fmt.Errorf("wait for a turn: %w", err)
	}

	return nil
}

// join gives a free turn at once, or puts somebody at the end of the caller's queue.
func (t *turns) join(caller string) (*waiter, error) {
	t.mu.Lock()
	defer t.mu.Unlock()

	own := &waiter{granted: make(chan struct{})}

	// A turn is free only while nobody waits.
	if t.free > 0 {
		t.free--

		close(own.granted)

		return own, nil
	}

	queue := t.waiting[caller]
	if t.total >= mostWaiting || len(queue) >= mostWaitingForCaller {
		return nil, fmt.Errorf("wait for a turn: %w", ports.ErrBusy)
	}

	if len(queue) == 0 {
		t.round = append(t.round, caller)
	}

	t.waiting[caller] = append(queue, own)
	t.total++

	return own, nil
}

// leave takes out somebody who will not work. When the turn has come to them meanwhile, it goes to the next.
func (t *turns) leave(caller string, own *waiter) {
	t.mu.Lock()
	defer t.mu.Unlock()

	at := slices.Index(t.waiting[caller], own)
	if at < 0 {
		t.passOn()

		return
	}

	t.waiting[caller] = slices.Delete(t.waiting[caller], at, at+1)
	t.total--

	if len(t.waiting[caller]) == 0 {
		delete(t.waiting, caller)
		t.round = slices.DeleteFunc(t.round, func(other string) bool { return other == caller })
	}
}

func (t *turns) release() {
	t.mu.Lock()
	defer t.mu.Unlock()

	t.passOn()
}

// passOn gives a turn that has come free to the next caller, who then goes to the back. The lock has to be held.
func (t *turns) passOn() {
	for len(t.round) > 0 {
		caller := t.round[0]
		t.round = slices.Delete(t.round, 0, 1)

		queue := t.waiting[caller]
		// Never so: a caller with nobody waiting is in neither.
		if len(queue) == 0 {
			continue
		}

		if len(queue) == 1 {
			delete(t.waiting, caller)
		} else {
			t.waiting[caller] = slices.Clone(queue[1:])
			t.round = append(t.round, caller)
		}

		t.total--

		close(queue[0].granted)

		return
	}

	t.free++
}
