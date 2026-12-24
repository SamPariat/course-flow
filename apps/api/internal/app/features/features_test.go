package features_test

import (
	"testing"
	"uuid"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/app/fakes"
	"github.com/SamPariat/course-flow/apps/api/internal/app/features"
	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/feature"
)

func assertRefused(t *testing.T, err error, want refusal.Error) {
	t.Helper()

	code, ok := refusal.CodeOf(err)
	require.True(t, ok, "not a refusal: %v", err)
	assert.Equal(t, want, code)
}

func TestListFlagsHasEveryFeatureInOrder(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	world.Database.State.Flags[feature.MockTests] = feature.Flag{
		Name: feature.MockTests, Exceptions: map[uuid.UUID]bool{world.Student.ID: true},
	}
	useCase := features.NewListFlags(world.Database, world.Authorizer)

	listing, err := useCase.Execute(t.Context(), features.ListFlagsInput{Viewer: fakes.Viewer(&world.Owner)})

	require.NoError(t, err)
	require.Len(t, listing.Flags, 9)

	for index, name := range feature.All() {
		assert.Equal(t, name, listing.Flags[index].Name)
	}

	assert.False(t, listing.Flags[0].Enabled, "AI grading starts off")
	assert.True(t, listing.Flags[1].Enabled)
	assert.False(t, listing.Flags[2].Enabled)
	assert.Equal(t, world.Student.DisplayName, listing.People[world.Student.ID].DisplayName)
	assert.Equal(t, []fakes.Question{{Action: access.ActionManageFlags, On: access.App{}}}, world.Authorizer.Asked)
}

func TestFlagsAreForTheOwner(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	student := fakes.Viewer(&world.Student)
	ctx := t.Context()

	_, err := features.NewListFlags(world.Database, world.Authorizer).
		Execute(ctx, features.ListFlagsInput{Viewer: student})
	assertRefused(t, err, refusal.ErrNotAllowed)

	_, err = features.NewSetFlag(world.Database, world.Authorizer, world.Clock).
		Execute(ctx, &features.SetFlagInput{Viewer: student, Name: feature.AIGrading, Enabled: true})
	assertRefused(t, err, refusal.ErrNotAllowed)

	_, err = features.NewSetFlagException(world.Database, world.Authorizer, world.Clock).
		Execute(ctx, &features.SetFlagExceptionInput{
			Viewer: student, Name: feature.AIGrading, PersonID: world.Student.ID, Enabled: true,
		})
	assertRefused(t, err, refusal.ErrNotAllowed)

	_, err = features.NewRemoveFlagException(world.Database, world.Authorizer, world.Clock).
		Execute(ctx, &features.RemoveFlagExceptionInput{Viewer: student, Name: feature.AIGrading, PersonID: student.ID})
	assertRefused(t, err, refusal.ErrNotAllowed)

	assert.Empty(t, world.Database.State.Flags)
	assert.Zero(t, world.Database.Transactions)
}

func TestSetFlagSavesAndAudits(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	useCase := features.NewSetFlag(world.Database, world.Authorizer, world.Clock)
	owner := fakes.Viewer(&world.Owner)

	view, err := useCase.Execute(t.Context(),
		&features.SetFlagInput{Viewer: owner, Name: feature.AIGrading, Enabled: true})

	require.NoError(t, err)
	assert.True(t, view.Flag.Enabled)
	assert.Equal(t, &world.Now, view.Flag.UpdatedAt)
	require.Len(t, world.Database.State.Audit, 1)
	assert.Equal(t, owner.ID, world.Database.State.Audit[0].Actor)
	assert.Equal(t, "flag.set", world.Database.State.Audit[0].Entry.Action)
	assert.Equal(t, "ai_grading", world.Database.State.Audit[0].Entry.Target)
	assert.Equal(t, map[string]string{"enabled": "true"}, world.Database.State.Audit[0].Entry.Details)

	_, err = useCase.Execute(t.Context(), &features.SetFlagInput{Viewer: owner, Name: "nothing", Enabled: true})
	assertRefused(t, err, refusal.ErrInvalidInput)
}

func TestAnExceptionDoesNotChangeTheSwitchForOthers(t *testing.T) {
	t.Parallel()

	for _, name := range []feature.Name{feature.AIGrading, feature.MockTests} {
		world := fakes.NewWorld()
		useCase := features.NewSetFlagException(world.Database, world.Authorizer, world.Clock)
		enabled := !feature.Default(name).Enabled

		view, err := useCase.Execute(t.Context(), &features.SetFlagExceptionInput{
			Viewer: fakes.Viewer(&world.Owner), Name: name, PersonID: world.Student.ID, Enabled: enabled,
		})

		require.NoError(t, err)
		assert.Equal(t, feature.Default(name).Enabled, view.Flag.Enabled, "the first exception keeps the default")
		assert.Equal(t, map[uuid.UUID]bool{world.Student.ID: enabled}, view.Flag.Exceptions)
		assert.Equal(t, world.Student.ID, view.People[world.Student.ID].ID)
		require.Len(t, world.Database.State.Audit, 1)
		assert.Equal(t, world.Student.ID.String(), world.Database.State.Audit[0].Entry.Target)
	}
}

func TestAnExceptionIsForSomebodyWhoExists(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	useCase := features.NewSetFlagException(world.Database, world.Authorizer, world.Clock)

	_, err := useCase.Execute(t.Context(), &features.SetFlagExceptionInput{
		Viewer: fakes.Viewer(&world.Owner), Name: feature.MockTests, PersonID: uuid.New(), Enabled: false,
	})

	assertRefused(t, err, refusal.ErrNotFound)
	assert.Empty(t, world.Database.State.Flags)
	assert.Empty(t, world.Database.State.Audit)
}

func TestRemovingAnException(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	world.Database.State.Flags[feature.MockTests] = feature.Flag{
		Name: feature.MockTests, Enabled: true, Exceptions: map[uuid.UUID]bool{world.Student.ID: false},
	}

	view, err := features.NewRemoveFlagException(world.Database, world.Authorizer, world.Clock).
		Execute(t.Context(), &features.RemoveFlagExceptionInput{
			Viewer: fakes.Viewer(&world.Owner), Name: feature.MockTests, PersonID: world.Student.ID,
		})

	require.NoError(t, err)
	assert.Empty(t, view.Flag.Exceptions)
	require.Len(t, world.Database.State.Audit, 1)
	assert.Equal(t, "flag.exception_remove", world.Database.State.Audit[0].Entry.Action)
}

func TestIsFeatureOnForTheViewer(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	world.Database.State.Flags[feature.AIGrading] = feature.Flag{
		Name: feature.AIGrading, Exceptions: map[uuid.UUID]bool{world.Student.ID: true},
	}
	useCase := features.NewIsFeatureOn(world.Database, world.Authorizer)
	ask := func(viewer access.Viewer, name feature.Name) (bool, error) {
		return useCase.Execute(t.Context(), features.IsFeatureOnInput{Viewer: viewer, Name: name})
	}

	on, err := ask(fakes.Viewer(&world.Student), feature.AIGrading)
	require.NoError(t, err)
	assert.True(t, on)

	on, err = ask(fakes.Viewer(&world.Owner), feature.AIGrading)
	require.NoError(t, err)
	assert.False(t, on)

	on, err = ask(fakes.Viewer(&world.Owner), feature.GroupTests)
	require.NoError(t, err)
	assert.True(t, on)

	world.Authorizer.Fail = assert.AnError
	on, err = ask(fakes.Viewer(&world.Owner), feature.GroupTests)
	assertRefused(t, err, refusal.ErrNotAllowed)
	assert.False(t, on)
}
