package invites_test

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/app/fakes"
	"github.com/SamPariat/course-flow/apps/api/internal/app/invites"
	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
)

func TestNamesAndLabelsThatHideTextAreRefused(t *testing.T) {
	t.Parallel()

	for _, text := range []string{"Ta\u202era", "\u200d"} {
		world := fakes.NewWorld()

		_, err := invite(world, invites.Invitee{Email: "a@example.com", DisplayName: text})
		assertFields(t, err, refusal.Field{Field: "people[0].displayName", Rule: refusal.RuleFormat})

		input := goodClassLink()
		input.Label = text
		_, err = classLink(world, &world.Owner, input)
		assertFields(t, err, refusal.Field{Field: "label", Rule: refusal.RuleFormat})
		assert.Empty(t, world.Database.State.Invites)
	}
}

// The preview has no problem of its own for this, so it drops what cannot be seen, as it does control characters.
func TestAnUploadDropsWhatHidesText(t *testing.T) {
	t.Parallel()

	file := "email,name\na@example.com,Ta\u202era\u200b\nb@example.com,\u200d\nc@example.com,می\u200cنا\n"

	rows, err := preview(fakes.NewWorld(), file)

	require.NoError(t, err)
	require.Len(t, rows, 3)
	assert.Equal(t, "Tara", rows[0].DisplayName)
	assert.Empty(t, rows[1].DisplayName)
	assert.Equal(t, "می\u200cنا", rows[2].DisplayName)

	for _, row := range rows {
		assert.Empty(t, row.Problems)
	}
}
