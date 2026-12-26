package material

import (
	"net/url"
	"slices"
	"strings"
	"time"
	"unicode/utf8"
	"uuid"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
)

// The longest of each field, in characters.
const (
	LongestTitle    = 200
	LongestURL      = 2_000
	LongestMarkdown = 100_000
)

// Why a field is refused.
type Why int

// The reasons.
const (
	WhyMissing Why = iota + 1
	WhyTooLong
	WhyFormat
	// WhyNotTaken is a field that this kind does not have.
	WhyNotTaken
)

// Fault says which field was refused and why. It never holds the value.
type Fault struct {
	Field string
	Why   Why
}

// Check trims the title and the address, and says what is wrong with what this kind needs.
func Check(material *Material) (Material, []Fault) {
	given := *material
	given.Title, given.URL = strings.TrimSpace(given.Title), strings.TrimSpace(given.URL)

	var faults []Fault

	add := func(field string, why Why) {
		if why != 0 {
			faults = append(faults, Fault{Field: field, Why: why})
		}
	}

	if !slices.Contains([]Kind{KindNote, KindPDF, KindSlides, KindImage, KindPage}, given.Kind) {
		add("kind", WhyFormat)

		return given, faults
	}

	add("title", checkTitle(given.Title))

	if given.Kind == KindNote {
		add("url", notTaken(given.URL))
		add("markdown", checkMarkdown(given.Markdown))
	} else {
		add("url", checkURL(given.URL))
		add("markdown", notTaken(given.Markdown))
	}

	return given, faults
}

func notTaken(value string) Why {
	if value != "" {
		return WhyNotTaken
	}

	return 0
}

func checkTitle(title string) Why {
	switch {
	case title == "":
		return WhyMissing
	case utf8.RuneCountInString(title) > LongestTitle:
		return WhyTooLong
	case !identity.IsWritten(title):
		return WhyFormat
	default:
		return 0
	}
}

func checkMarkdown(text string) Why {
	switch {
	case strings.TrimSpace(text) == "":
		return WhyMissing
	case utf8.RuneCountInString(text) > LongestMarkdown:
		return WhyTooLong
	case strings.ContainsRune(text, 0):
		return WhyFormat
	default:
		return 0
	}
}

func checkURL(address string) Why {
	switch {
	case address == "":
		return WhyMissing
	case utf8.RuneCountInString(address) > LongestURL:
		return WhyTooLong
	case !IsLink(address):
		return WhyFormat
	default:
		return 0
	}
}

// IsLink reports whether an address is https in printable ASCII, has a host, and has no name or password in it. A
// browser reads a backslash as a slash, so one could make the host another than it looks.
func IsLink(address string) bool {
	unfit := func(r rune) bool { return r == '\\' || r <= ' ' || r > '~' }
	if strings.ContainsFunc(address, unfit) {
		return false
	}

	parsed, err := url.Parse(address)
	if err != nil {
		return false
	}

	return parsed.Scheme == "https" && parsed.Opaque == "" && parsed.User == nil && parsed.Hostname() != ""
}

// Move takes one id a place up or down. At the end of the list, or when it is not there, the order stays.
func Move(ids []uuid.UUID, id uuid.UUID, direction Direction) []uuid.UUID {
	out := slices.Clone(ids)
	from := slices.Index(out, id)
	to := from - 1

	if direction == Down {
		to = from + 1
	}

	if from >= 0 && to >= 0 && to < len(out) {
		out[from], out[to] = out[to], out[from]
	}

	return out
}

// CanBeRestored reports whether this was deleted, and not longer ago than deleted material is kept.
func (m *Material) CanBeRestored(now time.Time) bool {
	return m.DeletedAt != nil && !m.DeletedAt.Before(now.Add(-KeepDeleted))
}
