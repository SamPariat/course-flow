package fakes

import (
	"slices"
	"time"
	"uuid"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
)

// Origin is the site's address in tests.
const Origin = "https://courses.example"

// Password is what everybody of the world has.
const Password = "lantern-orbit-42"

const (
	// joinedBefore is how long before the start everybody joined.
	joinedBefore = 24 * time.Hour
	// sessionIDs keeps the ids of sessions apart from those of people.
	sessionIDs    = 100
	studentNumber = 2
)

// maths is the id of a subject and of its course.
const maths = "maths"

// World is one set of fakes with a clock, an owner and a student.
type World struct {
	Database   *Database
	Authorizer *Authorizer
	Secrets    *Secrets
	Passwords  *Passwords
	Attempts   *Attempts
	Now        time.Time
	Owner      identity.Person
	Student    identity.Person
}

// NewWorld returns the fakes. There is an owner, a student and two courses.
func NewWorld() *World {
	database := NewDatabase()
	start := time.Date(2026, time.December, 23, 10, 0, 0, 0, time.UTC)
	world := &World{
		Database:   database,
		Authorizer: NewAuthorizer(),
		Secrets:    &Secrets{OwnerCode: "owner-setup-code-1234", made: 0},
		Passwords: &Passwords{
			Fail:           nil,
			Meanwhile:      nil,
			Database:       database,
			WorkedInside:   false,
			Hashed:         0,
			Compared:       0,
			ComparedToNone: 0,
			Callers:        nil,
		},
		Attempts: &Attempts{
			Failures:         map[Guesser]int{},
			Fail:             nil,
			GiveBackFail:     nil,
			Database:         database,
			TakenInside:      false,
			GivenBackExpired: false,
		},
		Now:     start,
		Owner:   nobody(),
		Student: nobody(),
	}

	database.State.Subjects = []access.Subject{
		{ID: maths, Name: "Maths", Short: "MA", Slot: 0, Courses: nil},
		{ID: "se", Name: "Software", Short: "SE", Slot: 1, Courses: nil},
	}
	database.State.Courses = []access.Course{
		{ID: maths, Name: "Maths", Colour: "#111111", Visibility: access.VisibilityAssigned, SubjectID: maths},
		{ID: "se", Name: "Software", Colour: "#222222", Visibility: access.VisibilityEveryone, SubjectID: "se"},
	}
	world.Owner = world.AddPerson(1, "owner@example.com", identity.RoleOwner)
	world.Student = world.AddPerson(studentNumber, "tara@example.com", identity.RoleStudent)

	return world
}

func nobody() identity.Person {
	return identity.Person{
		ID: [16]byte{}, Email: identity.Email{}, DisplayName: "", Role: "", Status: "", TimeZone: "", DayEndsHour: 0,
		EmailConfirmed: false, JoinedAt: time.Time{}, LastSeenAt: nil, CourseIDs: nil,
	}
}

// SetPassword gives the person a password.
func (w *World) SetPassword(person *identity.Person, password string) {
	w.Database.State.Passwords[person.ID] = HashOf(password, int(person.ID[len(person.ID)-1]))
}

// Clock is the time source for use cases.
func (w *World) Clock() time.Time { return w.Now }

// AddPerson stores an account that joined a minute after the one with the number before.
func (w *World) AddPerson(number byte, address string, role identity.Role) identity.Person {
	person := identity.Person{
		ID:             ID(number),
		Email:          Email(address),
		DisplayName:    "Person " + address,
		Role:           role,
		Status:         identity.StatusActive,
		TimeZone:       "Asia/Kolkata",
		DayEndsHour:    identity.DefaultDayEndsHour,
		EmailConfirmed: true,
		JoinedAt:       w.Now.Add(time.Duration(number)*time.Minute - joinedBefore),
		LastSeenAt:     nil,
		CourseIDs:      nil,
	}
	w.Database.State.People[person.ID] = person
	w.SetPassword(&person, Password)

	return person
}

// AddInvite stores an open invite and returns the token of its link.
func (w *World) AddInvite(invite *identity.Invite) identity.Secret {
	token := w.Secrets.NewToken()
	w.Database.State.Invites[invite.ID] = *invite
	w.Database.State.Links[w.Secrets.Hash(token)] = invite.ID

	return token
}

// Invite returns an open invite of one kind, with one use.
func (w *World) Invite(number byte, kind identity.InviteKind) identity.Invite {
	return identity.Invite{
		ID: ID(number), Kind: kind, Email: identity.Email{}, DisplayName: "", Label: "", PersonID: nil, CourseIDs: nil,
		Uses: 0, MaxUses: 1, CreatedAt: w.Now, ExpiresAt: w.Now.Add(time.Hour), RevokedAt: nil,
	}
}

// SignIn stores a session for the person and returns its token.
func (w *World) SignIn(person *identity.Person) identity.Secret {
	token := w.Secrets.NewToken()
	w.Database.State.Sessions[w.Secrets.Hash(token)] = identity.Session{
		ID: ID(person.ID[len(person.ID)-1] + sessionIDs), PersonID: person.ID, CreatedAt: w.Now, LastUsedAt: w.Now,
		ExpiresAt: w.Now.Add(identity.SessionLifetime),
	}

	return token
}

// Email parses an address that is known to be right.
func Email(address string) identity.Email {
	email, err := identity.ParseEmail(address)
	if err != nil {
		panic(err)
	}

	return email
}

// Viewer is the person as the session store would hand them out, with the switches that they hold.
func (w *World) Viewer(person *identity.Person) access.Viewer {
	stored := w.Database.State.People[person.ID]
	viewer := Viewer(&stored)

	for course, editors := range w.Database.State.Editors {
		if grant, found := editors[person.ID]; found {
			grant.Student = viewer.Courses[course].Student
			viewer.Courses[course] = grant
		}
	}

	return viewer
}

// MakeEditor gives the person switches in a course.
func (w *World) MakeEditor(person *identity.Person, courseID string, grant access.CourseGrant) {
	if w.Database.State.Editors[courseID] == nil {
		w.Database.State.Editors[courseID] = map[uuid.UUID]access.CourseGrant{}
	}

	w.Database.State.Editors[courseID][person.ID] = grant
}

// Assign gives the person the course as a student.
func (w *World) Assign(person *identity.Person, courseID string) {
	stored := w.Database.State.People[person.ID]
	stored.CourseIDs = append(slices.Clone(stored.CourseIDs), courseID)
	w.Database.State.People[person.ID] = stored
}
