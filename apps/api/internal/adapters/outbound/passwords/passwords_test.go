// cspell:words Nobodys Nhbm canarycanarycanarycanary

package passwords_test

import (
	"encoding/base64"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"golang.org/x/crypto/argon2"

	"github.com/SamPariat/course-flow/apps/api/internal/adapters/outbound/passwords"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

var _ ports.Passwords = (*passwords.Passwords)(nil)

// cheap is what tests that are not about the cost hash with.
func cheap() passwords.Settings {
	return passwords.Settings{MemoryKiB: 8, Rounds: 1, Lanes: 1, AtOnce: 2, Wait: time.Second, Reserve: 0}
}

func secret(text string) identity.Secret { return identity.NewSecret(text) }

func TestTheSettingsOfTheBrief(t *testing.T) {
	t.Parallel()

	assert.Equal(t, passwords.Settings{
		MemoryKiB: 19 * 1024, Rounds: 2, Lanes: 1, AtOnce: 2, Wait: 10 * time.Second, Reserve: 12 * time.Second,
	}, passwords.DefaultSettings())
}

func TestAHashIsArgon2idInTheUsualForm(t *testing.T) {
	t.Parallel()

	hasher := passwords.New(passwords.DefaultSettings())

	hash, err := hasher.Hash(t.Context(), "203.0.113.1", secret("correct horse battery"))
	require.NoError(t, err)

	parts := strings.Split(hash.Reveal(), "$")
	require.Len(t, parts, 6)
	assert.Equal(t, []string{"", "argon2id", "v=19", "m=19456,t=2,p=1"}, parts[:4])

	salt, err := base64.RawStdEncoding.DecodeString(parts[4])
	require.NoError(t, err)
	assert.Len(t, salt, 16)
	assert.Equal(t,
		base64.RawStdEncoding.EncodeToString(argon2.IDKey([]byte("correct horse battery"), salt, 2, 19456, 1, 32)),
		parts[5])

	again, err := hasher.Hash(t.Context(), "203.0.113.1", secret("correct horse battery"))
	require.NoError(t, err)
	assert.NotEqual(t, hash.Reveal(), again.Reveal(), "a salt each")
}

func TestOnlyTheSamePasswordMatches(t *testing.T) {
	t.Parallel()

	hasher := passwords.New(cheap())
	hash, err := hasher.Hash(t.Context(), "203.0.113.1", secret(" pass word "))
	require.NoError(t, err)

	for offered, matches := range map[string]bool{
		" pass word ": true, "pass word": false, " Pass word ": false, " pass word  ": false, "": false,
	} {
		found, err := hasher.Matches(t.Context(), "203.0.113.1", secret(offered), hash)
		require.NoError(t, err)
		assert.Equal(t, matches, found, "%q", offered)
	}
}

// One keyboard sends an accented letter as one code point, another as two.
func TestAPasswordIsTheSameInEitherUnicodeForm(t *testing.T) {
	t.Parallel()

	const composed, decomposed = "caf\u00e9 au lait", "cafe\u0301 au lait"

	hasher := passwords.New(cheap())

	for hashed, offered := range map[string]string{composed: decomposed, decomposed: composed} {
		hash, err := hasher.Hash(t.Context(), "203.0.113.1", secret(hashed))
		require.NoError(t, err)

		found, err := hasher.Matches(t.Context(), "203.0.113.1", secret(offered), hash)
		require.NoError(t, err)
		assert.True(t, found)
	}
}

// The settings of a stored hash are the ones it is compared with, so they can be raised later.
func TestAHashMadeWithOtherSettingsStillMatches(t *testing.T) {
	t.Parallel()

	other := cheap()
	other.MemoryKiB, other.Rounds = 64, 3

	hash, err := passwords.New(other).Hash(t.Context(), "203.0.113.1", secret("correct horse"))
	require.NoError(t, err)

	found, err := passwords.New(cheap()).Matches(t.Context(), "203.0.113.1", secret("correct horse"), hash)
	require.NoError(t, err)
	assert.True(t, found)
}

func TestNobodysPasswordNeverMatches(t *testing.T) {
	t.Parallel()

	found, err := passwords.New(cheap()).
		Matches(t.Context(), "203.0.113.1", secret("anything"), identity.PasswordHash{})
	require.NoError(t, err)
	assert.False(t, found)
}

func TestAHashThatCannotBeReadIsAnErrorThatDoesNotShowIt(t *testing.T) {
	t.Parallel()

	const salt, key = "Y2FuYXJ5c2FsdGNhbmFyeQ", "Y2FuYXJ5a2V5Y2FuYXJ5a2V5Y2FuYXJ5a2V5Y2FuYXI"

	form := func(version, cost, salt, key string) string {
		return "$argon2id$" + version + "$" + cost + "$" + salt + "$" + key
	}

	for name, stored := range map[string]string{
		"not a hash":            "canary",
		"another kind":          "$2a$10$canarycanarycanarycanary",
		"argon2i":               "$argon2i$v=19$m=8,t=1,p=1$" + salt + "$" + key,
		"another version":       form("v=16", "m=8,t=1,p=1", salt, key),
		"too few parts":         "$argon2id$v=19$m=8,t=1,p=1$" + salt,
		"too many parts":        form("v=19", "m=8,t=1,p=1", salt, key) + "$canary",
		"gigabytes of memory":   form("v=19", "m=4194304,t=1,p=1", salt, key),
		"just too much memory":  form("v=19", "m=65537,t=1,p=1", salt, key),
		"too little memory":     form("v=19", "m=7,t=1,p=1", salt, key),
		"rounds without end":    form("v=19", "m=8,t=4294967295,p=1", salt, key),
		"no rounds":             form("v=19", "m=8,t=0,p=1", salt, key),
		"no lanes":              form("v=19", "m=8,t=1,p=0", salt, key),
		"many lanes":            form("v=19", "m=64,t=1,p=5", salt, key),
		"a number too large":    form("v=19", "m=99999999999999999999,t=1,p=1", salt, key),
		"something after":       form("v=19", "m=8,t=1,p=1,x=canary", salt, key),
		"salt that is no salt":  form("v=19", "m=8,t=1,p=1", "canary!!", key),
		"no salt":               form("v=19", "m=8,t=1,p=1", "", key),
		"no key":                form("v=19", "m=8,t=1,p=1", salt, ""),
		"a key of one byte":     form("v=19", "m=8,t=1,p=1", salt, "YQ"),
		"a key without end":     form("v=19", "m=8,t=1,p=1", salt, strings.Repeat("YWFh", 1000)),
		"a key that is no code": form("v=19", "m=8,t=1,p=1", salt, "canary!!"),
	} {
		found, err := passwords.New(cheap()).
			Matches(t.Context(), "203.0.113.1", secret("anything"), identity.NewPasswordHash(stored))
		require.Error(t, err, name)
		assert.False(t, found, name)
		assert.NotContains(t, err.Error(), "canary", name)
		assert.NotContains(t, err.Error(), salt, name)
	}
}
