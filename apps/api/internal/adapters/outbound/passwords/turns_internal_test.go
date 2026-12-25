package passwords

import (
	"context"
	"errors"
	"slices"
	"strconv"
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
		require.ErrorIs(t, <-work.hashFor(ctx, "four"), ports.ErrBusy, "the 201st in all, of one who waits already")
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

// full takes both turns and every place: 60 wait of one caller, which makes theirs the longest queue, and 35 of each
// of four others. The newest of the longest, which makes room, is waiting in its own context.
type full struct {
	work           *held
	atWork, others []<-chan error
	newest         <-chan error
	leave          context.CancelFunc
}

func fill(t *testing.T, work *held) full {
	t.Helper()

	places := full{work: work, atWork: work.queued(t.Context(), "at work", 2)}
	places.others = work.queued(t.Context(), "one", 59)

	ctx, leave := context.WithCancel(t.Context())
	places.leave = leave
	places.newest = work.queued(ctx, "one", 1)[0]

	for _, caller := range []string{"two", "three", "four", "five"} {
		places.others = append(places.others, work.queued(t.Context(), caller, 35)...)
	}

	return places
}

func (f full) stillWaiting(t *testing.T) {
	t.Helper()

	for _, done := range f.others {
		assert.False(t, ended(done))
	}
}

// drain lets everybody work, and counts who was refused. Nobody is left waiting, never more than two were at work, and
// both turns are there afterwards.
func (f full) drain(t *testing.T, more ...<-chan error) int {
	t.Helper()

	close(f.work.release)

	refused := 0

	for _, done := range slices.Concat(f.atWork, f.others, more) {
		if err := <-done; errors.Is(err, ports.ErrBusy) {
			refused++
		} else {
			require.NoError(t, err)
		}
	}

	f.leave()
	assert.Equal(t, 2, f.work.most)
	f.work.bothTurnsAreFree(t)

	return refused
}

func TestSomebodyNewTakesTheNewestPlaceOfTheLongestQueue(t *testing.T) {
	t.Parallel()

	synctest.Test(t, func(t *testing.T) {
		places := fill(t, newHeld())
		start := time.Now()

		newcomer := places.work.queued(t.Context(), "somebody else", 1)[0]
		assert.False(t, ended(newcomer), "they wait")
		require.True(t, ended(places.newest), "the newest of the longest queue makes room")
		require.ErrorIs(t, <-places.newest, ports.ErrBusy)
		assert.Zero(t, time.Since(start))
		places.stillWaiting(t)

		assert.Zero(t, places.drain(t, newcomer))
	})
}

// Whoever has somebody waiting already gets no more room by evicting, and is refused themselves.
func TestACallerWhoWaitsAlreadyEvictsNobody(t *testing.T) {
	t.Parallel()

	synctest.Test(t, func(t *testing.T) {
		places := fill(t, newHeld())

		require.ErrorIs(t, <-places.work.hashFor(t.Context(), "two"), ports.ErrBusy)
		synctest.Wait()
		assert.False(t, ended(places.newest))
		places.stillWaiting(t)

		assert.Zero(t, places.drain(t, places.newest))
	})
}

// The places stay counted: however many newcomers there are, 200 wait.
func TestEvictingDoesNotMakeMorePlaces(t *testing.T) {
	t.Parallel()

	synctest.Test(t, func(t *testing.T) {
		places := fill(t, newHeld())

		newcomers := make([]<-chan error, 0, 31)
		newcomers = append(newcomers, places.newest)

		for at := range 30 {
			newcomers = append(newcomers, places.work.queued(t.Context(), "new "+strconv.Itoa(at), 1)...)
		}

		assert.Equal(t, 30, places.drain(t, newcomers...))
	})
}

// The one who is to make room leaves at that very moment. Whichever is first, one place comes free and no turn is lost.
func TestEvictingSomebodyWhoIsLeavingLosesNothing(t *testing.T) {
	t.Parallel()

	for range 100 {
		synctest.Test(t, func(t *testing.T) {
			places := fill(t, newHeld())

			go places.leave()

			newcomer := places.work.hashFor(t.Context(), "somebody else")

			synctest.Wait()

			err := <-places.newest
			assert.True(t, errors.Is(err, context.Canceled) || errors.Is(err, ports.ErrBusy), "%v", err)
			assert.False(t, ended(newcomer))
			places.stillWaiting(t)

			// 199 wait besides the newcomer, so there is no place more, and nobody was lost from the count.
			again := places.work.queued(t.Context(), "and another", 1)[0]
			assert.False(t, ended(again), "another makes room as before")

			assert.Equal(t, 1, places.drain(t, newcomer, again))
		})
	}
}

// Everybody runs out of time as somebody new comes.
func TestEvictingAsTheWaitRunsOutLosesNothing(t *testing.T) {
	t.Parallel()

	for range 100 {
		synctest.Test(t, func(t *testing.T) {
			work := newHeld()
			places := fill(t, work)

			time.Sleep(10 * time.Second)

			newcomer := work.hashFor(t.Context(), "somebody else")

			synctest.Wait()

			for _, done := range append(places.others, places.newest) {
				require.ErrorIs(t, <-done, ports.ErrBusy)
			}

			close(work.release)

			if err := <-newcomer; err != nil {
				require.ErrorIs(t, err, ports.ErrBusy)
			}

			for _, done := range places.atWork {
				require.NoError(t, <-done)
			}

			places.leave()
			work.bothTurnsAreFree(t)
		})
	}
}

// A turn comes free as somebody new arrives at a full queue.
func TestEvictingAsATurnComesFreeGivesNoTurnTwice(t *testing.T) {
	t.Parallel()

	for range 100 {
		synctest.Test(t, func(t *testing.T) {
			places := fill(t, newHeld())

			var newcomer <-chan error

			arrived := make(chan struct{})

			go func() {
				newcomer = places.work.hashFor(t.Context(), "somebody else")

				close(arrived)
			}()

			places.work.release <- struct{}{}

			<-arrived
			synctest.Wait()
			assert.Equal(t, 2, places.work.running)

			// One was at work and is done. Whether the newest made room depends on which came first.
			refused := 0
			rest := slices.Concat(places.atWork, places.others, []<-chan error{places.newest, newcomer})

			close(places.work.release)

			for _, done := range rest {
				if err := <-done; err != nil {
					require.ErrorIs(t, err, ports.ErrBusy)

					refused++
				}
			}

			assert.LessOrEqual(t, refused, 1)
			assert.Equal(t, 2, places.work.most)
			places.leave()
			places.work.bothTurnsAreFree(t)
		})
	}
}

// within is a request's context: the API gives it up when this much time has passed.
func within(t *testing.T, left time.Duration) context.Context {
	t.Helper()

	ctx, cancel := context.WithTimeout(t.Context(), left)
	t.Cleanup(cancel)

	return ctx
}

// A request keeps 12 seconds of its time for the work and what follows it, so the wait ends that early at the latest.
func TestTheWaitEndsWhileTheRequestStillHasTimeForTheWork(t *testing.T) {
	t.Parallel()

	for name, test := range map[string]struct{ left, waits time.Duration }{
		"a new request waits ten seconds":   {left: 25 * time.Second, waits: 10 * time.Second},
		"one with 15 seconds left waits 3":  {left: 15 * time.Second, waits: 3 * time.Second},
		"one with 12 seconds left does not": {left: 12 * time.Second, waits: 0},
		"nor one with a second left":        {left: time.Second, waits: 0},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()

			synctest.Test(t, func(t *testing.T) {
				work := newHeld()
				atWork := work.queued(t.Context(), "at work", 2)
				start := time.Now()

				require.ErrorIs(t, <-work.hashFor(within(t, test.left), "late"), ports.ErrBusy)
				assert.Equal(t, test.waits, time.Since(start))

				close(work.release)

				for _, done := range atWork {
					require.NoError(t, <-done)
				}

				work.bothTurnsAreFree(t)
			})
		})
	}
}

func TestAFreeTurnIsTakenAsLongAsTheRequestLives(t *testing.T) {
	t.Parallel()

	synctest.Test(t, func(t *testing.T) {
		work := newHeld()
		done := work.queued(within(t, time.Millisecond), "late", 1)[0]
		assert.Equal(t, 1, work.all)

		close(work.release)
		require.NoError(t, <-done)
	})
}

// One who is too late to wait takes nobody's place in a full queue.
func TestOneWhoCannotWaitEvictsNobody(t *testing.T) {
	t.Parallel()

	synctest.Test(t, func(t *testing.T) {
		places := fill(t, newHeld())

		require.ErrorIs(t, <-places.work.hashFor(within(t, time.Second), "late"), ports.ErrBusy)
		synctest.Wait()
		assert.False(t, ended(places.newest))
		places.stillWaiting(t)

		assert.Zero(t, places.drain(t, places.newest))
	})
}

// Running out of time is being busy. Leaving is not: nobody is there to be told.
func TestADeadlineIsBusyAndACallerWhoLeftIsNot(t *testing.T) {
	t.Parallel()

	synctest.Test(t, func(t *testing.T) {
		work := newHeld()
		work.hasher.reserve = 0

		atWork := work.queued(t.Context(), "at work", 2)
		start := time.Now()
		late := <-work.hashFor(within(t, time.Second), "late")
		require.ErrorIs(t, late, ports.ErrBusy)
		require.NotErrorIs(t, late, context.DeadlineExceeded)
		assert.Equal(t, time.Second, time.Since(start))

		ctx, leave := context.WithCancel(within(t, 25*time.Second))
		gone := work.queued(ctx, "leaves", 1)[0]

		leave()

		left := <-gone
		require.ErrorIs(t, left, context.Canceled)
		require.NotErrorIs(t, left, ports.ErrBusy)

		close(work.release)

		for _, done := range atWork {
			require.NoError(t, <-done)
		}

		// A request that is over already starts nothing, though there is a turn.
		over := within(t, 0)
		require.ErrorIs(t, <-work.hashFor(over, "over"), ports.ErrBusy)
		assert.Equal(t, 2, work.all)
	})
}
