// cspell:words ufeff uffa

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
	name := strings.TrimSpace(strings.Map(dropHidden, text))
	if !IsWritten(name) {
		return ""
	}

	return name
}

// IsWritten reports whether a name or a label is fit to show: nothing in it hides or reorders the text around it, and
// something in it can be seen.
func IsWritten(text string) bool {
	return !strings.ContainsFunc(text, hides) && strings.ContainsFunc(text, shows)
}

// hides is true for a control character, and for one that hides or reorders text. The joiners U+200C and U+200D are
// not among them: Indian scripts, Persian and emoji need them.
func hides(r rune) bool {
	// Soft hyphen, the Arabic letter mark, the zero width space, direction marks and overrides, invisible operators,
	// isolates and the byte order mark.
	const hidden = "\u00ad\u061c\u200b\u200e\u200f\u202a\u202b\u202c\u202d\u202e" +
		"\u2060\u2061\u2062\u2063\u2064\u2066\u2067\u2068\u2069\ufeff"

	return unicode.IsControl(r) || strings.ContainsRune(hidden, r)
}

// shows is true for a letter, number, punctuation mark or symbol, except the few of those that are drawn as nothing:
// the Hangul fillers and the empty Braille pattern.
func shows(r rune) bool {
	drawnAsNothing := strings.ContainsRune("\u115f\u1160\u2800\u3164\uffa0", r)

	return !drawnAsNothing && unicode.In(r, unicode.L, unicode.N, unicode.P, unicode.S)
}

func dropHidden(r rune) rune {
	if hides(r) {
		return -1
	}

	return r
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
