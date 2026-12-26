// cspell:words प्रिया शर्मा தமிழ்ச்செல்வி فاطمة الزهراء Souza uffa keycap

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
		"a keycap":                 "Room 1\ufe0f\u20e3",
		"an emoji of a letter":     "Help \u2139\ufe0f",
		"a skin tone and a sign":   "Sam \U0001F937\U0001F3FD\u200d\u2640\ufe0f",
		"a Han variant":            "\u845b\U000E0100\u57ce",
		"a Han standard variant":   "\u4e3d\ufe00",
		"a Myanmar variant":        "\u1000\ufe00",
		"Mongolian":                "\u1820\u180b\u182d\u180e\u1820",
		"a slashed zero":           "0\ufe00",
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

	// Line and paragraph separators, the grapheme joiner, the Hangul fillers, Khmer's unseen vowels, format controls
	// that nothing draws, the unused places kept for more of them, and the tags that spell out ASCII.
	hidden = append(hidden, 0x2028, 0x2029, 0x034F, 0x115F, 0x1160, 0x3164, 0xFFA0, 0x17B4, 0x17B5, 0x2065,
		0x206A, 0x206F, 0xFFF0, 0xFFF9, 0xFFFB, 0x16FE4, 0x1BCA0, 0x1BCA3, 0x1D159, 0x1D173, 0x1D17A,
		0xE0000, 0xE0001, 0xE0020, 0xE0067, 0xE007F, 0xE0080, 0xE01F0, 0xE0FFF)

	for _, r := range hidden {
		name := "Ta" + string(r) + "ra"

		_, ok := identity.CleanDisplayName(name)
		assert.False(t, ok, "%U", r)
		assert.False(t, identity.IsWritten(name), "%U", r)
		assert.Equal(t, "Tara", identity.CleanName(name), "%U is dropped from a name of any length", r)
	}
}

// A variation selector picks how the character before it is drawn. After one that has no other way to be drawn it is
// unseen, and a row of them can spell out anything.
func TestAVariationSelectorOnItsOwnIsRefused(t *testing.T) {
	t.Parallel()

	for _, one := range []struct{ name, cleaned string }{
		{"Ta\ufe0fra", "Tara"},
		{"Ta\ufe00ra", "Tara"},
		{"Ta\U000E0100ra", "Tara"},
		{"Ta\u180bra", "Tara"},
		{"Ta\u180era", "Tara"},
		{"Ta \ufe0fra", "Ta ra"},
		{"\ufe0fTara", "Tara"},
		{"Tara \u2764\ufe0f\ufe0f", "Tara \u2764\ufe0f"},
		{"Tara \u845b\U000E0100\U000E0101", "Tara \u845b\U000E0100"},
		{"Tara \U0001F469\u200d\ufe0f", "Tara \U0001F469\u200d"},
		{"Tara\u200b\ufe0f", "Tara"},
		{"Tara \u2764\U000E0100", "Tara \u2764"},
	} {
		assert.False(t, identity.IsWritten(one.name), "%+q", one.name)
		assert.Equal(t, one.cleaned, identity.CleanName(one.name), "%+q", one.name)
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
