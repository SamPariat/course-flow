package httpapi

import (
	"cmp"
	"net/http"
	"slices"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"golang.org/x/time/rate"

	"github.com/SamPariat/course-flow/apps/api/internal/platform/requester"
)

const (
	forgetAfter = 10 * time.Minute
	maxCallers  = 50_000
	// When there are that many, this share of them is forgotten at once, so that room is not made at every request.
	forgottenShare = 10

	// One address is shared by a whole campus, so it has room for a class that opens the app together.
	addressPerMinute, addressBurst = 3000, 600
	// Each person signed in has their own, smaller allowance.
	personPerMinute, personBurst = 300, 60
	// Anybody may send reports from the browser, so those have the smallest.
	reportsPerMinute, reportsBurst = 30, 10
)

// Allowance is how many requests a caller has: a steady number a minute, and how many may come at once.
type Allowance struct {
	PerMinute int
	Burst     int
}

// RateLimiter allows each caller a steady number of requests. It is kept in memory, because the API runs as one copy.
// Limits that must survive a restart (sign-in, AI) are kept in the database instead.
type RateLimiter struct {
	now       func() time.Time
	allowance Allowance

	mu        sync.Mutex
	callers   map[string]*caller
	lastSweep time.Time
}

type caller struct {
	limiter *rate.Limiter
	seen    time.Time
}

// NewRateLimiter returns a limiter that reads the time from now.
func NewRateLimiter(now func() time.Time, allowance Allowance) *RateLimiter {
	return &RateLimiter{
		now: now, allowance: allowance, mu: sync.Mutex{}, callers: make(map[string]*caller), lastSweep: now(),
	}
}

// Allow takes one request from the caller's allowance. When there is none left it says how long to wait.
func (l *RateLimiter) Allow(key string) (bool, time.Duration) {
	l.mu.Lock()
	defer l.mu.Unlock()

	now := l.now()
	l.sweep(now)

	entry, known := l.callers[key]
	if !known {
		if len(l.callers) >= maxCallers {
			l.makeRoom(now)
		}

		entry = &caller{
			limiter: rate.NewLimiter(
				rate.Limit(l.allowance.PerMinute)/rate.Limit(time.Minute/time.Second), l.allowance.Burst),
			seen: now,
		}
		l.callers[key] = entry
	}

	entry.seen = now

	reservation := entry.limiter.ReserveN(now, 1)
	if wait := reservation.DelayFrom(now); wait > 0 {
		reservation.CancelAt(now)

		return false, wait
	}

	return true, 0
}

// makeRoom forgets those who lose the least by it: the callers with the most of their allowance left, and among
// equals the longest idle. Somebody who is being held back stays, however many addresses somebody else sends from.
func (l *RateLimiter) makeRoom(now time.Time) {
	type kept struct {
		key  string
		left float64
		seen time.Time
	}

	all := make([]kept, 0, len(l.callers))
	for key, entry := range l.callers {
		all = append(all, kept{key: key, left: entry.limiter.TokensAt(now), seen: entry.seen})
	}

	slices.SortFunc(all, func(a, b kept) int {
		return cmp.Or(cmp.Compare(b.left, a.left), a.seen.Compare(b.seen))
	})

	for _, one := range all[:len(all)/forgottenShare] {
		delete(l.callers, one.key)
	}
}

// sweep forgets callers who have gone quiet.
func (l *RateLimiter) sweep(now time.Time) {
	if now.Sub(l.lastSweep) < time.Minute {
		return
	}

	l.lastSweep = now
	for key, entry := range l.callers {
		if now.Sub(entry.seen) > forgetAfter {
			delete(l.callers, key)
		}
	}
}

// middleware counts each request against whoever keyOf says is asking, unless it says that nobody is to be counted.
// tooMany answers one that is over.
func (l *RateLimiter) middleware(
	keyOf func(c *gin.Context) (string, bool),
	tooMany func(c *gin.Context),
) gin.HandlerFunc {
	return func(c *gin.Context) {
		key, counted := keyOf(c)
		if !counted {
			return
		}

		allowed, wait := l.Allow(key)
		if !allowed {
			retryAfter(c, wait)
			tooMany(c)
		}
	}
}

// addressOf counts every request. Those whose address cannot be read share one allowance, so that none goes uncounted.
func addressOf(c *gin.Context) (string, bool) { return callerOf(c), true }

// personOf is who is signed in, and counts nobody else. It is asked after identify.
func personOf(c *gin.Context) (string, bool) {
	viewer, found := requester.From(c.Request.Context())
	if !found {
		return "", false
	}

	return viewer.ID.String(), true
}

func tooManyProblem(c *gin.Context) {
	refuse(c, http.StatusTooManyRequests, codeTooMany, "Too many requests. Wait a moment and try again.")
}
