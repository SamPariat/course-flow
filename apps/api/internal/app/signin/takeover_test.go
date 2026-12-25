package signin_test

import (
	"testing"
	"uuid"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/app/fakes"
	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
	"github.com/SamPariat/course-flow/apps/api/internal/app/signin"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

func uses(world *fakes.World, number byte) int {
	return world.Database.State.Invites[fakes.ID(number)].Uses
}

func TestAPersonalInviteSetsThePasswordAndConfirmsTheAddress(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()

	_, err := accept(world, personalInvite(world, "maya@example.com"), "Maya", "UTC")

	require.NoError(t, err)

	person := personByEmail(world, "maya@example.com")
	require.NotNil(t, person)
	assert.True(t, person.EmailConfirmed)
	assert.True(t, opens(t, world, person, newPassword))
	assert.False(t, world.Passwords.WorkedInside, "a password is hashed outside any transaction")
}

func TestAPersonalInviteRefusesWhatWillNotDo(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	token := personalInvite(world, "maya.kumar@example.com")

	for password, rule := range map[string]string{
		"":           refusal.RuleRequired,
		"short":      refusal.RuleTooFew,
		"courseflow": refusal.RuleCommon,
		"Maya.Kumar": refusal.RuleOwnAddress,
	} {
		_, err := send(world, &signin.AcceptInviteInput{
			Token: token, Password: identity.NewSecret(password), DisplayName: "Maya", TimeZone: "UTC",
		})
		assertFields(t, err, refusal.Field{Field: "password", Rule: rule})
	}

	assert.Zero(t, world.Passwords.Hashed)
	assert.Zero(t, uses(world, 10))
}

// The owner's invite for an address that has an account: whoever holds it is the person.
func TestAPersonalInviteTakesOverAnAccount(t *testing.T) {
	t.Parallel()

	for name, confirmed := range map[string]bool{"confirmed": true, "made with a class link": false} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()

			world := fakes.NewWorld()
			world.Student.EmailConfirmed = confirmed
			world.Database.State.People[world.Student.ID] = world.Student
			theirs := world.SignIn(&world.Student)
			code, err := createCode(world, &world.Student)
			require.NoError(t, err)

			link := signInLink(world, &world.Student)

			in, err := accept(world, personalInvite(world, address), "Tara Rao", "Europe/Paris")
			require.NoError(t, err)

			person := world.Database.State.People[world.Student.ID]
			assert.True(t, person.EmailConfirmed)
			assert.Equal(t, []string{"maths"}, person.CourseIDs)
			assert.Equal(t, 1, uses(world, 10))
			assertSignedIn(t, world, &in, &person)

			if confirmed {
				assert.Equal(t, world.Student.DisplayName, person.DisplayName)
			} else {
				assert.Equal(t, "Tara Rao", person.DisplayName)
			}

			// Nothing from before gets in.
			assert.NotContains(t, world.Database.State.Sessions, world.Secrets.Hash(theirs))
			assert.False(t, opens(t, world, &person, fakes.Password))
			_, err = redeem(world, code.Code.Reveal())
			assertRefused(t, err, refusal.ErrLinkUnknown)
			_, err = accept(world, link, "", "")
			require.Error(t, err)
			_, err = signIn(world, address, fakes.Password)
			assertRefused(t, err, refusal.ErrWrongPassword)
		})
	}
}

// The impostor is signing in while the real person takes the account over.
func TestSigningInWhileAnAccountIsTakenOverFails(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	token := personalInvite(world, address)
	world.Passwords.Meanwhile = func() {
		_, err := accept(world, token, "Tara", "UTC")
		require.NoError(t, err)
	}

	_, err := signIn(world, address, fakes.Password)

	assertRefused(t, err, refusal.ErrWrongPassword)
	assert.Len(t, world.Database.State.Sessions, 1)
}

func TestASignInLinkSetsANewPasswordOnce(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	world.Student.EmailConfirmed = false
	world.Database.State.People[world.Student.ID] = world.Student
	old := world.SignIn(&world.Student)
	token := signInLink(world, &world.Student)

	_, err := accept(world, token, "", "")
	require.NoError(t, err)

	person := world.Database.State.People[world.Student.ID]
	assert.False(t, person.EmailConfirmed, "the link does not confirm the address")
	assert.Equal(t, world.Student.DisplayName, person.DisplayName)
	assert.True(t, opens(t, world, &person, newPassword))
	assert.NotContains(t, world.Database.State.Sessions, world.Secrets.Hash(old))
	assert.Len(t, world.Database.State.Sessions, 1)

	_, err = accept(world, token, "", "")
	assertRefused(t, err, refusal.ErrLinkUsed)
}

func TestASignInLinkRefusesTheOwnAddressAsPassword(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()

	_, err := send(world, &signin.AcceptInviteInput{
		Token: signInLink(world, &world.Student), Password: identity.NewSecret(address),
	})

	assertFields(t, err, refusal.Field{Field: "password", Rule: refusal.RuleOwnAddress})
}

func TestAClassLinkLetsANewAddressInUnconfirmed(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	token := classLink(world)
	invite := personalInvite(world, "new@college.example")

	in, err := join(world, token, " New@College.example", newPassword)
	require.NoError(t, err)

	person := personByEmail(world, "new@college.example")
	require.NotNil(t, person)
	assert.False(t, person.EmailConfirmed)
	assert.Equal(t, "Maya", person.DisplayName)
	assert.Equal(t, []string{"maths"}, person.CourseIDs)
	assert.Equal(t, 1, uses(world, 12))
	assertSignedIn(t, world, &in, person)
	assert.Empty(t, world.Attempts.Failures, "there is no password to guess")

	// The owner's invite for the address still works: it is for whoever really has it.
	_, err = accept(world, invite, "Real", "UTC")
	require.NoError(t, err)
}

func TestAClassLinkNeedsAnAddressANameAndAPassword(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()

	_, err := send(world, &signin.AcceptInviteInput{Token: classLink(world)})

	assertFields(t, err,
		refusal.Field{Field: "displayName", Rule: refusal.RuleRequired},
		refusal.Field{Field: "email", Rule: refusal.RuleRequired},
		refusal.Field{Field: "password", Rule: refusal.RuleRequired},
		refusal.Field{Field: "timeZone", Rule: refusal.RuleTimeZone})
}

func TestAClassLinkWithAKnownAddressNeedsItsPassword(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	token := classLink(world)
	before := passwordOf(world, &world.Student)
	old := world.SignIn(&world.Student)

	_, err := join(world, token, address, wrong)
	assertRefused(t, err, refusal.ErrWrongPassword)
	assertUsed(t, world, address, 1, 1, 1)
	assert.Zero(t, uses(world, 12))
	assert.Empty(t, world.Database.State.People[world.Student.ID].CourseIDs)

	in, err := join(world, token, address, fakes.Password)
	require.NoError(t, err)
	assertSignedIn(t, world, &in, &world.Student)
	assertUsed(t, world, address, 1, 1, 1)

	person := world.Database.State.People[world.Student.ID]
	assert.Equal(t, []string{"maths"}, person.CourseIDs)
	assert.Equal(t, world.Student.DisplayName, person.DisplayName, "nothing else changes")
	assert.Equal(t, before, passwordOf(world, &person))
	assert.Contains(t, world.Database.State.Sessions, world.Secrets.Hash(old))
	assert.Equal(t, 1, uses(world, 12))

	// With all its courses already, no further use is taken.
	_, err = join(world, token, address, fakes.Password)
	require.NoError(t, err)
	assert.Equal(t, 1, uses(world, 12))
	assert.False(t, world.Passwords.WorkedInside)
}

// Otherwise the refused fields would say which addresses have accounts, with no try counted and no use spent.
func TestAClassLinkRefusesTheSameFieldsForAKnownAndAnUnknownAddress(t *testing.T) {
	t.Parallel()

	for password, rule := range map[string]string{
		"x":           refusal.RuleTooFew,
		"password123": refusal.RuleCommon,
		"its own":     refusal.RuleOwnAddress,
	} {
		for who, email := range map[string]string{
			"known": "owner@example.com", "unknown": "nobody.here@example.com",
		} {
			t.Run(who+" "+rule, func(t *testing.T) {
				t.Parallel()

				world := fakes.NewWorld()
				typed := password

				if typed == "its own" {
					typed = email
				}

				_, err := send(world, &signin.AcceptInviteInput{
					Token: classLink(world), Email: email, Password: identity.NewSecret(typed), DisplayName: "Maya",
					TimeZone: "Nowhere",
				})

				assertFields(t, err,
					refusal.Field{Field: "password", Rule: rule},
					refusal.Field{Field: "timeZone", Rule: refusal.RuleTimeZone})
				assert.Empty(t, world.Attempts.Failures)
				assert.Zero(t, world.Passwords.Compared)
				assert.Zero(t, uses(world, 12))
			})
		}
	}
}

func TestASuspendedMemberIsToldOnlyAfterTheRightPassword(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	token := classLink(world)
	suspend(world, &world.Student)

	_, err := join(world, token, address, wrong)
	assertRefused(t, err, refusal.ErrWrongPassword)

	_, err = join(world, token, address, fakes.Password)
	assertRefused(t, err, refusal.ErrSuspended)
	assert.Zero(t, uses(world, 12))
}

func TestAUsedUpClassLinkTakesNobodyMembersIncluded(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	world.Student.CourseIDs = []string{"maths"}
	world.Database.State.People[world.Student.ID] = world.Student
	token := classLink(world)
	invite := world.Database.State.Invites[fakes.ID(12)]
	invite.Uses = invite.MaxUses
	world.Database.State.Invites[invite.ID] = invite

	_, err := look(world, token)
	assertRefused(t, err, refusal.ErrLinkUsed)

	_, err = join(world, token, address, fakes.Password)
	assertRefused(t, err, refusal.ErrLinkUsed)
	assert.Empty(t, world.Database.State.Sessions)
}

// madeByAnother is the account that another request made with the same address a moment earlier.
func madeByAnother(world *fakes.World, password string) {
	other := world.Student
	other.ID, other.Email, other.EmailConfirmed = uuid.New(), fakes.Email("new@college.example"), false
	world.Database.Faults["CreatePerson"] = fakes.Fault{
		Err: ports.ErrConflict,
		Meanwhile: func(state *fakes.State) {
			state.People[other.ID] = other
			state.Passwords[other.ID] = fakes.HashOf(password, 99)
		},
	}
}

func TestTwoJoiningWithOneAddressAtOnce(t *testing.T) {
	t.Parallel()

	t.Run("the same password, as from two presses", func(t *testing.T) {
		t.Parallel()

		world := fakes.NewWorld()
		token := classLink(world)
		madeByAnother(world, newPassword)

		in, err := join(world, token, "new@college.example", newPassword)

		require.NoError(t, err)

		made := personByEmail(world, "new@college.example")
		require.NotNil(t, made)
		assertSignedIn(t, world, &in, made)
	})

	t.Run("another password", func(t *testing.T) {
		t.Parallel()

		world := fakes.NewWorld()
		token := classLink(world)
		madeByAnother(world, "somebody-elses-choice")

		_, err := join(world, token, "new@college.example", newPassword)

		assertRefused(t, err, refusal.ErrWrongPassword)
		assert.Empty(t, world.Database.State.Sessions)
	})
}

// The other use of the link committed while this one was hashing.
func TestOfTwoUsesOfAPersonalLinkOneHearsThatItIsUsed(t *testing.T) {
	t.Parallel()

	for name, email := range map[string]string{"a new address": "maya@example.com", "an account": address} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()

			world := fakes.NewWorld()
			token := personalInvite(world, email)
			world.Passwords.Meanwhile = func() {
				_, err := accept(world, token, "First", "UTC")
				require.NoError(t, err)
			}

			_, err := accept(world, token, "Second", "UTC")

			assertRefused(t, err, refusal.ErrLinkUsed)
			assert.Len(t, world.Database.State.Sessions, 1)
		})
	}
}

func TestAnAccountRemovedWhileItsPasswordWasComparedIsNotAMember(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	token := classLink(world)
	world.Passwords.Meanwhile = func() { delete(world.Database.State.People, world.Student.ID) }

	// Looked at again, the address has no account, so it makes one.
	_, err := join(world, token, address, fakes.Password)

	require.NoError(t, err)

	made := personByEmail(world, address)
	require.NotNil(t, made)
	assert.False(t, made.EmailConfirmed)
	assertNoTriesUsed(t, world)
}

func TestTheOwnerCodeSetsANewPassword(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	old := world.SignIn(&world.Owner)
	link := signInLink(world, &world.Owner)

	_, err := asOwner(world, world.Secrets.OwnerCode, "", "", "")

	require.NoError(t, err)
	assert.True(t, opens(t, world, &world.Owner, newPassword))
	assert.NotContains(t, world.Database.State.Sessions, world.Secrets.Hash(old))
	_, err = accept(world, link, "", "")
	require.Error(t, err)
	assert.False(t, world.Passwords.WorkedInside)
}

func TestTheOwnerCodeNeedsAPasswordThatWillDo(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()

	_, err := asOwnerWith(world, world.Secrets.OwnerCode, "owner@example.com", "", "", "")
	assertFields(t, err, refusal.Field{Field: "password", Rule: refusal.RuleOwnAddress})

	_, err = asOwnerWith(emptyWorld(), world.Secrets.OwnerCode, "", "sam@example.com", "Sam", "UTC")
	assertFields(t, err, refusal.Field{Field: "password", Rule: refusal.RuleRequired})

	assert.Zero(t, world.Passwords.Hashed)
	assert.Zero(t, world.Attempts.Failures[ownerGuesser()], "the code was right")
	assert.Empty(t, world.Database.State.Audit)
}
