// cspell:words प्रिया शर्मा தமிழ்ச்செல்வி فاطمة الزهراء Souza uffa

package identity_test

import (
	"testing"

	"github.com/stretchr/testify/assert"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
)

// Names as people write them. The joiners U+200C and U+200D shape letters in several scripts and build emoji.
func TestNamesOfManyScriptsAreKept(t *testing.T) {
	t.Parallel()

	for what, name := range map[string]string{
		"Devanagari":               "प्रिया शर्मा",
		"Devanagari with a joiner": "क्\u200dष",
		"Tamil":                    "தமிழ்ச்செல்வி",
		"Arabic":                   "فاطمة الزهراء",
		"Persian with a non-join":  "می\u200cنا",
		"Hebrew with points":       "שָׂרָה",
		"an emoji of many parts":   "Sam \U0001F469\u200d\U0001F469\u200d\U0001F467",
		"only an emoji":            "\U0001F3F3\ufe0f\u200d\U0001F308",
		"punctuation":              "D'Souza-Rao, Jr.",
	} {
		kept, ok := identity.CleanDisplayName(name)

		assert.True(t, ok, what)
		assert.Equal(t, name, kept, what)
		assert.Equal(t, name, identity.CleanName(name), what)
		assert.True(t, identity.IsWritten(name), what)
	}
}

func TestCharactersThatHideOrReorderTextAreRefused(t *testing.T) {
	t.Parallel()

	hidden := []rune{0x061C, 0x200B, 0x200E, 0x200F, 0x00AD, 0xFEFF, '\n', 0}
	for r := rune(0x202A); r <= 0x202E; r++ {
		hidden = append(hidden, r)
	}

	for r := rune(0x2060); r <= 0x2069; r++ {
		if r != 0x2065 {
			hidden = append(hidden, r)
		}
	}

	for _, r := range hidden {
		name := "Ta" + string(r) + "ra"

		_, ok := identity.CleanDisplayName(name)
		assert.False(t, ok, "%U", r)
		assert.False(t, identity.IsWritten(name), "%U", r)
		assert.Equal(t, "Tara", identity.CleanName(name), "%U is dropped from a name of any length", r)
	}
}

func TestANameHasSomethingToSee(t *testing.T) {
	t.Parallel()

	for _, name := range []string{
		"", " ", "\u200d", "\u200c\u200d", "\u3164", "\u115f\u1160", "\uffa0", "\u2800", "\u034f", "\ufe0f",
		"\U000E0041", "\u200b\u200b",
	} {
		_, ok := identity.CleanDisplayName(name)

		assert.False(t, ok, "%+q", name)
		assert.False(t, identity.IsWritten(name), "%+q", name)
		assert.Empty(t, identity.CleanName(name), "%+q", name)
	}
}
