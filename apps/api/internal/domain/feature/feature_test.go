package feature_test

import (
	"testing"
	"uuid"

	"github.com/stretchr/testify/assert"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/feature"
)

func TestAnExceptionBeatsTheSwitch(t *testing.T) {
	t.Parallel()

	allowed, refused, other := uuid.New(), uuid.New(), uuid.New()
	off := feature.Flag{Enabled: false, Exceptions: map[uuid.UUID]bool{allowed: true}}
	on := feature.Flag{Enabled: true, Exceptions: map[uuid.UUID]bool{refused: false}}

	assert.True(t, off.IsOnFor(allowed))
	assert.False(t, off.IsOnFor(other))
	assert.False(t, on.IsOnFor(refused))
	assert.True(t, on.IsOnFor(other))
}

func TestEveryFeatureIsOnByDefaultExceptAIGrading(t *testing.T) {
	t.Parallel()

	assert.Equal(t, []feature.Name{
		feature.AIGrading, feature.GroupTests, feature.MockTests, feature.ExamRescue, feature.BookQuestions,
		feature.SpeedExtension, feature.OfflineTicks, feature.OpenClassLinks, feature.CourseMaterial,
	}, feature.All())

	for _, name := range feature.All() {
		assert.True(t, name.IsKnown())
		assert.Equal(t, name != feature.AIGrading, feature.Default(name).Enabled)
		assert.Nil(t, feature.Default(name).UpdatedAt)
	}

	assert.False(t, feature.Name("nothing").IsKnown())
}

func TestAllFillsInTheMissingFlags(t *testing.T) {
	t.Parallel()

	changed := feature.Flag{Name: feature.MockTests, Enabled: false}
	flags := feature.Complete([]feature.Flag{changed, {Name: "old_one", Enabled: true}})

	assert.Len(t, flags, len(feature.All()))
	assert.Equal(t, changed, flags[2])
	assert.Equal(t, feature.Default(feature.AIGrading), flags[0])
}
