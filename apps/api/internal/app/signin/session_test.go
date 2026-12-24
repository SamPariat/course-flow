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

func authenticate(world *fakes.World, token identity.Secret) (signin.Authenticated, error) {
	useCase := signin.NewAuthenticateSession(world.Database, world.Secrets, world.Clock)

	return useCase.Execute(context.Background(), signin.AuthenticateInput{Token: token})
}

func TestAuthenticateSessionAnswersWhoIsAsking(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	world.Student.CourseIDs = []string{"maths"}
	world.Database.State.People[world.Student.ID] = world.Student
	token := world.SignIn(&world.Student)

	found, err := authenticate(world, token)

	require.NoError(t, err)
	assert.Equal(t, world.Student.ID, found.Viewer.ID)
	assert.Equal(t, identity.RoleStudent, found.Viewer.Role)
	assert.True(t, found.Viewer.Courses["maths"].Student)
	assert.False(t, found.Renewed)
}

func TestAuthenticateSessionRenewsAtMostHourly(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	token := world.SignIn(&world.Student)
	started := world.Now

	world.Now = started.Add(59 * time.Minute)
	found, err := authenticate(world, token)
	require.NoError(t, err)
	assert.False(t, found.Renewed)
	assert.Equal(t, started, world.Database.State.Sessions[world.Secrets.Hash(token)].LastUsedAt)

	world.Now = started.Add(time.Hour)
	found, err = authenticate(world, token)
	require.NoError(t, err)
	assert.True(t, found.Renewed)

	stored := world.Database.State.Sessions[world.Secrets.Hash(token)]
	assert.Equal(t, world.Now, stored.LastUsedAt)
	assert.Equal(t, world.Now.Add(180*24*time.Hour), stored.ExpiresAt, "it slides")
	assert.Equal(t, stored, found.Session)
}

func TestAuthenticateSessionRefusesWhatIsNotASession(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	expired := world.SignIn(&world.Owner)
	gone := world.SignIn(&world.Student)
	suspend(world, &world.Student)

	for _, token := range []identity.Secret{identity.NewSecret(""), identity.NewSecret("made-up"), gone} {
		_, err := authenticate(world, token)
		assertRefused(t, err, refusal.ErrSignedOut)
	}

	world.Now = world.Now.Add(identity.SessionLifetime)
	_, err := authenticate(world, expired)
	assertRefused(t, err, refusal.ErrSignedOut)
}

func TestSignOutEndsThatSessionOnly(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	first, second := world.SignIn(&world.Student), identity.NewSecret("other")
	world.Database.State.Sessions[world.Secrets.Hash(second)] = identity.Session{PersonID: world.Student.ID}
	useCase := signin.NewSignOut(world.Database, world.Secrets)

	require.NoError(t, useCase.Execute(t.Context(), signin.SignOutInput{Token: first}))
	assert.Len(t, world.Database.State.Sessions, 1)

	require.NoError(t, useCase.Execute(t.Context(), signin.SignOutInput{Token: first}), "twice is fine")
	require.NoError(t, useCase.Execute(t.Context(), signin.SignOutInput{Token: identity.NewSecret("")}))
}

func TestSignOutEverywhereEndsEverySessionOfTheViewer(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	world.SignIn(&world.Student)
	owner := world.SignIn(&world.Owner)
	useCase := signin.NewSignOutEverywhere(world.Database, world.Authorizer)
	viewer := fakes.Viewer(&world.Student)

	require.NoError(t, useCase.Execute(t.Context(), signin.SignOutEverywhereInput{Viewer: viewer}))

	assert.Len(t, world.Database.State.Sessions, 1)
	assert.Contains(t, world.Database.State.Sessions, world.Secrets.Hash(owner))
	assert.Equal(t, []fakes.Question{{
		Action: access.ActionChangeOwnAccount, On: access.Account{PersonID: world.Student.ID},
	}}, world.Authorizer.Asked)

	world.Authorizer.Denied[access.ActionChangeOwnAccount] = true
	err := useCase.Execute(t.Context(), signin.SignOutEverywhereInput{Viewer: fakes.Viewer(&world.Owner)})
	assertRefused(t, err, refusal.ErrNotAllowed)
	assert.Len(t, world.Database.State.Sessions, 1)
}

func deleteAccount(world *fakes.World, person *identity.Person, password string) error {
	useCase := signin.NewDeleteOwnAccount(
		world.Database, world.Database, world.Authorizer, world.Passwords, world.Attempts, world.Clock)

	return useCase.Execute(context.Background(), &signin.DeleteOwnAccountInput{
		Viewer: fakes.Viewer(person), Password: identity.NewSecret(password), Caller: caller,
	})
}

func TestDeleteOwnAccountNeedsTheOwnPassword(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()

	assertRefused(t, deleteAccount(world, &world.Student, ""), refusal.ErrInvalidInput)
	assertRefused(t, deleteAccount(world, &world.Student, "not the password"), refusal.ErrWrongPassword)
	assert.Len(t, world.Database.State.People, 2)

	require.NoError(t, deleteAccount(world, &world.Student, fakes.Password))
	assert.NotContains(t, world.Database.State.People, world.Student.ID)
	assert.NotContains(t, world.Database.State.Passwords, world.Student.ID)
	assert.Empty(t, world.Database.State.Audit, "a student's own action is not audited")
	assert.False(t, world.Passwords.WorkedInside)
}

func TestTheLastOwnerCannotDeleteTheirAccount(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()

	assertRefused(t, deleteAccount(world, &world.Owner, fakes.Password), refusal.ErrConflict)
	assert.Contains(t, world.Database.State.People, world.Owner.ID)
	assert.Empty(t, world.Database.State.Audit, "the audit line goes with the rest of the transaction")
	assertNoTriesUsed(t, world)
}

func TestDeleteOwnAccountAsksFirst(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	world.Authorizer.Fail = assert.AnError

	assertRefused(t, deleteAccount(world, &world.Student, fakes.Password), refusal.ErrNotAllowed)
	assert.Len(t, world.Database.State.People, 2)
	assert.Zero(t, world.Passwords.Compared)
}
