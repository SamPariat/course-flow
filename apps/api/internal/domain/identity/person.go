// Package identity holds people, how they get in, and what proves who they are.
package identity

import (
	"time"
	"uuid"
)

// Role is what an account is. Editing a course is not a role: it is a grant on that course.
type Role string

// The roles.
const (
	RoleOwner   Role = "owner"
	RoleStudent Role = "student"
)

// Status says whether an account may be used.
type Status string

// The statuses.
const (
	StatusActive    Status = "active"
	StatusSuspended Status = "suspended"
)

// Person is an account.
type Person struct {
	ID          uuid.UUID
	Email       Email
	DisplayName string
	Role        Role
	Status      Status
	TimeZone    string
	// DayEndsHour is the hour a study day ends, 0 to 6.
	DayEndsHour int
	// EmailConfirmed is false for somebody who typed the address themselves after opening a class link. The owner
	// vouches for the others by inviting them.
	EmailConfirmed bool
	JoinedAt       time.Time
	// LastSeenAt is nil for somebody who has never signed in. It is right to within an hour.
	LastSeenAt *time.Time
	// CourseIDs are the courses given to them. Courses open to everyone are not in it.
	CourseIDs []string
}

// Profile is what a person can change about themselves. A nil field stays as it is.
type Profile struct {
	DisplayName *string
	TimeZone    *string
	DayEndsHour *int
}
