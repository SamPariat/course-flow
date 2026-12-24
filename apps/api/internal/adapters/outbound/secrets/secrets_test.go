// cspell:words HJKMNP cdefghij

package secrets_test

import (
	"crypto/sha256"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/adapters/outbound/secrets"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/platform/logging"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

var _ ports.Secrets = (*secrets.Secrets)(nil)

const ownerCode = "a-very-long-owner-code"

func newSecrets(t *testing.T, code string) *secrets.Secrets {
	t.Helper()

	made, err := secrets.New(logging.NewSecret(code))
	require.NoError(t, err)

	return made
}

func TestTokensAreLongAndDifferent(t *testing.T) {
	t.Parallel()

	made := newSecrets(t, "")
	first, second := made.NewToken().Reveal(), made.NewToken().Reveal()

	assert.Regexp(t, `^[A-Za-z0-9_-]{43}$`, first, "256 bits, safe in a link, and a PKCE verifier")
	assert.NotEqual(t, first, second)
}

func TestDeviceCodesUseOnlyCharactersThatAreEasyToTellApart(t *testing.T) {
	t.Parallel()

	made := newSecrets(t, "")
	seen := map[rune]bool{}

	for range 500 {
		code := made.NewDeviceCode().Reveal()
		require.Regexp(t, `^[2-9A-HJKMNP-Z]{8}$`, code)

		for _, character := range code {
			seen[character] = true
		}
	}

	assert.Len(t, seen, 31, "every character comes up")
}

func TestHash(t *testing.T) {
	t.Parallel()

	made := newSecrets(t, "")
	hash := func(text string) identity.SecretHash { return made.Hash(identity.NewSecret(text)) }

	assert.Equal(t, identity.SecretHash(sha256.Sum256([]byte("ABCDEFGH"))), hash("ABCDEFGH"))

	for _, typed := range []string{"abcdefgh", "ABCD-EFGH", "abcd-efgh", " abcd efgh "} {
		assert.Equal(t, hash("ABCDEFGH"), hash(typed), typed)
	}

	token := made.NewToken().Reveal()
	assert.NotEqual(t, hash(token), hash(strings.ToUpper(token)), "a token's case matters")
	assert.NotEqual(t, hash("ab-cdefghij"), hash("abcdefghij"), "so do its dashes")
}

func TestOwnerCode(t *testing.T) {
	t.Parallel()

	with := newSecrets(t, ownerCode)
	assert.True(t, with.IsOwnerCode(identity.NewSecret(ownerCode)))

	for _, wrong := range []string{"", ownerCode + "x", strings.ToUpper(ownerCode), ownerCode[:10]} {
		assert.False(t, with.IsOwnerCode(identity.NewSecret(wrong)), wrong)
	}

	assert.False(t, newSecrets(t, "").IsOwnerCode(identity.NewSecret("")), "no code is set")
}

func TestShortOwnerCodeIsRefused(t *testing.T) {
	t.Parallel()

	_, err := secrets.New(logging.NewSecret("fifteen-letters"))
	require.Error(t, err)
	assert.NotContains(t, err.Error(), "fifteen-letters")
}
