package identity

import (
	"time"
	"uuid"
)

// InviteKind says what a link does.
type InviteKind string

// The kinds of link.
const (
	// InvitePersonal is for one e-mail address and works once.
	InvitePersonal InviteKind = "personal"
	// InviteClass is for a group chat. Each person types their own address, which nobody has confirmed.
	InviteClass InviteKind = "class"
	// InviteSignIn signs an existing person in, once.
	InviteSignIn InviteKind = "sign_in"
)

// InviteState is worked out from an invite and the time. It is never stored.
type InviteState string

// The states.
const (
	InviteOpen    InviteState = "open"
	InviteUsed    InviteState = "used"
	InviteExpired InviteState = "expired"
	InviteRevoked InviteState = "revoked"
)

// Invite is a link that lets somebody in. The link itself is never stored, only its hash.
type Invite struct {
	ID   uuid.UUID
	Kind InviteKind
	// Email and DisplayName belong to personal invites, and Label to class links.
	Email       Email
	DisplayName string
	Label       string
	// PersonID is who a sign-in link is for.
	PersonID  *uuid.UUID
	CourseIDs []string
	Uses      int
	MaxUses   int
	CreatedAt time.Time
	ExpiresAt time.Time
	RevokedAt *time.Time
}

// How long each kind of link works.
const (
	PersonalInviteLifetime = 14 * 24 * time.Hour
	SignInLinkLifetime     = 24 * time.Hour
)

// The limits of a class link and of a list of invites.
const (
	MostClassUses = 500
	MostClassDays = 90
	LongestLabel  = 80
)

// State works out what has become of the invite. Revoking beats having been used, which beats running out of time.
func (i *Invite) State(now time.Time) InviteState {
	switch {
	case i.RevokedAt != nil:
		return InviteRevoked
	case i.Uses >= i.MaxUses:
		return InviteUsed
	case !now.Before(i.ExpiresAt):
		return InviteExpired
	default:
		return InviteOpen
	}
}
