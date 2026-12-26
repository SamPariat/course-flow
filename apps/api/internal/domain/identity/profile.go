// cspell:words ufeff uffa keycaps Khitan

package identity

import (
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
)

// The limits of what a person can say about themselves.
const (
	LongestDisplayName = 40
	LongestTimeZone    = 64
	LatestDayEnd       = 6
	// DefaultDayEndsHour is what the old app used until somebody changed it.
	DefaultDayEndsHour = 4
)

// CleanDisplayName trims a name. It is false for an empty or long name, and for one that IsWritten refuses.
func CleanDisplayName(text string) (string, bool) {
	name := strings.TrimSpace(text)
	if utf8.RuneCountInString(name) > LongestDisplayName || !IsWritten(name) {
		return "", false
	}

	return name, true
}

// CleanName drops from a name of any length what a name may not hold. It is empty when nothing can be seen.
func CleanName(text string) string {
	name := strings.TrimSpace(WithoutHidden(text, nil))
	if !IsWritten(name) {
		return ""
	}

	return name
}

// IsWritten reports whether a name or a label is fit to show: nothing in it hides or reorders the text around it, and
// something in it can be seen.
func IsWritten(text string) bool {
	var previous rune

	for _, r := range text {
		if hides(previous, r) {
			return false
		}

		previous = r
	}

	return strings.ContainsFunc(text, shows)
}

// hides is true for a control character, for one that hides or reorders text or that nothing draws, and for a
// variation selector that has nothing to vary. previous is the character before r, or 0 at the start. The joiners
// U+200C and U+200D are not among them: Indian scripts, Persian and emoji need them.
func hides(previous, r rune) bool {
	switch {
	case r >= 0xfe00 && r <= 0xfe0f:
		return !takesSelector(previous)
	// The further selectors pick a form of a Chinese character, as some Japanese names do.
	case r >= 0xe0100 && r <= 0xe01ef:
		return !unicode.Is(unicode.Han, previous)
	// Mongolian's own selectors and its vowel separator shape the letter before them.
	case r >= 0x180b && r <= 0x180f:
		return !unicode.IsLetter(previous) || !unicode.Is(unicode.Mongolian, previous)
	default:
		return unicode.IsControl(r) || unseen(r)
	}
}

// takesSelector is true for a character that can be drawn in more than one way: symbols and emoji, punctuation, the
// digits of keycaps, and the letters of a few scripts. U+2139, the sign for information, is an emoji that Unicode
// counts as a letter.
func takesSelector(r rune) bool {
	return r == 0x2139 || unicode.In(r, unicode.S, unicode.P, unicode.N, unicode.Han, unicode.Myanmar,
		unicode.Phags_Pa, unicode.Manichaean, unicode.Egyptian_Hieroglyphs)
}

// unseen lists the characters that no name or title needs and that are drawn as nothing, or move the text around them.
func unseen(r rune) bool {
	// Soft hyphen, the grapheme joiner, the Arabic letter mark, the zero width space, direction marks and overrides,
	// line and paragraph separators, invisible operators, isolates, old format controls and the byte order mark.
	const single = "\u00ad\u034f\u061c\u200b\u200e\u200f\u2028\u2029\u202a\u202b\u202c\u202d\u202e\ufeff" +
		// The Hangul fillers, Khmer's unseen vowels, a filler of Khitan and a musical note without a head.
		"\u115f\u1160\u3164\uffa0\u17b4\u17b5\U00016fe4\U0001d159"

	switch {
	case r >= 0x2060 && r <= 0x206f, r >= 0xfff0 && r <= 0xfffb:
		return true
	// The controls of shorthand and of music.
	case r >= 0x1bca0 && r <= 0x1bca3, r >= 0x1d173 && r <= 0x1d17a:
		return true
	// Tags, which spell out ASCII unseen, and the places that Unicode keeps for more such characters. The flags of
	// England, Scotland and Wales are made of tags, and are refused with them.
	case r >= 0xe0000 && r <= 0xe0fff:
		return r < 0xe0100 || r > 0xe01ef
	default:
		return strings.ContainsRune(single, r)
	}
}

// shows is true for a letter, number, punctuation mark or symbol, except the empty Braille pattern, which is drawn
// as nothing.
func shows(r rune) bool {
	return r != 0x2800 && !unseen(r) && unicode.In(r, unicode.L, unicode.N, unicode.P, unicode.S)
}

// WithoutHidden leaves out what a name may not hold, except where keep, which may be nil, says to leave it. What a
// selector follows is what is left before it.
func WithoutHidden(text string, keep func(rune) bool) string {
	var (
		kept     strings.Builder
		previous rune
	)

	for _, r := range text {
		if !hides(previous, r) || (keep != nil && keep(r)) {
			_, _ = kept.WriteRune(r)
			previous = r
		}
	}

	return kept.String()
}

// IsTimeZone reports whether the text is an IANA name, such as Asia/Kolkata.
func IsTimeZone(name string) bool {
	// LoadLocation also takes "" and "Local", which mean the server's zone and nothing to the person.
	if name == "" || name == "Local" || len(name) > LongestTimeZone {
		return false
	}

	_, err := time.LoadLocation(name)

	return err == nil
}
