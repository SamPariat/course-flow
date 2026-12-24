package identity

import (
	"time"
	"uuid"
)

// Session is one signed-in browser.
type Session struct {
	ID         uuid.UUID
	PersonID   uuid.UUID
	CreatedAt  time.Time
	LastUsedAt time.Time
	ExpiresAt  time.Time
}

// DeviceLink lets a signed-in person bring another device in. It works once, for a few minutes.
type DeviceLink struct {
	ID        uuid.UUID
	PersonID  uuid.UUID
	ExpiresAt time.Time
}

// SessionsPerPerson is how many devices one person can be signed in on. A further sign-in ends the session used longest
// ago.
const SessionsPerPerson = 2

// How long a session and the things that start one last.
const (
	// SessionLifetime counts from the last time the session was renewed.
	SessionLifetime = 180 * 24 * time.Hour
	// SessionRenewAfter is how often at most a session in use is renewed.
	SessionRenewAfter  = time.Hour
	DeviceLinkLifetime = 5 * time.Minute
)

// IsDueForRenewal reports whether enough time has passed to renew the session again.
func (s *Session) IsDueForRenewal(now time.Time) bool {
	return now.Sub(s.LastUsedAt) >= SessionRenewAfter
}

// Renewed returns the session as used at this moment.
func (s *Session) Renewed(now time.Time) Session {
	renewed := *s
	renewed.LastUsedAt = now
	renewed.ExpiresAt = now.Add(SessionLifetime)

	return renewed
}
