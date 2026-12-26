package fakes

import (
	"context"
	"crypto/sha256"
	"slices"
	"strconv"
	"strings"
	"time"
	"uuid"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
)

// Question is one thing the Authorizer was asked.
type Question struct {
	Action access.Action
	On     access.Resource
}

// Authorizer lets the owner do everything. Everybody else may read and change their own account, read the courses that
// they were given or that are open, do in a course what their switches say, read the subjects of those courses, and
// edit a syllabus when they hold the material switch in every course of the subject.
type Authorizer struct {
	Denied map[access.Action]bool
	Fail   error
	Asked  []Question
}

// NewAuthorizer returns one that has denied nothing yet.
func NewAuthorizer() *Authorizer {
	return &Authorizer{Denied: map[access.Action]bool{}, Fail: nil, Asked: nil}
}

// Allows implements ports.Authorizer.
func (a *Authorizer) Allows(
	_ context.Context, viewer access.Viewer, action access.Action, on access.Resource,
) (bool, error) {
	a.Asked = append(a.Asked, Question{Action: action, On: on})

	if a.Fail != nil {
		return true, a.Fail
	}

	if a.Denied[action] {
		return false, nil
	}

	if viewer.Role == identity.RoleOwner {
		return true, nil
	}

	switch resource := on.(type) {
	case access.Account:
		return resource.PersonID == viewer.ID, nil
	case access.Course:
		return mayInCourse(viewer, action, &resource), nil
	case access.Subject:
		return mayOnSubject(viewer, action, &resource), nil
	default:
		return false, nil
	}
}

func mayRead(viewer access.Viewer, course *access.Course) bool {
	grant := viewer.Courses[course.ID]

	return course.Visibility == access.VisibilityEveryone || grant.Student || grant.Material || grant.Tests ||
		grant.Grades
}

func mayInCourse(viewer access.Viewer, action access.Action, course *access.Course) bool {
	grant := viewer.Courses[course.ID]
	allowed := map[access.Action]bool{
		access.ActionReadCourse:         mayRead(viewer, course),
		access.ActionEditCourseMaterial: grant.Material,
		access.ActionManageCourseTests:  grant.Tests,
		access.ActionGradeCourseTests:   grant.Grades,
	}

	return allowed[action]
}

func mayOnSubject(viewer access.Viewer, action access.Action, subject *access.Subject) bool {
	readable := func(course access.Course) bool { return mayRead(viewer, &course) }
	lacking := func(course access.Course) bool { return !viewer.Courses[course.ID].Material }
	allowed := map[access.Action]bool{
		access.ActionReadSubject:  slices.ContainsFunc(subject.Courses, readable),
		access.ActionEditSyllabus: len(subject.Courses) > 0 && !slices.ContainsFunc(subject.Courses, lacking),
	}

	return allowed[action]
}

// Secrets makes secrets that are easy to tell apart.
type Secrets struct {
	OwnerCode string
	made      int
}

// NewToken implements ports.Secrets.
func (s *Secrets) NewToken() identity.Secret { return s.next("token-") }

// NewDeviceCode implements ports.Secrets.
func (s *Secrets) NewDeviceCode() identity.Secret {
	const first = 1000

	s.made++

	return identity.NewSecret("CODE" + strconv.Itoa(first+s.made))
}

// Hash implements ports.Secrets.
func (*Secrets) Hash(secret identity.Secret) identity.SecretHash {
	return sha256.Sum256([]byte(secret.Reveal()))
}

// IsOwnerCode implements ports.Secrets.
func (s *Secrets) IsOwnerCode(secret identity.Secret) bool {
	return s.OwnerCode != "" && secret.Reveal() == s.OwnerCode
}

// Passwords makes hashes that can be read back, a new one each time, as a salt would.
type Passwords struct {
	// Fail makes hashing and comparing answer it.
	Fail error
	// Meanwhile is what happens elsewhere while a password is being worked on. It happens once.
	Meanwhile func()
	// Database, when set, shows whether the slow work was done inside a transaction.
	Database       *Database
	WorkedInside   bool
	Hashed         int
	Compared       int
	ComparedToNone int
	// Callers are those that work was done for, in order.
	Callers []string
}

// Hash implements ports.Passwords.
func (p *Passwords) Hash(
	_ context.Context, caller string, password identity.Secret,
) (identity.PasswordHash, error) {
	p.work(caller)

	if p.Fail != nil {
		return identity.PasswordHash{}, p.Fail
	}

	p.Hashed++

	return HashOf(password.Reveal(), p.Hashed), nil
}

// Matches implements ports.Passwords.
func (p *Passwords) Matches(
	_ context.Context, caller string, password identity.Secret, hash identity.PasswordHash,
) (bool, error) {
	p.work(caller)

	if p.Fail != nil {
		return false, p.Fail
	}

	p.Compared++

	if hash.IsEmpty() {
		p.ComparedToNone++

		return false, nil
	}

	_, plain, found := strings.Cut(hash.Reveal(), ":")

	return found && plain == password.Reveal(), nil
}

func (p *Passwords) work(caller string) {
	p.Callers = append(p.Callers, caller)
	p.WorkedInside = p.WorkedInside || (p.Database != nil && p.Database.InTransaction())

	if meanwhile := p.Meanwhile; meanwhile != nil {
		p.Meanwhile = nil

		meanwhile()
	}
}

// HashOf is the fake hash of a password. The number keeps two hashes of one password apart.
func HashOf(password string, number int) identity.PasswordHash {
	return identity.NewPasswordHash(strconv.Itoa(number) + ":" + password)
}

// Guesser is whom one kind of count is for.
type Guesser struct {
	Kind identity.GuessedCode
	Key  string
}

// Attempts counts wrong codes and passwords, each kind apart.
type Attempts struct {
	Failures map[Guesser]int
	Fail     error
	// GiveBackFail makes only giving a try back fail.
	GiveBackFail error
	// Database, when set, shows whether a try was taken inside a transaction, which would undo it.
	Database         *Database
	TakenInside      bool
	GivenBackExpired bool
}

// TryWait is how long the fake says to wait when no try is left.
const TryWait = 7 * time.Minute

// Take implements ports.Attempts.
func (a *Attempts) Take(
	_ context.Context, kind identity.GuessedCode, caller string, _ time.Time,
) (bool, time.Duration, error) {
	a.TakenInside = a.TakenInside || (a.Database != nil && a.Database.InTransaction())

	who := Guesser{Kind: kind, Key: caller}
	if a.Fail != nil || a.Failures[who] >= kind.Tries() {
		return false, TryWait, a.Fail
	}

	a.Failures[who]++

	return true, 0, nil
}

// GiveBack implements ports.Attempts.
func (a *Attempts) GiveBack(ctx context.Context, kind identity.GuessedCode, caller string) error {
	a.GivenBackExpired = a.GivenBackExpired || ctx.Err() != nil
	if a.GiveBackFail != nil {
		return a.GiveBackFail
	}

	a.Failures[Guesser{Kind: kind, Key: caller}]--

	return a.Fail
}

// Viewer is the person as the session store would hand them out.
func Viewer(person *identity.Person) access.Viewer {
	courses := map[string]access.CourseGrant{}
	for _, id := range slices.Clone(person.CourseIDs) {
		courses[id] = access.CourseGrant{Student: true, Material: false, Tests: false, Grades: false}
	}

	return access.Viewer{ID: person.ID, SessionID: Browser(person.ID), Role: person.Role, Courses: courses}
}

// Browser is the id of the browser a person of the world is signed in with from the start. It stays until they are
// signed out.
func Browser(person uuid.UUID) uuid.UUID {
	person[0] = 0xb0

	return person
}

// ID is a fixed id, so tests read well.
func ID(number byte) uuid.UUID {
	id := uuid.UUID{}
	id[len(id)-1] = number

	return id
}

func (s *Secrets) next(prefix string) identity.Secret {
	s.made++

	return identity.NewSecret(prefix + strconv.Itoa(s.made))
}
