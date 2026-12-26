package syllabus

//go:generate go run compatibility_generate.go

import (
	"strings"
	"unicode/utf8"
)

// The range of the accents that matching drops, and of the Hangul syllables, which are taken apart by rule.
const (
	firstAccent, lastAccent     = 0x0300, 0x036f
	firstSyllable, lastSyllable = 0xac00, 0xd7a3
	leadBase, vowelBase         = 0x1100, 0x1161
	tailBase                    = 0x11a7
	vowels, tails               = 21, 28
)

// folder reduces a title to what matching compares: the old app's norm, which is lower case, without accents and quote
// marks, with one kind of dash and single spaces.
type folder struct {
	parts map[rune]string
}

func newFolder() *folder {
	const entries = 6000

	parts := make(map[rune]string, entries)

	for line := range strings.Lines(compatibility) {
		r, size := utf8.DecodeRuneInString(line)
		parts[r] = strings.TrimSuffix(line[size:], "\n")
	}

	return &folder{parts: parts}
}

func (f *folder) norm(text string) string {
	var out []rune

	for _, r := range lower(text) {
		out = f.write(out, r)
	}

	return collapse(string(out))
}

func (f *folder) write(out []rune, r rune) []rune {
	if parts, found := f.parts[r]; found {
		for _, part := range parts {
			out = appendFolded(out, part)
		}

		return out
	}

	if r >= firstSyllable && r <= lastSyllable {
		at := r - firstSyllable
		out = append(out, leadBase+at/(vowels*tails), vowelBase+at%(vowels*tails)/tails)

		if tail := at % tails; tail > 0 {
			out = append(out, tailBase+tail)
		}

		return out
	}

	return appendFolded(out, r)
}

func appendFolded(out []rune, r rune) []rune {
	switch {
	case r >= firstAccent && r <= lastAccent, strings.ContainsRune("“”\"‘’'", r):
		return out
	case r == '–' || r == '—':
		return append(out, '-')
	default:
		return append(out, r)
	}
}
