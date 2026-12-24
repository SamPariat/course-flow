// Package fakes has in-memory stand-ins for the ports, which behave as their comments promise. Only tests use it.
package fakes

import (
	"maps"
	"slices"
	"uuid"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/feature"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// Audit is one line of the fake audit log.
type Audit struct {
	Actor uuid.UUID
	Entry ports.AuditEntry
}

// State is everything the fake database holds. A transaction that fails puts it back.
type State struct {
	People    map[uuid.UUID]identity.Person
	Passwords map[uuid.UUID]identity.PasswordHash
	Invites   map[uuid.UUID]identity.Invite
	Links     map[identity.SecretHash]uuid.UUID
	Devices   map[identity.SecretHash]identity.DeviceLink
	Sessions  map[identity.SecretHash]identity.Session
	// Ended holds the ids of sessions that were ended. The browser every person has from the start is one of them.
	Ended   map[uuid.UUID]bool
	Flags   map[feature.Name]feature.Flag
	Courses []access.Course
	Audit   []Audit
}

func newState() State {
	return State{
		People:    map[uuid.UUID]identity.Person{},
		Passwords: map[uuid.UUID]identity.PasswordHash{},
		Invites:   map[uuid.UUID]identity.Invite{},
		Links:     map[identity.SecretHash]uuid.UUID{},
		Devices:   map[identity.SecretHash]identity.DeviceLink{},
		Sessions:  map[identity.SecretHash]identity.Session{},
		Ended:     map[uuid.UUID]bool{},
		Flags:     map[feature.Name]feature.Flag{},
		Courses:   nil,
		Audit:     nil,
	}
}

func (s *State) clone() State {
	flags := maps.Clone(s.Flags)
	for name, flag := range flags {
		flag.Exceptions = maps.Clone(flag.Exceptions)
		flags[name] = flag
	}

	return State{
		People:    maps.Clone(s.People),
		Passwords: maps.Clone(s.Passwords),
		Invites:   maps.Clone(s.Invites),
		Links:     maps.Clone(s.Links),
		Devices:   maps.Clone(s.Devices),
		Sessions:  maps.Clone(s.Sessions),
		Ended:     maps.Clone(s.Ended),
		Flags:     flags,
		Courses:   slices.Clone(s.Courses),
		Audit:     slices.Clone(s.Audit),
	}
}
