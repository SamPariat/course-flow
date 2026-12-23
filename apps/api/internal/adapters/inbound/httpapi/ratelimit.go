package httpapi

import (
	"math"
	"net/http"
	"strconv"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"golang.org/x/time/rate"
)

const (
	requestsPerMinute = 300
	burst             = 60
	forgetAfter       = 10 * time.Minute
	maxCallers        = 50_000
)

// RateLimiter allows each caller a steady number of requests. It is kept in memory, because the API runs as one copy.
// Limits that must survive a restart (sign-in, AI) are kept in the database instead.
type RateLimiter struct {
	now func() time.Time

	mu        sync.Mutex
	callers   map[string]*caller
	lastSweep time.Time
}

type caller struct {
	limiter *rate.Limiter
	seen    time.Time
}

// NewRateLimiter returns a limiter that reads the time from now.
func NewRateLimiter(now func() time.Time) *RateLimiter {
	return &RateLimiter{now: now, mu: sync.Mutex{}, callers: make(map[string]*caller), lastSweep: now()}
}

// Allow takes one request from the caller's allowance. When there is none left it says how long to wait.
func (l *RateLimiter) Allow(key string) (bool, time.Duration) {
	l.mu.Lock()
	defer l.mu.Unlock()

	now := l.now()
	l.sweep(now)

	entry, known := l.callers[key]
	if !known {
		entry = &caller{
			limiter: rate.NewLimiter(rate.Limit(requestsPerMinute)/rate.Limit(time.Minute/time.Second), burst),
			seen:    now,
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

// sweep forgets callers who have gone quiet, and everyone if a flood of addresses fills the table.
func (l *RateLimiter) sweep(now time.Time) {
	if len(l.callers) >= maxCallers {
		clear(l.callers)
	}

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

func (l *RateLimiter) middleware(c *gin.Context) {
	allowed, wait := l.Allow(c.ClientIP())
	if !allowed {
		c.Header("Retry-After", strconv.Itoa(int(math.Ceil(wait.Seconds()))))
		refuse(c, http.StatusTooManyRequests, codeTooMany, "Too many requests. Wait a moment and try again.")

		return
	}

	c.Next()
}
