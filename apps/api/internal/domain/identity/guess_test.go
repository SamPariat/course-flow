package identity_test

import (
	"testing"

	"github.com/stretchr/testify/assert"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
)

func TestEachKindOfCodeHasItsOwnNumberOfTries(t *testing.T) {
	t.Parallel()

	assert.Equal(t, 20, identity.DeviceCodeGuess.Tries())
	assert.Equal(t, 5, identity.OwnerCodeGuess.Tries())
	assert.Zero(t, identity.GuessedCode("other").Tries())
}
