package invites_test

import (
	"context"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/app/fakes"
	"github.com/SamPariat/course-flow/apps/api/internal/app/invites"
	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/feature"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
)

func assertRefused(t *testing.T, err error, want refusal.Error) {
	t.Helper()

	code, ok := refusal.CodeOf(err)
	require.True(t, ok, "not a refusal: %v", err)
	assert.Equal(t, want, code)
}

func assertFields(t *testing.T, err error, want ...refusal.Field) {
	t.Helper()

	var refused refusal.InputError
	require.ErrorAs(t, err, &refused)
	assert.Equal(t, want, refused.Fields)
}

// assertOpens checks that the link's token is the one whose hash was saved for the invite.
func assertOpens(t *testing.T, world *fakes.World, url identity.Secret, id uuid.UUID) {
	t.Helper()

	token, found := strings.CutPrefix(url.Reveal(), fakes.Origin+"/join#")
	require.True(t, found)
	assert.Equal(t, id, world.Database.State.Links[world.Secrets.Hash(identity.NewSecret(token))])
}

func invite(world *fakes.World, who ...invites.Invitee) ([]invites.NewInvite, error) {
	useCase := invites.NewInvitePeople(world.Database, world.Authorizer, world.Secrets, world.Clock, fakes.Origin)

	return useCase.Execute(context.Background(),
		&invites.InvitePeopleInput{Viewer: fakes.Viewer(&world.Owner), People: who})
}

func TestInvitePeopleMakesOneLinkEach(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()

	made, err := invite(world,
		invites.Invitee{Email: " Maya@Example.com", DisplayName: " Maya ", CourseIDs: []string{"maths", "maths"}},
		invites.Invitee{Email: "mina@example.com"})

	require.NoError(t, err)
	require.Len(t, made, 2)

	first := made[0].Invite
	assert.Equal(t, identity.InvitePersonal, first.Kind)
	assert.Equal(t, "maya@example.com", first.Email.Reveal())
	assert.Equal(t, "Maya", first.DisplayName)
	assert.Equal(t, []string{"maths"}, first.CourseIDs)
	assert.Equal(t, 1, first.MaxUses)
	assert.Equal(t, world.Now.Add(14*24*time.Hour), first.ExpiresAt)
	assertOpens(t, world, made[0].URL, first.ID)
	assertOpens(t, world, made[1].URL, made[1].Invite.ID)

	require.Len(t, world.Database.State.Audit, 2)
	assert.Equal(t, "invite.create", world.Database.State.Audit[0].Entry.Action)
	assert.Equal(t, first.ID.String(), world.Database.State.Audit[0].Entry.Target)

	again, err := invite(world, invites.Invitee{Email: "maya@example.com"})
	require.NoError(t, err)
	require.Len(t, again, 1)
	assert.NotEqual(t, made[0].URL, again[0].URL)

	old := world.Database.State.Invites[first.ID]
	assert.Equal(t, identity.InviteRevoked, old.State(world.Now), "the old link stops working")
}

func TestInvitePeopleIsAllOrNone(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()

	_, err := invite(world,
		invites.Invitee{Email: "fine@example.com"},
		invites.Invitee{Email: "wrong", DisplayName: strings.Repeat("a", 41), CourseIDs: []string{"art"}},
		invites.Invitee{Email: "FINE@example.com"},
		invites.Invitee{Email: ""})

	assertFields(t, err,
		refusal.Field{Field: "people[1].email", Rule: refusal.RuleEmail},
		refusal.Field{Field: "people[1].displayName", Rule: refusal.RuleTooLong},
		refusal.Field{Field: "people[1].courseIds", Rule: refusal.RuleUnknown},
		refusal.Field{Field: "people[2].email", Rule: refusal.RuleTwice},
		refusal.Field{Field: "people[3].email", Rule: refusal.RuleRequired})
	assert.NotContains(t, err.Error(), "example.com")
	assert.Empty(t, world.Database.State.Invites)
	assert.Empty(t, world.Database.State.Audit)
}

func TestInvitePeopleTakesFromOneToFiveHundred(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()

	_, err := invite(world)
	assertFields(t, err, refusal.Field{Field: "people", Rule: refusal.RuleRequired})

	many := make([]invites.Invitee, 501)
	_, err = invite(world, many...)
	assertFields(t, err, refusal.Field{Field: "people", Rule: refusal.RuleTooLong})
}

func classLink(
	world *fakes.World,
	viewer *identity.Person,
	in *invites.CreateClassLinkInput,
) (invites.NewInvite, error) {
	useCase := invites.NewCreateClassLink(world.Database, world.Authorizer, world.Secrets, world.Clock,
		fakes.Origin)
	in.Viewer = fakes.Viewer(viewer)

	return useCase.Execute(context.Background(), in)
}

func goodClassLink() *invites.CreateClassLinkInput {
	return &invites.CreateClassLinkInput{Label: " Section B ", MaxUses: 500, ValidDays: 90, CourseIDs: []string{"se"}}
}

func TestCreateClassLink(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()

	made, err := classLink(world, &world.Owner, goodClassLink())

	require.NoError(t, err)
	assert.Equal(t, identity.InviteClass, made.Invite.Kind)
	assert.Equal(t, "Section B", made.Invite.Label)
	assert.Equal(t, 500, made.Invite.MaxUses)
	assert.Equal(t, world.Now.Add(90*24*time.Hour), made.Invite.ExpiresAt)
	assertOpens(t, world, made.URL, made.Invite.ID)
	require.Len(t, world.Database.State.Audit, 1)
	assert.Equal(t, "invite.create_class", world.Database.State.Audit[0].Entry.Action)
}

func TestCreateClassLinkRefuses(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()

	_, err := classLink(world, &world.Student, goodClassLink())
	assertRefused(t, err, refusal.ErrNotAllowed)

	_, err = classLink(world, &world.Owner,
		&invites.CreateClassLinkInput{Label: " ", MaxUses: 501, ValidDays: 0, CourseIDs: []string{"art"}})
	assertFields(t, err,
		refusal.Field{Field: "label", Rule: refusal.RuleRequired},
		refusal.Field{Field: "maxUses", Rule: refusal.RuleTooLong},
		refusal.Field{Field: "validDays", Rule: refusal.RuleTooFew},
		refusal.Field{Field: "courseIds", Rule: refusal.RuleUnknown})

	world.Database.State.Flags[feature.OpenClassLinks] = feature.Flag{Name: feature.OpenClassLinks}
	_, err = classLink(world, &world.Owner, goodClassLink())
	assertRefused(t, err, refusal.ErrFeatureOff)

	assert.Empty(t, world.Database.State.Invites)
}

func TestListInvitesPutsOpenOnesFirstThenNewest(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	add := func(number byte, age time.Duration, uses int) {
		made := world.Invite(number, identity.InvitePersonal)
		made.CreatedAt = world.Now.Add(-age)
		made.Uses = uses
		world.AddInvite(&made)
	}
	add(20, time.Hour, 1)
	add(21, 3*time.Hour, 0)
	add(22, 2*time.Hour, 0)
	add(23, time.Minute, 1)

	listed, err := invites.NewListInvites(world.Database, world.Authorizer, world.Clock).
		Execute(t.Context(), invites.ListInvitesInput{Viewer: fakes.Viewer(&world.Owner)})

	require.NoError(t, err)
	require.Len(t, listed, 4)

	order := make([]uuid.UUID, 0, len(listed))
	for index := range listed {
		order = append(order, listed[index].Invite.ID)
	}

	assert.Equal(t, []uuid.UUID{fakes.ID(22), fakes.ID(21), fakes.ID(23), fakes.ID(20)}, order)
	assert.Equal(t, identity.InviteOpen, listed[0].State)
	assert.Equal(t, identity.InviteUsed, listed[3].State)

	_, err = invites.NewListInvites(world.Database, world.Authorizer, world.Clock).
		Execute(t.Context(), invites.ListInvitesInput{Viewer: fakes.Viewer(&world.Student)})
	assertRefused(t, err, refusal.ErrNotAllowed)
}

func TestRevokeInvite(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	stored := world.Invite(20, identity.InvitePersonal)
	world.AddInvite(&stored)
	useCase := invites.NewRevokeInvite(world.Database, world.Authorizer, world.Clock)

	_, err := useCase.Execute(t.Context(),
		invites.RevokeInviteInput{Viewer: fakes.Viewer(&world.Student), ID: fakes.ID(20)})
	assertRefused(t, err, refusal.ErrNotAllowed)

	revoked, err := useCase.Execute(t.Context(),
		invites.RevokeInviteInput{Viewer: fakes.Viewer(&world.Owner), ID: fakes.ID(20)})
	require.NoError(t, err)
	assert.Equal(t, identity.InviteRevoked, revoked.State)
	require.Len(t, world.Database.State.Audit, 1)
	assert.Equal(t, "invite.revoke", world.Database.State.Audit[0].Entry.Action)

	_, err = useCase.Execute(t.Context(),
		invites.RevokeInviteInput{Viewer: fakes.Viewer(&world.Owner), ID: uuid.New()})
	assertRefused(t, err, refusal.ErrNotFound)
}

func TestCreateSignInLink(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	useCase := invites.NewCreateSignInLink(world.Database, world.Authorizer, world.Secrets, world.Clock,
		fakes.Origin)
	ask := func(viewer *identity.Person, id uuid.UUID) (invites.SignInLink, error) {
		return useCase.Execute(t.Context(),
			invites.CreateSignInLinkInput{Viewer: fakes.Viewer(viewer), PersonID: id})
	}

	_, err := ask(&world.Student, world.Owner.ID)
	assertRefused(t, err, refusal.ErrNotAllowed)

	_, err = ask(&world.Owner, uuid.New())
	assertRefused(t, err, refusal.ErrNotFound)
	assert.Empty(t, world.Database.State.Invites)

	link, err := ask(&world.Owner, world.Student.ID)
	require.NoError(t, err)
	assert.Equal(t, world.Now.Add(24*time.Hour), link.ExpiresAt)
	require.Len(t, world.Database.State.Invites, 1)

	for id := range world.Database.State.Invites {
		made := world.Database.State.Invites[id]
		assert.Equal(t, identity.InviteSignIn, made.Kind)
		assert.Equal(t, &world.Student.ID, made.PersonID)
		assert.Equal(t, 1, made.MaxUses)
		assertOpens(t, world, link.URL, id)
	}

	require.Len(t, world.Database.State.Audit, 1)
	assert.Equal(t, world.Student.ID.String(), world.Database.State.Audit[0].Entry.Target)
	assert.Contains(t, world.Authorizer.Asked, fakes.Question{Action: access.ActionManagePeople, On: access.App{}})
}

func TestEveryOpenInviteIsListedAndTwoHundredOthers(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()

	for number := range 251 {
		invite := world.Invite(byte(number), identity.InvitePersonal)
		// The last one is open, and older than all that are closed.
		if number < 250 {
			invite.Uses = invite.MaxUses
		} else {
			invite.CreatedAt = invite.CreatedAt.Add(-time.Hour)
		}

		world.AddInvite(&invite)
	}

	listed, err := invites.NewListInvites(world.Database, world.Authorizer, world.Clock).
		Execute(t.Context(), invites.ListInvitesInput{Viewer: fakes.Viewer(&world.Owner)})

	require.NoError(t, err)
	require.Len(t, listed, 201)
	assert.Equal(t, fakes.ID(250), listed[0].Invite.ID)
}

func TestAClassLabelHasNoControlCharacters(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()

	_, err := invites.NewCreateClassLink(world.Database, world.Authorizer, world.Secrets, world.Clock,
		fakes.Origin).Execute(t.Context(), &invites.CreateClassLinkInput{
		Viewer: fakes.Viewer(&world.Owner), Label: "Year\n2", MaxUses: 1, ValidDays: 1, CourseIDs: []string{"maths"},
	})

	var refused refusal.InputError

	require.ErrorAs(t, err, &refused)
	assert.Equal(t, []refusal.Field{{Field: "label", Rule: refusal.RuleFormat}}, refused.Fields)
	assert.Empty(t, world.Database.State.Invites)
}
