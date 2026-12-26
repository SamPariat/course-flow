package scalar_test

import (
	"bytes"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/adapters/inbound/graphqlapi/scalar"
)

func TestDateTimeIsInUTC(t *testing.T) {
	t.Parallel()

	moment, err := scalar.UnmarshalDateTime("2026-12-23T15:30:00+05:30")
	require.NoError(t, err)
	assert.Equal(t, time.Date(2026, time.December, 23, 10, 0, 0, 0, time.UTC), moment)

	var written bytes.Buffer

	scalar.MarshalDateTime(moment.In(time.FixedZone("IST", 19800))).MarshalGQL(&written)
	assert.Equal(t, `"2026-12-23T10:00:00Z"`, written.String())
}

func TestWhatIsNotOfTheFormIsRefused(t *testing.T) {
	t.Parallel()

	for _, value := range []any{"yesterday", 5, nil} {
		_, err := scalar.UnmarshalDateTime(value)
		require.EqualError(t, err, "INVALID_INPUT")

		_, err = scalar.UnmarshalUUID(value)
		require.EqualError(t, err, "INVALID_INPUT")
	}
}

func TestAnIDWithAZeroCharacterIsOfNothing(t *testing.T) {
	t.Parallel()

	id, err := scalar.UnmarshalID("os_full")
	require.NoError(t, err)
	assert.Equal(t, "os_full", id)

	_, err = scalar.UnmarshalID("os\x00full")
	require.EqualError(t, err, "NOT_FOUND")

	_, err = scalar.UnmarshalID([]any{})
	require.EqualError(t, err, "INVALID_INPUT")
}
