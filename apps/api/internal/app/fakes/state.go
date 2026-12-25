// Package fakes has in-memory stand-ins for the ports, which behave as their comments promise. Only tests use it.
package fakes

import (
	"maps"
	"slices"
	"uuid"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/feature"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/material"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/syllabus"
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
	Ended map[uuid.UUID]bool
	Flags map[feature.Name]feature.Flag
	// Courses are the catalogue, in its order.
	Courses []access.Course
	// Subjects are in the order they were made, without their courses.
	Subjects []access.Subject
	// Editors holds the switches of those who help with a course, by course id.
	Editors  map[string]map[uuid.UUID]access.CourseGrant
	Syllabi  map[string]syllabus.Syllabus
	Versions map[string]int
	// Removed are the topics that left each syllabus, the last first.
	Removed map[string][]syllabus.Topic
	// MergedInto maps the id of a copy to the topic it became, for each subject.
	MergedInto map[string]map[string]string
	Merges     map[string]syllabus.Merge
	Material   map[uuid.UUID]material.Material
	// Order is each course's material that is not deleted.
	Order    map[string][]uuid.UUID
	Progress map[Progress]material.Status
	Audit    []Audit
}

// Progress is one person's progress with one material.
type Progress struct {
	Person   uuid.UUID
	Material uuid.UUID
}

func newState() State {
	return State{
		People:     map[uuid.UUID]identity.Person{},
		Passwords:  map[uuid.UUID]identity.PasswordHash{},
		Invites:    map[uuid.UUID]identity.Invite{},
		Links:      map[identity.SecretHash]uuid.UUID{},
		Devices:    map[identity.SecretHash]identity.DeviceLink{},
		Sessions:   map[identity.SecretHash]identity.Session{},
		Ended:      map[uuid.UUID]bool{},
		Flags:      map[feature.Name]feature.Flag{},
		Courses:    nil,
		Subjects:   nil,
		Editors:    map[string]map[uuid.UUID]access.CourseGrant{},
		Syllabi:    map[string]syllabus.Syllabus{},
		Versions:   map[string]int{},
		Removed:    map[string][]syllabus.Topic{},
		MergedInto: map[string]map[string]string{},
		Merges:     map[string]syllabus.Merge{},
		Material:   map[uuid.UUID]material.Material{},
		Order:      map[string][]uuid.UUID{},
		Progress:   map[Progress]material.Status{},
		Audit:      nil,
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
		Subjects:  slices.Clone(s.Subjects),
		// What is inside these is replaced and never changed, so copying the maps is enough.
		Editors:    cloneNested(s.Editors),
		Syllabi:    maps.Clone(s.Syllabi),
		Versions:   maps.Clone(s.Versions),
		Removed:    maps.Clone(s.Removed),
		MergedInto: cloneNested(s.MergedInto),
		Merges:     maps.Clone(s.Merges),
		Material:   maps.Clone(s.Material),
		Order:      maps.Clone(s.Order),
		Progress:   maps.Clone(s.Progress),
		Audit:      slices.Clone(s.Audit),
	}
}

func cloneNested[K, I comparable, V any](outer map[K]map[I]V) map[K]map[I]V {
	out := maps.Clone(outer)
	for key, inner := range out {
		out[key] = maps.Clone(inner)
	}

	return out
}
