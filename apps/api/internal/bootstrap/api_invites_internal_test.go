//go:build integration

package bootstrap

import (
	"fmt"
	"slices"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// Two owners upload the same people in opposite orders at once.
func TestTwoUploadsInOppositeOrdersBothFinish(t *testing.T) {
	t.Parallel()

	story := &journey{system: newSystem(t)}
	story.ownerSignsIn(t)
	story.invite(t)

	_, err := story.admin.Exec(t.Context(), "update courseflow.users set role = 'owner' where id = $1",
		story.studentID)
	require.NoError(t, err)

	forwards := make([]any, 0, 100)
	for index := range cap(forwards) {
		forwards = append(forwards, map[string]any{"email": fmt.Sprintf("canary.%03d@example.com", index)})
	}

	backwards := slices.Clone(forwards)
	slices.Reverse(backwards)

	uploads := []struct {
		name   string
		who    *browser
		people []any
	}{{"forwards", story.owner, forwards}, {"backwards", story.student, backwards}}

	for _, upload := range uploads {
		t.Run(upload.name, func(t *testing.T) {
			t.Parallel()

			for round := range 5 {
				got := upload.who.run(t, "InvitePeople", map[string]any{"people": upload.people})

				assert.NotContains(t, got.body, `"errors"`, "round %d", round)
			}
		})
	}
}
