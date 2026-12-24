package invites_test

import (
	"context"
	"testing"
	"uuid"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/app/fakes"
	"github.com/SamPariat/course-flow/apps/api/internal/app/invites"
	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

func signInFor(world *fakes.World, viewer *identity.Person, id uuid.UUID) (invites.SignInLink, error) {
	useCase := invites.NewCreateSignInLink(world.Database, world.Authorizer, world.Secrets, world.Clock,
		fakes.Origin)

	return useCase.Execute(context.Background(),
		invites.CreateSignInLinkInput{Viewer: fakes.Viewer(viewer), PersonID: id})
}

// The request passed the session check before the owner signed out everywhere.
func TestASignedOutBrowserMakesNoLink(t *testing.T) {
	t.Parallel()

	for name, ask := range map[string]func(world *fakes.World) error{
		"a sign-in link for somebody else": func(world *fakes.World) error {
			_, err := signInFor(world, &world.Owner, world.Student.ID)

			return err
		},
		"a sign-in link for oneself": func(world *fakes.World) error {
			_, err := signInFor(world, &world.Owner, world.Owner.ID)

			return err
		},
		"a personal invite": func(world *fakes.World) error {
			_, err := invite(world, invites.Invitee{Email: world.Owner.Email.Reveal()})

			return err
		},
		"a class link": func(world *fakes.World) error {
			_, err := classLink(world, &world.Owner, &invites.CreateClassLinkInput{
				Label: "Batch", MaxUses: 1, ValidDays: 1,
			})

			return err
		},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()

			world := fakes.NewWorld()
			require.NoError(t, world.Database.As(t.Context(), fakes.Viewer(&world.Owner),
				func(ctx context.Context, store ports.AppStore) error {
					return store.EndSessions(ctx, world.Owner.ID)
				}))

			err := ask(world)

			assertRefused(t, err, refusal.ErrSignedOut)
			assert.Empty(t, world.Database.State.Invites)
		})
	}
}
