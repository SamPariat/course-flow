package signin_test

import (
	"context"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/app/fakes"
	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
	"github.com/SamPariat/course-flow/apps/api/internal/app/signin"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
)

func createCode(world *fakes.World, person *identity.Person) (signin.NewDeviceCode, error) {
	useCase := signin.NewCreateDeviceLink(world.Database, world.Authorizer, world.Secrets, world.Clock)

	return useCase.Execute(context.Background(), signin.CreateDeviceLinkInput{Viewer: fakes.Viewer(person)})
}

func redeem(world *fakes.World, code string) (signin.SignedIn, error) {
	useCase := signin.NewRedeemDeviceLink(world.Database, world.Secrets, world.Attempts, world.Clock)

	return useCase.Execute(context.Background(), signin.RedeemDeviceLinkInput{Code: code, Caller: caller})
}

func TestADeviceCodeBringsAnotherDeviceInOnce(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()

	made, err := createCode(world, &world.Student)
	require.NoError(t, err)
	assert.Regexp(t, `^[A-Z0-9]{4}-[A-Z0-9]{4}$`, made.Code.Reveal())
	assert.Equal(t, world.Now.Add(5*time.Minute), made.ExpiresAt)
	assert.Equal(t, []fakes.Question{{
		Action: access.ActionChangeOwnAccount, On: access.Account{PersonID: world.Student.ID},
	}}, world.Authorizer.Asked)

	in, err := redeem(world, made.Code.Reveal())
	require.NoError(t, err)
	assertSignedIn(t, world, &in, &world.Student)

	_, err = redeem(world, made.Code.Reveal())
	assertRefused(t, err, refusal.ErrLinkUnknown)
}

func TestCreateDeviceLinkAsksFirst(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	world.Authorizer.Denied[access.ActionChangeOwnAccount] = true

	_, err := createCode(world, &world.Student)

	assertRefused(t, err, refusal.ErrNotAllowed)
	assert.Empty(t, world.Database.State.Devices)
}

func TestOnlyWrongCodesCostATry(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	made, err := createCode(world, &world.Student)
	require.NoError(t, err)

	for range identity.DeviceCodeGuess.Tries() - 1 {
		_, err = redeem(world, "ZZZZ-ZZZZ")
		assertRefused(t, err, refusal.ErrLinkUnknown)
	}

	_, err = redeem(world, made.Code.Reveal())
	require.NoError(t, err)
	assert.Equal(t, identity.DeviceCodeGuess.Tries()-1, world.Attempts.Failures[deviceGuesser()])

	_, err = redeem(world, "ZZZZ-ZZZZ")
	assertRefused(t, err, refusal.ErrLinkUnknown)

	_, err = redeem(world, "ZZZZ-ZZZZ")

	var refused refusal.WaitError
	require.ErrorAs(t, err, &refused)
	assert.Equal(t, fakes.TryWait, refused.RetryAfter)
}

func TestNobodyGetsInWhenTriesCannotBeCounted(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	made, err := createCode(world, &world.Student)
	require.NoError(t, err)

	world.Attempts.Fail = assert.AnError
	_, err = redeem(world, made.Code.Reveal())

	require.ErrorIs(t, err, assert.AnError)
	assert.Empty(t, world.Database.State.Sessions)
}

func TestRedeemingRefusesWrongOldAndSuspended(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	made, err := createCode(world, &world.Student)
	require.NoError(t, err)

	_, err = redeem(world, "ZZZZ-ZZZZ")
	assertRefused(t, err, refusal.ErrLinkUnknown)
	assert.Equal(t, 1, world.Attempts.Failures[deviceGuesser()])
	assert.False(t, world.Attempts.TakenInside)

	_, err = redeem(world, "short")
	assertRefused(t, err, refusal.ErrInvalidInput)

	suspend(world, &world.Student)
	_, err = redeem(world, made.Code.Reveal())
	assertRefused(t, err, refusal.ErrSuspended)
	assert.Equal(t, 1, world.Attempts.Failures[deviceGuesser()], "a right code is no guess")

	blocked(world)
	_, err = redeem(world, made.Code.Reveal())
	assertRefused(t, err, refusal.ErrTooManyRequests)
	assert.Empty(t, world.Database.State.Sessions)
}

func TestAnOldDeviceCodeDoesNotWork(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	made, err := createCode(world, &world.Student)
	require.NoError(t, err)

	world.Now = made.ExpiresAt
	_, err = redeem(world, made.Code.Reveal())

	assertRefused(t, err, refusal.ErrLinkUnknown)
}

func asOwner(world *fakes.World, code, email, name, zone string) (signin.SignedIn, error) {
	return asOwnerWith(world, code, newPassword, email, name, zone)
}

func asOwnerWith(world *fakes.World, code, password, email, name, zone string) (signin.SignedIn, error) {
	useCase := signin.NewSignInAsOwner(world.Database, world.Secrets, world.Passwords, world.Attempts, world.Clock)

	return useCase.Execute(context.Background(), &signin.SignInAsOwnerInput{
		Code: identity.NewSecret(code), Password: identity.NewSecret(password), Email: email, DisplayName: name,
		TimeZone: zone, Caller: caller,
	})
}

func emptyWorld() *fakes.World {
	world := fakes.NewWorld()
	delete(world.Database.State.People, world.Owner.ID)

	return world
}

func TestTheOwnerCodeSignsTheFirstOwnerIn(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	later := world.AddPerson(3, "second@example.com", identity.RoleOwner)

	in, err := asOwner(world, world.Secrets.OwnerCode, "ignored@example.com", "", "")

	require.NoError(t, err)
	assertSignedIn(t, world, &in, &world.Owner)
	assert.NotEqual(t, later.ID, in.Session.PersonID)
	require.Len(t, world.Database.State.Audit, 1)
	assert.Equal(t, world.Owner.ID, world.Database.State.Audit[0].Actor)
	assert.Equal(t, "owner.sign_in", world.Database.State.Audit[0].Entry.Action)
}

func TestTheOwnerCodeMakesTheFirstOwner(t *testing.T) {
	t.Parallel()

	world := emptyWorld()

	_, err := asOwner(world, world.Secrets.OwnerCode, "", "Sam", "UTC")
	assertRefused(t, err, refusal.ErrOwnerDetailsNeeded)

	_, err = asOwner(world, world.Secrets.OwnerCode, "sam@example.com", "  ", "UTC")
	assertRefused(t, err, refusal.ErrOwnerDetailsNeeded)

	_, err = asOwner(world, world.Secrets.OwnerCode, "nonsense", "Sam", "Nowhere")
	assertRefused(t, err, refusal.ErrInvalidInput)
	assert.Len(t, world.Database.State.People, 1)
	assert.Empty(t, world.Database.State.Audit)

	in, err := asOwner(world, world.Secrets.OwnerCode, "sam@example.com", "Sam", "")
	require.NoError(t, err)

	owner := personByEmail(world, "sam@example.com")
	require.NotNil(t, owner)
	assert.Equal(t, identity.RoleOwner, owner.Role)
	assert.Equal(t, "UTC", owner.TimeZone)
	assertSignedIn(t, world, &in, owner)
	require.Len(t, world.Database.State.Audit, 1)
}

func TestTheOwnerCodeDoesNotTakeOverAnAccount(t *testing.T) {
	t.Parallel()

	world := emptyWorld()

	_, err := asOwner(world, world.Secrets.OwnerCode, "tara@example.com", "Sam", "UTC")

	assertRefused(t, err, refusal.ErrConflict)
	assert.Equal(t, identity.RoleStudent, world.Database.State.People[world.Student.ID].Role)
}

func TestAWrongOwnerCodeIsCounted(t *testing.T) {
	t.Parallel()

	world := emptyWorld()

	_, err := asOwner(world, "wrong", "sam@example.com", "Sam", "UTC")
	assertRefused(t, err, refusal.ErrLinkUnknown)
	assert.Equal(t, 1, world.Attempts.Failures[ownerGuesser()])
	assert.Zero(t, world.Database.Transactions)

	world.Secrets.OwnerCode = ""
	_, err = asOwner(world, "", "sam@example.com", "Sam", "UTC")
	assertRefused(t, err, refusal.ErrLinkUnknown)

	world.Secrets.OwnerCode = "owner-setup-code-1234"
	blocked(world)
	_, err = asOwner(world, world.Secrets.OwnerCode, "sam@example.com", "Sam", "UTC")
	assertRefused(t, err, refusal.ErrTooManyRequests)
	assert.Len(t, world.Database.State.People, 1)
}

func TestASuspendedOwnerIsRefused(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	suspend(world, &world.Owner)

	_, err := asOwner(world, world.Secrets.OwnerCode, "", "", "")

	assertRefused(t, err, refusal.ErrSuspended)
	assert.Empty(t, world.Database.State.Sessions)
}
