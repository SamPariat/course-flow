package passwords

import (
	"context"
	"sync"
	"testing"
	"testing/synctest"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// held is a hasher whose work goes on until the test lets it end.
type held struct {
	hasher  *Passwords
	release chan struct{}

	mu            sync.Mutex
	running, most int
	all           int
}

func newHeld() *held {
	settings := DefaultSettings()
	made := &held{hasher: New(settings), release: make(chan struct{})}
	made.hasher.derive = func(_, _ []byte, _ cost, length uint32) []byte {
		made.mu.Lock()
		made.running++
		made.all++
		made.most = max(made.most, made.running)
		made.mu.Unlock()

		<-made.release

		made.mu.Lock()
		made.running--
		made.mu.Unlock()

		return make([]byte, length)
	}

	return made
}

func (h *held) hash(ctx context.Context) <-chan error { return h.hashFor(ctx, "192.0.2.1") }

func (h *held) hashFor(ctx context.Context, caller string) <-chan error {
	done := make(chan error, 1)

	go func() {
		_, err := h.hasher.Hash(ctx, caller, identity.NewSecret("password"))
		done <- err
	}()

	return done
}

func (h *held) matches(ctx context.Context) <-chan error {
	done := make(chan error, 1)

	go func() {
		_, err := h.hasher.Matches(ctx, "192.0.2.2", identity.NewSecret("password"), identity.PasswordHash{})
		done <- err
	}()

	return done
}

// queued starts that many for one caller, one after another, so that they wait in the order they were made.
func (h *held) queued(ctx context.Context, caller string, many int) []<-chan error {
	done := make([]<-chan error, 0, many)
	for range many {
		done = append(done, h.hashFor(ctx, caller))

		synctest.Wait()
	}

	return done
}

// finish lets one piece of work end, and waits until whatever follows it has started.
func (h *held) finish() {
	h.release <- struct{}{}

	synctest.Wait()
}

func (h *held) started() int {
	h.mu.Lock()
	defer h.mu.Unlock()

	return h.all
}

// ended says whether the answer is there.
func ended(done <-chan error) bool { return len(done) == 1 }

func TestOnlyTwoAreWorkedOnAtOnce(t *testing.T) {
	t.Parallel()

	synctest.Test(t, func(t *testing.T) {
		work := newHeld()

		done := make([]<-chan error, 0, 10)
		for range 5 {
			done = append(done, work.hash(t.Context()), work.matches(t.Context()))
		}

		synctest.Wait()
		assert.Equal(t, 2, work.running)

		close(work.release)

		for _, one := range done {
			require.NoError(t, <-one)
		}

		assert.Equal(t, 2, work.most)
		assert.Equal(t, 10, work.all)
	})
}

func TestATurnThatDoesNotComeInTenSecondsIsBusy(t *testing.T) {
	t.Parallel()

	synctest.Test(t, func(t *testing.T) {
		work := newHeld()
		first, second := work.hash(t.Context()), work.hash(t.Context())

		synctest.Wait()

		start := time.Now()

		for _, late := range []<-chan error{work.hash(t.Context()), work.matches(t.Context())} {
			require.ErrorIs(t, <-late, ports.ErrBusy)
		}

		assert.Equal(t, 10*time.Second, time.Since(start))
		assert.Equal(t, 2, work.all, "nothing was done")

		close(work.release)
		require.NoError(t, <-first)
		require.NoError(t, <-second)
	})
}

func TestWaitingStopsWhenTheContextEnds(t *testing.T) {
	t.Parallel()

	synctest.Test(t, func(t *testing.T) {
		work := newHeld()
		first, second := work.hash(t.Context()), work.hash(t.Context())

		synctest.Wait()

		ctx, leave := context.WithCancel(t.Context())
		late := work.matches(ctx)

		synctest.Wait()
		leave()
		require.ErrorIs(t, <-late, context.Canceled)

		// Nor does one whose caller has left already start, though there is a turn.
		close(work.release)
		require.NoError(t, <-first)
		require.NoError(t, <-second)
		require.ErrorIs(t, <-work.hash(ctx), context.Canceled)
		assert.Equal(t, 2, work.all)
	})
}

// One caller who sends all they may does not stand in front of another: turns go round, one each.
func TestOneCallerWithManyWaitingHoldsAnotherUpForATurnOrTwo(t *testing.T) {
	t.Parallel()

	synctest.Test(t, func(t *testing.T) {
		work := newHeld()
		flood := work.queued(t.Context(), "198.51.100.1", 2+60)
		quiet := work.queued(t.Context(), "198.51.100.2", 1)[0]
		require.Equal(t, 2, work.started())

		// The flood has one turn that was before the other's, and then comes theirs.
		work.finish()
		work.finish()
		assert.Equal(t, 4, work.started())
		work.finish()
		work.finish()
		assert.True(t, ended(quiet), "served by the second turn, and done two later")

		close(work.release)

		for _, one := range flood {
			require.NoError(t, <-one)
		}

		require.NoError(t, <-quiet)
	})
}

func TestTurnsGoRoundTheCallersOneEach(t *testing.T) {
	t.Parallel()

	synctest.Test(t, func(t *testing.T) {
		work := newHeld()
		work.queued(t.Context(), "first two", 2)
		three := work.queued(t.Context(), "a", 3)
		two := work.queued(t.Context(), "b", 2)
		one := work.queued(t.Context(), "c", 1)

		// The two that were at work end first.
		work.finish()
		work.finish()

		order := []<-chan error{three[0], two[0], one[0], three[1], two[1], three[2]}
		for at, done := range order {
			work.finish()
			assert.True(t, ended(done), "the %d. to get a turn", at+1)

			for _, later := range order[at+1:] {
				assert.False(t, ended(later))
			}
		}

		for _, done := range order {
			require.NoError(t, <-done)
		}
	})
}

// A whole hall behind one network signs in at once. Nobody else is there, so all of them get through.
func TestThirtyBehindOneNetworkAllGetThrough(t *testing.T) {
	t.Parallel()

	synctest.Test(t, func(t *testing.T) {
		work := New(DefaultSettings())
		work.derive = func(_, _ []byte, _ cost, length uint32) []byte {
			time.Sleep(600 * time.Millisecond)

			return make([]byte, length)
		}

		var group sync.WaitGroup

		failed := make(chan error, 30)

		for range 30 {
			group.Go(func() {
				if _, err := work.Hash(t.Context(), "203.0.113.7", identity.NewSecret("password")); err != nil {
					failed <- err
				}
			})
		}

		group.Wait()
		assert.Empty(t, failed)
	})
}

func TestNoMoreWaitThanThereIsRoomFor(t *testing.T) {
	t.Parallel()

	synctest.Test(t, func(t *testing.T) {
		work := newHeld()

		ctx, leave := context.WithCancel(t.Context())
		defer leave()

		start := time.Now()
		all := work.queued(ctx, "one", 2+60)

		require.ErrorIs(t, <-work.hashFor(ctx, "one"), ports.ErrBusy, "the 61st of one caller")

		for _, caller := range []string{"two", "three"} {
			all = append(all, work.queued(ctx, caller, 60)...)
		}

		all = append(all, work.queued(ctx, "four", 20)...)
		require.ErrorIs(t, <-work.hashFor(ctx, "five"), ports.ErrBusy, "the 201st in all")
		assert.Zero(t, time.Since(start), "refused at once")

		leave()

		for _, one := range all[2:] {
			require.ErrorIs(t, <-one, context.Canceled)
		}

		// The room they had is free again.
		again := work.queued(t.Context(), "one", 60)

		close(work.release)

		for _, one := range append(again, all[:2]...) {
			require.NoError(t, <-one)
		}

		assert.Equal(t, 62, work.all)
	})
}

// bothTurnsAreFree starts two more, which have to be at work at the same time.
func (h *held) bothTurnsAreFree(t *testing.T) {
	t.Helper()

	h.release = make(chan struct{})
	two := h.queued(t.Context(), "afterwards", 2)
	assert.Equal(t, 2, h.running, "a turn was lost")
	close(h.release)

	for _, one := range two {
		require.NoError(t, <-one)
	}
}

// One leaves at the very moment their turn comes. Whichever happens first, the turn is not lost.
func TestATurnThatComesToSomebodyWhoIsLeavingIsNotLost(t *testing.T) {
	t.Parallel()

	for range 200 {
		synctest.Test(t, func(t *testing.T) {
			work := newHeld()
			first := work.queued(t.Context(), "a", 2)

			ctx, leave := context.WithCancel(t.Context())
			leaving := work.queued(ctx, "b", 1)[0]
			next := work.queued(t.Context(), "c", 1)[0]

			go leave()

			work.release <- struct{}{}

			synctest.Wait()
			assert.Equal(t, 2, work.running, "somebody has the turn that came free")
			close(work.release)

			if err := <-leaving; err != nil {
				require.ErrorIs(t, err, context.Canceled)
			}

			for _, one := range append(first, next) {
				require.NoError(t, <-one)
			}

			work.bothTurnsAreFree(t)
		})
	}
}

func TestATurnThatComesAsTheWaitRunsOutIsNotLost(t *testing.T) {
	t.Parallel()

	for range 100 {
		synctest.Test(t, func(t *testing.T) {
			work := newHeld()
			first := work.queued(t.Context(), "a", 2)
			late := work.queued(t.Context(), "b", 1)[0]

			time.Sleep(10 * time.Second)

			work.release <- struct{}{}

			synctest.Wait()
			close(work.release)

			if err := <-late; err != nil {
				require.ErrorIs(t, err, ports.ErrBusy)
			}

			for _, one := range first {
				require.NoError(t, <-one)
			}

			work.bothTurnsAreFree(t)
		})
	}
}
