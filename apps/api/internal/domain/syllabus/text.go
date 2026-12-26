package syllabus

// cspell:words ufeff

import (
	"strings"
	"unicode"
	"unicode/utf16"
	"unicode/utf8"
)

// The old app is JavaScript. What it calls a space, how it lower cases and how it counts the length of a text differ
// from Go outside ASCII, and reading a syllabus must give the same answers.

// spaces is JavaScript's \s, to put inside the brackets of a regular expression. Go's \s is ASCII only.
const spaces = "\\t\\n\\v\\f\\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff"

// isSpace is JavaScript's \s, which is also what its trim takes away.
func isSpace(r rune) bool {
	// Go counts U+0085 as a space and U+FEFF not. JavaScript does the opposite.
	return r == '\ufeff' || (r != '\u0085' && unicode.IsSpace(r))
}

func trim(text string) string { return strings.TrimFunc(text, isSpace) }

// collapse makes every run of spaces one space, and trims: the old app's replace(/\s+/g, ' ').trim().
func collapse(text string) string { return strings.Join(strings.FieldsFunc(text, isSpace), " ") }

// lower is JavaScript's toLowerCase. It differs from Go's in one way that shows: a Greek capital sigma at the end of a
// word becomes the final sigma. (A capital I with a dot becomes i and a dot above, which matching strips anyway.)
func lower(text string) string {
	if !strings.ContainsRune(text, 'Σ') {
		return strings.ToLower(text)
	}

	runes := []rune(text)
	out := make([]rune, len(runes))

	for index, r := range runes {
		out[index] = unicode.ToLower(r)

		if r == 'Σ' && letterBeside(runes, index, -1) && !letterBeside(runes, index, 1) {
			out[index] = 'ς'
		}
	}

	return string(out)
}

// letterBeside looks for a letter next to a place, past the marks and apostrophes that do not end a word.
func letterBeside(runes []rune, from, step int) bool {
	for index := from + step; index >= 0 && index < len(runes); index += step {
		r := runes[index]
		if unicode.In(r, unicode.Mn, unicode.Me, unicode.Lm) || r == '\'' || r == '’' || r == '.' || r == ':' {
			continue
		}

		return unicode.In(r, unicode.Upper, unicode.Lower, unicode.Title)
	}

	return false
}

// lastBasic is the last character that a JavaScript string holds as one.
const lastBasic = 0xffff

// widePlane is where the two halves of a character outside the basic plane are put by widen.
const widePlane = 0x100000

// widen writes each character outside the basic plane as two, as a JavaScript string holds it. The old app's regular
// expressions count those, so lengths such as "at most 70" come out the same. narrow takes it back.
func widen(text string) string {
	if !strings.ContainsFunc(text, isWide) {
		return text
	}

	out := make([]rune, 0, len(text))

	for _, r := range text {
		if !isWide(r) {
			out = append(out, r)

			continue
		}

		high, low := utf16.EncodeRune(r)
		out = append(out, widePlane+high, widePlane+low)
	}

	return string(out)
}

func narrow(text string) string {
	if !strings.ContainsFunc(text, isWide) {
		return text
	}

	out := make([]rune, 0, len(text))

	var high rune

	for _, r := range text {
		switch half := r - widePlane; {
		case half >= 0xd800 && half < 0xdc00:
			high = half
		case half >= 0xdc00 && half < 0xe000:
			out = append(out, utf16.DecodeRune(high, half))
		default:
			out = append(out, r)
		}
	}

	return string(out)
}

func isWide(r rune) bool { return r > lastBasic }

// length is the length of a widened text as JavaScript counts it.
func length(widened string) int { return utf8.RuneCountInString(widened) }
