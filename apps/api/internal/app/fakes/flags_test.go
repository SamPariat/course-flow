package fakes_test

import (
	"context"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/app/fakes"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/feature"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

func TestRemovingNoExceptionLeavesTheFlagAlone(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	now := time.Now()

	require.NoError(t, world.Database.As(t.Context(), fakes.Viewer(&world.Owner),
		func(ctx context.Context, store ports.AppStore) error {
			require.NoError(t, store.SetFlag(ctx, feature.MockTests, true, now))

			return store.RemoveFlagException(ctx, feature.MockTests, world.Owner.ID, now.Add(time.Hour))
		}))

	assert.Equal(t, now, *world.Database.State.Flags[feature.MockTests].UpdatedAt)
}
