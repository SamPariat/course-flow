package signin_test

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/app/fakes"
	"github.com/SamPariat/course-flow/apps/api/internal/app/signin"
)

func TestANewDeviceCodeEndsTheOneBefore(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	create := signin.NewCreateDeviceLink(world.Database, world.Authorizer, world.Secrets, world.Clock)
	in := signin.CreateDeviceLinkInput{Viewer: fakes.Viewer(&world.Student)}

	_, err := create.Execute(t.Context(), in)
	require.NoError(t, err)
	_, err = create.Execute(t.Context(), in)
	require.NoError(t, err)

	assert.Len(t, world.Database.State.Devices, 1)
}
