package signin_test

import (
	"context"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/app/fakes"
	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
	"github.com/SamPariat/course-flow/apps/api/internal/app/signin"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/feature"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
)

func look(world *fakes.World, token identity.Secret) (signin.InviteLook, error) {
	useCase := signin.NewLookAtInvite(world.Database, world.Secrets, world.Clock)

	return useCase.Execute(context.Background(), signin.LookAtInviteInput{Token: token})
}

// accept opens a personal invite or a sign-in link and chooses newPassword.
func accept(world *fakes.World, token identity.Secret, name, zone string) (signin.SignedIn, error) {
	return send(world, &signin.AcceptInviteInput{
		Token: token, Password: identity.NewSecret(newPassword), DisplayName: name, TimeZone: zone,
	})
}

// join opens a class link with an address and a password.
func join(world *fakes.World, token identity.Secret, address, password string) (signin.SignedIn, error) {
	return send(world, &signin.AcceptInviteInput{
		Token: token, Password: identity.NewSecret(password), Email: address, DisplayName: "Maya", TimeZone: "UTC",
	})
}

func send(world *fakes.World, in *signin.AcceptInviteInput) (signin.SignedIn, error) {
	useCase := signin.NewAcceptInvite(world.Database, world.Secrets, world.Passwords, world.Attempts, world.Clock)
	in.Caller = caller

	return useCase.Execute(context.Background(), in)
}

func personalInvite(world *fakes.World, address string) identity.Secret {
	invite := world.Invite(10, identity.InvitePersonal)
	invite.Email = fakes.Email(address)
	invite.DisplayName = "Maya"
	invite.CourseIDs = []string{"maths"}

	return world.AddInvite(&invite)
}

func signInLink(world *fakes.World, person *identity.Person) identity.Secret {
	invite := world.Invite(11, identity.InviteSignIn)
	invite.PersonID = &person.ID

	return world.AddInvite(&invite)
}

func classLink(world *fakes.World) identity.Secret {
	invite := world.Invite(12, identity.InviteClass)
	invite.MaxUses = 3
	invite.CourseIDs = []string{"maths"}

	return world.AddInvite(&invite)
}

func TestLookAtAPersonalInvite(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()

	found, err := look(world, personalInvite(world, "maya@example.com"))

	require.NoError(t, err)
	assert.Equal(t, identity.InvitePersonal, found.Kind)
	assert.Equal(t, "Maya", found.DisplayName)
	assert.Equal(t, "maya@example.com", found.Email.Reveal())
	assert.Zero(t, world.Database.State.Invites[fakes.ID(10)].Uses, "looking spends nothing")
}

func TestLookAtOtherLinksSaysNothingAboutPeople(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()

	for kind, token := range map[identity.InviteKind]identity.Secret{
		identity.InviteSignIn: signInLink(world, &world.Student),
		identity.InviteClass:  classLink(world),
	} {
		found, err := look(world, token)

		require.NoError(t, err)
		assert.Equal(t, signin.InviteLook{Kind: kind, DisplayName: "", Email: identity.Email{}}, found)
	}
}

func TestAClassLinkIsOffWithoutTheFlag(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	token := classLink(world)
	world.Database.State.Flags[feature.OpenClassLinks] = feature.Flag{Name: feature.OpenClassLinks, Enabled: false}

	_, err := look(world, token)
	assertRefused(t, err, refusal.ErrFeatureOff)

	_, err = join(world, token, "maya@example.com", newPassword)
	assertRefused(t, err, refusal.ErrFeatureOff)
	assert.Len(t, world.Database.State.People, 2)
	assert.Zero(t, world.Passwords.Hashed)
}

func TestADeadLinkIsRefusedAndIsNotAGuess(t *testing.T) {
	t.Parallel()

	for name, test := range map[string]struct {
		spoil func(*fakes.World, *identity.Invite)
		want  refusal.Error
	}{
		"used":    {func(_ *fakes.World, i *identity.Invite) { i.Uses = 1 }, refusal.ErrLinkUsed},
		"expired": {func(w *fakes.World, i *identity.Invite) { i.ExpiresAt = w.Now }, refusal.ErrLinkExpired},
		"revoked": {func(w *fakes.World, i *identity.Invite) { i.RevokedAt = &w.Now }, refusal.ErrLinkExpired},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()

			world := fakes.NewWorld()
			token := personalInvite(world, "maya@example.com")
			invite := world.Database.State.Invites[fakes.ID(10)]
			test.spoil(world, &invite)
			world.Database.State.Invites[invite.ID] = invite

			_, err := look(world, token)
			assertRefused(t, err, test.want)

			_, err = accept(world, token, "Maya", "UTC")
			assertRefused(t, err, test.want)

			assert.Empty(t, world.Database.State.Sessions)
			assert.Len(t, world.Database.State.People, 2)
			assert.Zero(t, world.Passwords.Hashed, "a dead link costs no slow work")
		})
	}
}

func TestWrongLinksLockNobodyOut(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	wrong := identity.NewSecret("guess")

	for range identity.DeviceCodeGuess.Tries() + 1 {
		_, err := look(world, wrong)
		assertRefused(t, err, refusal.ErrLinkUnknown)

		_, err = accept(world, wrong, "Maya", "UTC")
		assertRefused(t, err, refusal.ErrLinkUnknown)
	}

	assert.Empty(t, world.Attempts.Failures)

	blocked(world)

	_, err := accept(world, personalInvite(world, "maya@example.com"), "Maya", "UTC")
	require.NoError(t, err, "wrong codes from the same network do not stop a right link")
}

func TestAcceptingAPersonalInviteMakesAnAccount(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()

	in, err := accept(world, personalInvite(world, "maya@example.com"), "  Maya K ", "Europe/Paris")
	require.NoError(t, err)

	person := personByEmail(world, "maya@example.com")
	require.NotNil(t, person)
	assert.Equal(t, "Maya K", person.DisplayName)
	assert.Equal(t, identity.RoleStudent, person.Role)
	assert.Equal(t, identity.StatusActive, person.Status)
	assert.Equal(t, "Europe/Paris", person.TimeZone)
	assert.Equal(t, 4, person.DayEndsHour)
	assert.Equal(t, world.Now, person.JoinedAt)
	assert.Equal(t, []string{"maths"}, person.CourseIDs)
	assert.Equal(t, 1, world.Database.State.Invites[fakes.ID(10)].Uses)
	assertSignedIn(t, world, &in, person)
}

func TestAcceptingNeedsANameAndATimeZone(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	token := personalInvite(world, "maya@example.com")

	_, err := accept(world, token, " ", "Nowhere")
	assertRefused(t, err, refusal.ErrInvalidInput)

	var refused refusal.InputError
	require.ErrorAs(t, err, &refused)
	assert.Equal(t, []refusal.Field{
		{Field: "displayName", Rule: refusal.RuleRequired},
		{Field: "timeZone", Rule: refusal.RuleTimeZone},
	}, refused.Fields)
	assert.Zero(t, world.Database.State.Invites[fakes.ID(10)].Uses)
}

func TestASuspendedPersonCannotUseAnInviteOrSignInLink(t *testing.T) {
	t.Parallel()

	for name, link := range map[string]func(*fakes.World) identity.Secret{
		"invite":  func(w *fakes.World) identity.Secret { return personalInvite(w, "tara@example.com") },
		"sign-in": func(w *fakes.World) identity.Secret { return signInLink(w, &w.Student) },
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()

			world := fakes.NewWorld()
			token := link(world)
			suspend(world, &world.Student)

			_, err := accept(world, token, "Tara", "UTC")

			assertRefused(t, err, refusal.ErrSuspended)
			assert.Empty(t, world.Database.State.Sessions)
			assert.Empty(t, world.Database.State.People[world.Student.ID].CourseIDs)
			assert.True(t, opens(t, world, &world.Student, fakes.Password), "the password stays")

			for id := range world.Database.State.Invites {
				assert.Zero(t, world.Database.State.Invites[id].Uses)
			}
		})
	}
}
