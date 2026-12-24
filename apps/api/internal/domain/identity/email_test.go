// cspell:words eple mple

package identity_test

import (
	"encoding/json"
	"fmt"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
)

func TestParseEmailReadsWhatSomebodyTyped(t *testing.T) {
	t.Parallel()

	email, err := identity.ParseEmail("  Tara.Rao@Example.COM ")

	require.NoError(t, err)
	assert.Equal(t, "tara.rao@example.com", email.Reveal())
	assert.False(t, email.IsEmpty())
}

func TestParseEmailRefusesWhatIsNotAnAddress(t *testing.T) {
	t.Parallel()

	for _, text := range []string{
		"", "tara", "tara@", "@example.com", "Tara <tara@example.com>", "a@example.com, b@example.com",
		strings.Repeat("a", 250) + "@example.com",
	} {
		email, err := identity.ParseEmail(text)

		require.ErrorIs(t, err, identity.ErrEmail)
		assert.True(t, email.IsEmpty())
	}
}

// Addresses that look alike would be accounts of their own.
func TestAnAddressHoldsPrintableASCIIOnly(t *testing.T) {
	t.Parallel()

	for _, text := range []string{
		"ta\u200bra@example.com", "tara\u200e@example.com", "tara@exam\u202eple.com", "jos\u00e9@example.com",
		"jose\u0301@example.com", "tara@ex\u00e4mple.com",
		// The Kelvin sign and a dotted capital I become ASCII letters, or nearly, in lower case.
		"\u212a@example.com", "\u0130@example.com", "ta\tra@example.com", "tara\x7f@example.com",
	} {
		_, err := identity.ParseEmail(text)

		require.ErrorIs(t, err, identity.ErrEmail, "%+q", text)
	}

	_, err := identity.ParseEmail("o'brien+maths_2@sub.example.co.in")
	require.NoError(t, err)
}

func TestSecretsAndAddressesHideThemselves(t *testing.T) {
	t.Parallel()

	email, err := identity.ParseEmail("tara@example.com")
	require.NoError(t, err)

	secret := identity.NewSecret("very-private")

	written, err := json.Marshal(map[string]any{"a": email, "b": secret})
	require.NoError(t, err)

	for _, text := range []string{string(written), fmt.Sprint(email, secret), fmt.Sprintf("%#v %+v", secret, email)} {
		assert.NotContains(t, text, "tara")
		assert.NotContains(t, text, "very-private")
	}

	assert.Equal(t, "very-private", secret.Reveal())
}
