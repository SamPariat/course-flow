package signin_test

import (
	"context"
	"slices"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/app/fakes"
	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
	"github.com/SamPariat/course-flow/apps/api/internal/app/signin"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

const (
	address = "tara@example.com"
	wrong   = "not-her-password"
)

func signInFrom(world *fakes.World, from, email, password string) (signin.SignedIn, error) {
	useCase := signin.NewSignIn(world.Database, world.Secrets, world.Passwords, world.Attempts, world.Clock)

	return useCase.Execute(context.Background(), signin.SignInInput{
		Email: email, Password: identity.NewSecret(password), Caller: from, Present: identity.Secret{},
	})
}

func signIn(world *fakes.World, email, password string) (signin.SignedIn, error) {
	return signInFrom(world, caller, email, password)
}

func change(world *fakes.World, person *identity.Person, current, next string) error {
	useCase := signin.NewChangePassword(
		world.Database, world.Authorizer, world.Passwords, world.Attempts, world.Clock)

	return useCase.Execute(context.Background(), &signin.ChangePasswordInput{
		Viewer: fakes.Viewer(person), Current: identity.NewSecret(current), New: identity.NewSecret(next),
		Caller: caller,
	})
}

func assertNoTriesUsed(t *testing.T, world *fakes.World) {
	t.Helper()

	for who, used := range world.Attempts.Failures {
		assert.Zero(t, used, who.Kind)
	}
}

func assertFields(t *testing.T, err error, want ...refusal.Field) {
	t.Helper()

	var refused refusal.InputError

	require.ErrorAs(t, err, &refused)
	assert.Equal(t, want, refused.Fields)
}

// assertUsed checks the three counts of wrong passwords for one address from one caller.
func assertUsed(t *testing.T, world *fakes.World, email string, pair, account, from int) {
	t.Helper()

	failures := world.Attempts.Failures
	assert.Equal(t, pair,
		failures[fakes.Guesser{Kind: identity.PasswordPairGuess, Key: caller + "\n" + email}], "pair")
	assert.Equal(t, account,
		failures[fakes.Guesser{Kind: identity.PasswordAccountGuess, Key: email}], "account")
	assert.Equal(t, from, failures[fakes.Guesser{Kind: identity.PasswordCallerGuess, Key: caller}], "caller")
}

func TestSigningInWithTheAddressAndPassword(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()

	in, err := signIn(world, "  Tara@Example.com ", fakes.Password)

	require.NoError(t, err)
	assertSignedIn(t, world, &in, &world.Student)
	assertNoTriesUsed(t, world)
	assert.False(t, world.Passwords.WorkedInside, "a password is compared outside any transaction")
	assert.False(t, world.Attempts.TakenInside)
}

func TestAnUnknownAddressAnswersLikeAWrongPassword(t *testing.T) {
	t.Parallel()

	for name, email := range map[string]string{"known": address, "unknown": "nobody@example.com"} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()

			world := fakes.NewWorld()

			_, err := signIn(world, email, wrong)

			assertRefused(t, err, refusal.ErrWrongPassword)
			assert.Equal(t, 1, world.Passwords.Compared, "the same work")
			assertUsed(t, world, email, 1, 1, 1)
			assert.Empty(t, world.Database.State.Sessions)
		})
	}
}

func TestSigningInRefusesWhatIsNotAnAddressOrAPassword(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()

	_, err := signIn(world, " ", "")
	assertFields(t, err,
		refusal.Field{Field: "email", Rule: refusal.RuleRequired},
		refusal.Field{Field: "password", Rule: refusal.RuleRequired})

	_, err = signIn(world, "nonsense", string(make([]byte, 4*identity.LongestPassword+1)))
	assertFields(t, err,
		refusal.Field{Field: "email", Rule: refusal.RuleEmail},
		refusal.Field{Field: "password", Rule: refusal.RuleTooLong})

	assert.Zero(t, world.Passwords.Compared)
	assert.Empty(t, world.Attempts.Failures)
}

func TestSuspendedIsSaidOnlyAfterTheRightPassword(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	suspend(world, &world.Student)

	_, err := signIn(world, address, wrong)
	assertRefused(t, err, refusal.ErrWrongPassword)

	_, err = signIn(world, address, fakes.Password)
	assertRefused(t, err, refusal.ErrSuspended)
	assert.Empty(t, world.Database.State.Sessions)
	assertUsed(t, world, address, 1, 1, 1)
}

func TestSomebodyWithoutAPasswordCannotSignInWithOne(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	delete(world.Database.State.Passwords, world.Student.ID)

	_, err := signIn(world, address, fakes.Password)

	assertRefused(t, err, refusal.ErrWrongPassword)
}

func TestAPasswordChangedWhileItWasComparedLetsNobodyIn(t *testing.T) {
	t.Parallel()

	for name, meanwhile := range map[string]func(*fakes.World){
		"changed": func(w *fakes.World) { w.SetPassword(&w.Student, newPassword) },
		"removed": func(w *fakes.World) { delete(w.Database.State.People, w.Student.ID) },
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()

			world := fakes.NewWorld()
			world.Passwords.Meanwhile = func() { meanwhile(world) }

			_, err := signIn(world, address, fakes.Password)

			assertRefused(t, err, refusal.ErrWrongPassword)
			assert.Empty(t, world.Database.State.Sessions)
		})
	}
}

// fill leaves no try in one of the counts.
func fill(world *fakes.World, kind identity.GuessedCode, key string) {
	world.Attempts.Failures[fakes.Guesser{Kind: kind, Key: key}] = kind.Tries()
}

func TestEachOfTheThreeCountsStopsAndGivesBackTheOthers(t *testing.T) {
	t.Parallel()

	for name, test := range map[string]struct {
		kind identity.GuessedCode
		key  string
		used [3]int
	}{
		"one address from one caller": {
			identity.PasswordPairGuess, caller + "\n" + address,
			[3]int{identity.PasswordPairGuess.Tries(), 0, 0},
		},
		"one address from everywhere": {
			identity.PasswordAccountGuess, address, [3]int{0, identity.PasswordAccountGuess.Tries(), 0},
		},
		"one caller": {identity.PasswordCallerGuess, caller, [3]int{0, 0, identity.PasswordCallerGuess.Tries()}},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()

			world := fakes.NewWorld()
			fill(world, test.kind, test.key)

			_, err := signIn(world, address, fakes.Password)

			var refused refusal.WaitError
			require.ErrorAs(t, err, &refused)
			assert.Equal(t, fakes.TryWait, refused.RetryAfter)
			assert.Zero(t, world.Passwords.Compared)
			assertUsed(t, world, address, test.used[0], test.used[1], test.used[2])
		})
	}
}

func TestOneCallersGuessesLeaveTheOwnerOfTheAddressIn(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()

	for range identity.PasswordPairGuess.Tries() {
		_, err := signIn(world, address, wrong)
		assertRefused(t, err, refusal.ErrWrongPassword)
	}

	_, err := signIn(world, address, fakes.Password)
	assertRefused(t, err, refusal.ErrTooManyRequests)

	_, err = signInFrom(world, "198.51.100.1", address, fakes.Password)
	require.NoError(t, err)
}

func TestABusyServerCostsNoTry(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	world.Passwords.Fail = ports.ErrBusy

	_, accepted := accept(world, personalInvite(world, "maya@example.com"), "Maya", "UTC")
	_, signedIn := signIn(world, address, fakes.Password)

	for name, err := range map[string]error{
		"sign in": signedIn,
		"change":  change(world, &world.Student, fakes.Password, newPassword),
		"delete":  deleteAccount(world, &world.Student, fakes.Password),
		"accept":  accepted,
	} {
		var refused refusal.WaitError
		require.ErrorAs(t, err, &refused, name)
		assert.GreaterOrEqual(t, refused.RetryAfter, 3*time.Second, name)
		assert.LessOrEqual(t, refused.RetryAfter, 15*time.Second, name)
	}

	assertNoTriesUsed(t, world)
	assert.Len(t, world.Database.State.People, 2)
}

func TestNoPasswordIsComparedWhenTriesCannotBeCounted(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	world.Attempts.Fail = assert.AnError

	_, err := signIn(world, address, fakes.Password)

	require.ErrorIs(t, err, assert.AnError)
	assert.Zero(t, world.Passwords.Compared)
}

func TestChangingThePasswordEndsEveryOtherWayIn(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	link := signInLink(world, &world.Student)
	other := world.SignIn(&world.Student)

	require.NoError(t, change(world, &world.Student, fakes.Password, newPassword))

	assert.True(t, opens(t, world, &world.Student, newPassword))
	assert.NotContains(t, world.Database.State.Sessions, world.Secrets.Hash(other))
	_, err := accept(world, link, "", "")
	require.Error(t, err)
	require.NoError(
		t,
		change(world, &world.Student, newPassword, fakes.Password),
		"the session it was changed from stays",
	)
	assert.False(t, world.Passwords.WorkedInside)
	assertNoTriesUsed(t, world)
	assert.Contains(t, world.Authorizer.Asked, fakes.Question{
		Action: access.ActionChangeOwnAccount, On: access.Account{PersonID: world.Student.ID},
	})
}

func TestChangingThePasswordRefuses(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	before := passwordOf(world, &world.Student)

	assertFields(t, change(world, &world.Student, "", "short"),
		refusal.Field{Field: "currentPassword", Rule: refusal.RuleRequired},
		refusal.Field{Field: "newPassword", Rule: refusal.RuleTooFew})
	assertFields(t, change(world, &world.Student, fakes.Password, address),
		refusal.Field{Field: "newPassword", Rule: refusal.RuleOwnAddress})
	assertFields(t, change(world, &world.Student, fakes.Password, "password123"),
		refusal.Field{Field: "newPassword", Rule: refusal.RuleCommon})
	assert.Zero(t, world.Passwords.Compared)

	assertRefused(t, change(world, &world.Student, wrong, newPassword), refusal.ErrWrongPassword)
	assertUsed(t, world, address, 1, 1, 1)
	assert.Zero(t, world.Passwords.Hashed)

	world.Authorizer.Denied[access.ActionChangeOwnAccount] = true
	assertRefused(t, change(world, &world.Student, fakes.Password, newPassword), refusal.ErrNotAllowed)
	assert.Equal(t, before, passwordOf(world, &world.Student))
}

func TestAPasswordChangedTwiceAtOnceKeepsTheFirst(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	world.Passwords.Meanwhile = func() { world.SetPassword(&world.Student, "first-to-arrive") }

	err := change(world, &world.Student, fakes.Password, newPassword)

	assertRefused(t, err, refusal.ErrWrongPassword)
	assert.True(t, opens(t, world, &world.Student, "first-to-arrive"))
}

// Those who were turned away together must not all come back together.
func TestTheWaitOfABusyServerIsPickedAtRandom(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	world.Passwords.Fail = ports.ErrBusy
	waits := map[time.Duration]bool{}

	for range 200 {
		_, err := signIn(world, address, fakes.Password)

		var refused refusal.WaitError
		require.ErrorAs(t, err, &refused)
		require.Zero(t, refused.RetryAfter%time.Second, "whole seconds")

		waits[refused.RetryAfter] = true
	}

	assert.Greater(t, len(waits), 5)
}

// Turns go round the callers' networks, so each piece of slow work has to say whose it is.
func TestPasswordWorkIsDoneInTheNameOfTheCaller(t *testing.T) {
	t.Parallel()

	for name, test := range map[string]struct {
		act    func(*fakes.World) error
		pieces int
	}{
		"sign in": {func(w *fakes.World) error {
			_, err := signIn(w, address, fakes.Password)

			return err
		}, 1},
		"change": {func(w *fakes.World) error { return change(w, &w.Student, fakes.Password, newPassword) }, 2},
		"delete": {func(w *fakes.World) error { return deleteAccount(w, &w.Student, fakes.Password) }, 1},
		"a personal invite": {func(w *fakes.World) error {
			_, err := accept(w, personalInvite(w, "maya@example.com"), "Maya", "UTC")

			return err
		}, 1},
		"a sign-in link": {func(w *fakes.World) error {
			_, err := accept(w, signInLink(w, &w.Student), "", "")

			return err
		}, 1},
		"a class link, new": {func(w *fakes.World) error {
			_, err := join(w, classLink(w), "new@example.com", newPassword)

			return err
		}, 1},
		"a class link, member": {func(w *fakes.World) error {
			_, err := join(w, classLink(w), address, fakes.Password)

			return err
		}, 1},
		"the owner code": {func(w *fakes.World) error {
			_, err := asOwner(w, w.Secrets.OwnerCode, "", "", "")

			return err
		}, 1},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()

			world := fakes.NewWorld()

			require.NoError(t, test.act(world))
			assert.Equal(t, slices.Repeat([]string{caller}, test.pieces), world.Passwords.Callers)
		})
	}
}
