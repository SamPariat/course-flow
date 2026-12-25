package passwords

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"sync"
	"time"

	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// How many may wait for a turn, in all and for one caller. The first bounds what waiting requests can use. The second
// is twice a class behind one network. A few networks can still reach the first between them, so when every place is
// taken, somebody who has none takes the newest one of whoever has most.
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

// waiter is one who waits. settled is closed when the turn is theirs, or when their place went to somebody else, which
// refused says. refused is written before that and under the lock.
type waiter struct {
	settled chan struct{}
	refused bool
}

func newTurns(atOnce int) *turns {
	return &turns{mu: sync.Mutex{}, free: atOnce, waiting: map[string][]*waiter{}, round: nil, total: 0}
}

// take waits for a turn, which release gives back. It takes none when it answers an error: ports.ErrBusy when there is
// no room to wait, the turn does not come in time or the request's time is up, and context.Canceled when the caller has
// left. It waits no longer than wait, and not into the last reserve before the context's deadline. A free turn is taken
// however late it is.
func (t *turns) take(ctx context.Context, caller string, wait, reserve time.Duration) error {
	// Somebody who has left already does not start, though there is a turn.
	if err := ctx.Err(); err != nil {
		return fmt.Errorf("wait for a turn: %w", asBusy(err))
	}

	if deadline, ok := ctx.Deadline(); ok {
		wait = min(wait, time.Until(deadline)-reserve)
	}

	own, err := t.join(caller, wait)
	if err != nil {
		return err
	}

	// Without time to wait there is no timer: join gave a free turn, and it is settled already.
	var late <-chan time.Time

	if wait > 0 {
		timer := time.NewTimer(wait)
		defer timer.Stop()

		late = timer.C
	}

	select {
	case <-own.settled:
		// Both may have happened, and select picks either.
		switch {
		case own.refused:
			err = ports.ErrBusy
		case ctx.Err() != nil:
			err = asBusy(ctx.Err())

			t.release()
		default:
		}
	case <-ctx.Done():
		err = asBusy(ctx.Err())

		t.leave(caller, own)
	case <-late:
		err = ports.ErrBusy

		t.leave(caller, own)
	}

	if err != nil {
		return fmt.Errorf("wait for a turn: %w", err)
	}

	return nil
}

// asBusy says what the end of a request's context means here. One whose time is up was not served, because others were
// in front of it. One who left is not told anything.
func asBusy(err error) error {
	if errors.Is(err, context.DeadlineExceeded) {
		return ports.ErrBusy
	}

	return err
}

// join gives a free turn at once, or puts somebody who has time to wait at the end of the caller's queue.
func (t *turns) join(caller string, wait time.Duration) (*waiter, error) {
	t.mu.Lock()
	defer t.mu.Unlock()

	own := &waiter{settled: make(chan struct{}), refused: false}

	// A turn is free only while nobody waits.
	if t.free > 0 {
		t.free--

		close(own.settled)

		return own, nil
	}

	// Before anybody makes room for them.
	if wait <= 0 {
		return nil, fmt.Errorf("wait for a turn: %w", ports.ErrBusy)
	}

	queue := t.waiting[caller]
	// Whoever waits already gets no more out of somebody else.
	if len(queue) >= mostWaitingForCaller || (t.total >= mostWaiting && len(queue) > 0) {
		return nil, fmt.Errorf("wait for a turn: %w", ports.ErrBusy)
	}

	if t.total >= mostWaiting {
		t.makeRoom()
	}

	if len(queue) == 0 {
		t.round = append(t.round, caller)
	}

	t.waiting[caller] = append(queue, own)
	t.total++

	return own, nil
}

// makeRoom refuses the newest of the longest queue. Of several as long, the one whose turn is furthest off. The lock
// has to be held.
func (t *turns) makeRoom() {
	var longest string

	for _, caller := range t.round {
		if len(t.waiting[caller]) >= len(t.waiting[longest]) {
			longest = caller
		}
	}

	queue := t.waiting[longest]
	// Never so: there is somebody waiting when every place is taken.
	if len(queue) == 0 {
		return
	}

	newest := queue[len(queue)-1]
	t.remove(longest, len(queue)-1)

	newest.refused = true

	close(newest.settled)
}

// remove takes one out of their caller's queue. The lock has to be held.
func (t *turns) remove(caller string, at int) {
	t.waiting[caller] = slices.Delete(t.waiting[caller], at, at+1)
	t.total--

	if len(t.waiting[caller]) == 0 {
		delete(t.waiting, caller)
		t.round = slices.DeleteFunc(t.round, func(other string) bool { return other == caller })
	}
}

// leave takes out somebody who will not work. When the turn has come to them meanwhile, it goes to the next.
func (t *turns) leave(caller string, own *waiter) {
	t.mu.Lock()
	defer t.mu.Unlock()

	// Their place has gone already, and they never had a turn.
	if own.refused {
		return
	}

	at := slices.Index(t.waiting[caller], own)
	if at < 0 {
		t.passOn()

		return
	}

	t.remove(caller, at)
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

		close(queue[0].settled)

		return
	}

	t.free++
}
