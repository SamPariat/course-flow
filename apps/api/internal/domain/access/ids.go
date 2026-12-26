package access

import (
	"slices"
	"strconv"
	"strings"
)

const (
	// longestID is how much an id holds, with its number.
	longestID = 36
	// slots is how many subject colours there are.
	slots = 8
)

// NewID makes the id of a course or subject from its name or short code: lower case, with one "_" for everything that
// is not a-z or 0-9. fallback is for a text with none of those. A taken id gets a number. Ids never change: CSV uploads
// and links use them.
func NewID(text, fallback string, taken []string) string {
	words := strings.FieldsFunc(strings.ToLower(text), func(r rune) bool {
		return (r < 'a' || r > 'z') && (r < '0' || r > '9')
	})

	base := strings.Join(words, "_")
	if base == "" {
		base = fallback
	}

	id := cut(base, longestID)

	for number := 2; slices.Contains(taken, id); number++ {
		suffix := "_" + strconv.Itoa(number)
		id = cut(base, longestID-len(suffix)) + suffix
	}

	return id
}

func cut(id string, length int) string {
	return strings.TrimRight(id[:min(len(id), length)], "_")
}

// NextSlot is the colour of a new subject: the first of the eight that no subject uses, or else the first of those used
// least.
func NextSlot(subjects []Subject) int {
	var used [slots]int

	for index := range subjects {
		if slot := subjects[index].Slot; slot >= 0 && slot < slots {
			used[slot]++
		}
	}

	return slices.Index(used[:], slices.Min(used[:]))
}
