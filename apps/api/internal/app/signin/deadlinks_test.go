package signin_test

import (
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/app/fakes"
	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/feature"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
)

func TestAWithdrawnClassLinkLetsNoMemberBackIn(t *testing.T) {
	t.Parallel()

	for name, spoil := range map[string]func(*identity.Invite, time.Time){
		"revoked": func(invite *identity.Invite, now time.Time) { invite.RevokedAt = &now },
		"expired": func(invite *identity.Invite, now time.Time) { invite.ExpiresAt = now },
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()

			world := fakes.NewWorld()
			token := classLink(world)
			invite := world.Database.State.Invites[fakes.ID(12)]
			spoil(&invite, world.Now)
			world.Database.State.Invites[invite.ID] = invite

			_, err := look(world, token)
			assertRefused(t, err, refusal.ErrLinkExpired)

			_, err = join(world, token, address, fakes.Password)
			assertRefused(t, err, refusal.ErrLinkExpired)
			assert.Empty(t, world.Database.State.Sessions)
			assert.Zero(t, world.Passwords.Compared)
		})
	}
}

// The link is looked at again after the slow work on the password.
func TestALinkThatDiesWhileThePasswordIsWorkedOnLetsNobodyIn(t *testing.T) {
	t.Parallel()

	for name, test := range map[string]struct {
		spoil func(*fakes.World)
		want  refusal.Error
	}{
		"used up": {func(w *fakes.World) {
			invite := w.Database.State.Invites[fakes.ID(12)]
			invite.Uses = invite.MaxUses
			w.Database.State.Invites[invite.ID] = invite
		}, refusal.ErrLinkUsed},
		"removed": {
			func(w *fakes.World) { delete(w.Database.State.Invites, fakes.ID(12)) }, refusal.ErrLinkUnknown,
		},
		"switched off": {func(w *fakes.World) {
			w.Database.State.Flags[feature.OpenClassLinks] = feature.Flag{Name: feature.OpenClassLinks}
		}, refusal.ErrFeatureOff},
	} {
		for who, email := range map[string]string{"new": "new@example.com", "member": address} {
			t.Run(name+", "+who, func(t *testing.T) {
				t.Parallel()

				world := fakes.NewWorld()
				token := classLink(world)
				world.Passwords.Meanwhile = func() { test.spoil(world) }

				_, err := join(world, token, email, fakes.Password)

				assertRefused(t, err, test.want)
				assert.Len(t, world.Database.State.People, 2)
				assert.Empty(t, world.Database.State.Sessions)
				require.Empty(t, world.Database.State.People[world.Student.ID].CourseIDs)
				assertNoTriesUsed(t, world)
			})
		}
	}
}
