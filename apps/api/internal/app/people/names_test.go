package people_test

import (
	"errors"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/app/fakes"
	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
)

func TestAnOwnNameThatHidesTextIsRefused(t *testing.T) {
	t.Parallel()

	for _, name := range []string{"Ta\u202era", "\u200d"} {
		_, err := update(fakes.NewWorld(), identity.Profile{DisplayName: &name})

		input, ok := errors.AsType[refusal.InputError](err)
		require.True(t, ok, "%+q: %v", name, err)
		assert.Equal(t, []refusal.Field{{Field: "displayName", Rule: refusal.RuleFormat}}, input.Fields)
	}
}
