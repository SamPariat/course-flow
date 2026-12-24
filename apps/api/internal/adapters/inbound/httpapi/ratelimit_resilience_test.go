// cspell:words gochecknoglobals paralleltest

package httpapi_test

import (
	"math"
	"runtime"
	"strconv"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/adapters/inbound/httpapi"
)

// oneEach is the allowance of somebody signed in.
var oneEach = httpapi.Allowance{PerMinute: 300, Burst: 60} //nolint:gochecknoglobals // Never changed.

type handClock struct {
	mu  sync.Mutex
	now time.Time
}

func (c *handClock) Now() time.Time {
	c.mu.Lock()
	defer c.mu.Unlock()

	return c.now
}

func (c *handClock) forward(by time.Duration) {
	c.mu.Lock()
	defer c.mu.Unlock()

	c.now = c.now.Add(by)
}

func newHandClock() *handClock {
	return &handClock{mu: sync.Mutex{}, now: time.Date(2026, time.December, 24, 9, 0, 0, 0, time.UTC)}
}

// use takes requests until one is refused.
func use(limiter *httpapi.RateLimiter, caller string) (int, time.Duration) {
	allowed := 0

	for {
		ok, delay := limiter.Allow(caller)
		if !ok {
			return allowed, delay
		}

		allowed++
	}
}

func TestTheWaitThatIsToldIsTheWaitThereIs(t *testing.T) {
	t.Parallel()

	clock := newHandClock()
	limiter := httpapi.NewRateLimiter(clock.Now, oneEach)

	first, wait := use(limiter, "a")
	require.Equal(t, 60, first)

	// Retry-After is the wait rounded up to whole seconds.
	told := time.Duration(math.Ceil(wait.Seconds())) * time.Second

	clock.forward(wait - time.Millisecond)

	ok, _ := limiter.Allow("a")
	assert.False(t, ok, "just before")

	clock.forward(told - wait + time.Millisecond)

	ok, _ = limiter.Allow("a")
	assert.True(t, ok, "after the seconds that were told")
}

// In any minute after the first burst there are 300; the first minute has the burst on top.
func TestOverAMinute(t *testing.T) {
	t.Parallel()

	clock := newHandClock()
	limiter := httpapi.NewRateLimiter(clock.Now, oneEach)
	allowed, _ := use(limiter, "a")

	for range 60 {
		clock.forward(time.Second)

		more, _ := use(limiter, "a")
		allowed += more
	}

	assert.InDelta(t, 360, allowed, 1)
}

func TestManyAtOnceTakeNoMoreThanTheBurst(t *testing.T) {
	t.Parallel()

	limiter := httpapi.NewRateLimiter(newHandClock().Now, oneEach)

	var (
		allowed atomic.Int32
		group   sync.WaitGroup
	)

	for range 50 {
		group.Go(func() {
			for range 10 {
				if ok, _ := limiter.Allow("a"); ok {
					allowed.Add(1)
				}
			}
		})
	}

	group.Wait()
	assert.Equal(t, int32(60), allowed.Load())
}

// Not parallel: it reads how much memory is in use.
//
//nolint:paralleltest // See above.
func TestManyCallersTakeABoundedAmountOfMemory(t *testing.T) {
	limiter := httpapi.NewRateLimiter(newHandClock().Now, oneEach)

	var before, after runtime.MemStats

	runtime.GC() //nolint:revive // What is still held is what counts.
	runtime.ReadMemStats(&before)

	for index := range 200_000 {
		limiter.Allow("2001:db8:" + strconv.FormatInt(int64(index), 16) + "::/64")
	}

	runtime.GC() //nolint:revive // What is still held is what counts.
	runtime.ReadMemStats(&after)

	used := int64(after.HeapAlloc) - int64(before.HeapAlloc) //nolint:gosec // Far below the limit.
	t.Log("bytes held after 200,000 callers:", used)
	assert.Less(t, used, int64(32<<20))
	runtime.KeepAlive(limiter)
}

// One with many addresses, which a single IPv6 /48 gives, must not wipe what the others have used up.
func TestAFloodOfAddressesDoesNotFreeSomebodyWhoIsHeldBack(t *testing.T) {
	t.Parallel()

	limiter := httpapi.NewRateLimiter(newHandClock().Now, oneEach)
	use(limiter, "held")

	for index := range 50_000 {
		limiter.Allow("flood" + strconv.Itoa(index))
	}

	ok, _ := limiter.Allow("held")
	assert.False(t, ok)
}

// Room is made a little at a time: a flood does not make everybody else start over either.
func TestMakingRoomKeepsThoseWhoHaveUsedTheMost(t *testing.T) {
	t.Parallel()

	clock := newHandClock()
	limiter := httpapi.NewRateLimiter(clock.Now, oneEach)

	for range 30 {
		limiter.Allow("half used")
	}

	// Idle the longest, and still not the first to go.
	clock.forward(time.Second)

	for index := range 120_000 {
		limiter.Allow("flood" + strconv.Itoa(index))
	}

	left, _ := use(limiter, "half used")
	assert.Equal(t, 35, left, "30 left and 5 refilled")
}
