package signin_test

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/app/fakes"
	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
)

func TestANameThatHidesTextIsRefused(t *testing.T) {
	t.Parallel()

	for _, name := range []string{"Ta\u202era", "\u200b\u200d"} {
		world := fakes.NewWorld()

		_, err := accept(world, personalInvite(world, "maya@example.com"), name, "UTC")

		assertFields(t, err, refusal.Field{Field: "displayName", Rule: refusal.RuleFormat})
		assert.Len(t, world.Database.State.People, 2)
	}

	world := fakes.NewWorld()

	_, err := accept(world, personalInvite(world, "maya@example.com"), "می\u200cنا", "UTC")

	require.NoError(t, err)

	person := personByEmail(world, "maya@example.com")
	require.NotNil(t, person)
	assert.Equal(t, "می\u200cنا", person.DisplayName)
}
