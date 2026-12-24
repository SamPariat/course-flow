// cspell:words नमस्ते qwertyuiop iloveyou jaishreeram sairam zyxwvuts abcdefgi abababab

package identity_test

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
)

func check(t *testing.T, password, address string) identity.PasswordFault {
	t.Helper()

	email, err := identity.ParseEmail(address)
	require.NoError(t, err)

	return identity.CheckNewPassword(identity.NewSecret(password), email)
}

func TestANewPasswordIsEightTo128CharactersOfAnyKind(t *testing.T) {
	t.Parallel()

	for password, want := range map[string]identity.PasswordFault{
		"":        identity.PasswordShort,
		"q7#kP2x": identity.PasswordShort,
		// Seven characters, many more bytes.
		"नमस्ते!":                      identity.PasswordShort,
		"q7#kP2x!":                     identity.PasswordFine,
		"नमस्ते!?":                     identity.PasswordFine,
		"  spaces count  ":             identity.PasswordFine,
		strings.Repeat("ab", 64):       identity.PasswordFine,
		strings.Repeat("é7", 64):       identity.PasswordFine,
		strings.Repeat("ab", 64) + "c": identity.PasswordLong,
	} {
		assert.Equal(t, want, check(t, password, "tara@example.com"), "%+q", password)
	}
}

func TestAVeryCommonPasswordIsRefused(t *testing.T) {
	t.Parallel()

	for _, password := range []string{
		"password", "PassWord", "password123", "Password@123", "qwertyuiop", "iloveyou", "1234567890",
		"courseflow", "CourseFlow123", "Courseflow@123", "india@123", "jaishreeram", "sairam123", "krishna123",
		"aaaaaaaa", "ZZZZzzzz", "        ", "00000000000", "12345678", "87654321", "abcdefgh", "ABCDefghij",
		"zyxwvuts",
	} {
		assert.Equal(t, identity.PasswordCommon, check(t, password, "tara@example.com"), "%q", password)
	}

	for _, password := range []string{"lantern-orbit-42", "password lantern", "12345679", "abcdefgi", "abababab"} {
		assert.Equal(t, identity.PasswordFine, check(t, password, "tara@example.com"), "%q", password)
	}
}

func TestThePersonsOwnAddressIsNoPassword(t *testing.T) {
	t.Parallel()

	own := []string{"ramanujan.s@example.com", "Ramanujan.S@Example.com", "ramanujan.s", "RAMANUJAN.S"}
	for _, password := range own {
		assert.Equal(t, identity.PasswordOwnAddress, check(t, password, "ramanujan.s@example.com"), "%q", password)
	}

	assert.Equal(t, identity.PasswordFine, check(t, "ramanujan.s!", "ramanujan.s@example.com"))
	assert.Equal(t, identity.PasswordFine,
		identity.CheckNewPassword(identity.NewSecret("ramanujan.s"), identity.Email{}), "no address is known")
}
