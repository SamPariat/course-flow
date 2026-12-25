// cspell:words ufeff

package syllabus

import (
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
)

// A syllabus is pasted from anywhere, so what a name is refused for is dropped from its texts instead.

// visible drops what hides or reorders text and what nothing draws, except where keep says so. A word of which nothing
// is then left to see, such as a joiner on its own, goes too, so that a text of such words is blank.
func visible(text string, keep func(rune) bool) string {
	text = identity.WithoutHidden(text, keep)

	var out strings.Builder

	word := func(found string) {
		if strings.ContainsFunc(found, func(r rune) bool { return !blank(r) }) {
			_, _ = out.WriteString(found)
		}
	}

	start := 0

	for index, r := range text {
		if isSpace(r) {
			word(text[start:index])

			_, _ = out.WriteRune(r)

			start = index + utf8.RuneLen(r)
		}
	}

	word(text[start:])

	return out.String()
}

// blank is true for what shows nothing without a letter beside it: the joiners, the empty Braille pattern and marks
// that sit on another character.
func blank(r rune) bool {
	return r == '\u0085' || r == '\u200c' || r == '\u200d' || r == '\u2800' || unicode.In(r, unicode.Mn, unicode.Me)
}

// spaceOrControl keeps what the reading of JSON has its own rules for.
func spaceOrControl(r rune) bool { return isSpace(r) || unicode.IsControl(r) }

// written is a text of a JSON draft: the spaces stay as the old app had them, except those that are not seen as one.
func written(text string) string {
	text = visible(text, func(r rune) bool { return r != '\ufeff' && isSpace(r) })

	return strings.Map(func(r rune) rune {
		if r == '\u2028' || r == '\u2029' {
			return ' '
		}

		return r
	}, text)
}
