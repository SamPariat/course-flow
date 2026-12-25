package study

import (
	"net/url"
	"slices"
	"strings"
	"unicode/utf8"
	"uuid"
)

// Why a field is refused.
type Why int

// The reasons.
const (
	WhyMissing Why = iota + 1
	WhyTooLong
	WhyTooSmall
	WhyFormat
	WhyTwice
)

// Fault says which field was refused and why. It never holds the value.
type Fault struct {
	Field string
	Why   Why
}

// faults gathers them.
type faults []Fault

func (f *faults) add(field string, why Why) {
	if why != 0 && !slices.Contains(*f, Fault{Field: field, Why: why}) {
		*f = append(*f, Fault{Field: field, Why: why})
	}
}

// textWhy checks a text of at most so many characters.
func textWhy(text string, longest int) Why {
	switch {
	case utf8.RuneCountInString(text) > longest:
		return WhyTooLong
	case strings.ContainsRune(text, 0) || !utf8.ValidString(text):
		return WhyFormat
	default:
		return 0
	}
}

// longestURL is how long a link can be.
const longestURL = 2_000

// IsWebURL reports whether an address is http or https in printable ASCII, has a host, and has no name or password in
// it. A browser reads a backslash as a slash, so one could make the host another than it looks.
func IsWebURL(address string) bool {
	unfit := func(r rune) bool { return r == '\\' || r <= ' ' || r > '~' }
	if strings.ContainsFunc(address, unfit) {
		return false
	}

	parsed, err := url.Parse(address)
	if err != nil {
		return false
	}

	return (parsed.Scheme == "http" || parsed.Scheme == "https") && parsed.Opaque == "" && parsed.User == nil &&
		parsed.Hostname() != ""
}

func urlWhy(address string) Why {
	switch {
	case address == "":
		return 0
	case utf8.RuneCountInString(address) > longestURL:
		return WhyTooLong
	case !IsWebURL(address):
		return WhyFormat
	default:
		return 0
	}
}

// The longest of the parts of study material, and of a note.
const (
	LongestNote      = 100_000
	longestTerm      = 500
	longestCaption   = 500
	longestMeaning   = 20_000
	longestLatex     = 5_000
	longestBody      = 50_000
	longestObjective = MostLettersOfOne
)

// NoteFault says what is wrong with the text of a note, as field "text".
func NoteFault(text string) []Fault {
	var found faults

	found.add("text", textWhy(text, LongestNote))

	return found
}

func blank(text string) bool { return strings.TrimSpace(text) == "" }

// kept is the items for which empty is false.
func kept[T any](items []T, empty func(T) bool) []T {
	out := make([]T, 0, len(items))

	for _, item := range items {
		if !empty(item) {
			out = append(out, item)
		}
	}

	return out
}

// Cleaned drops the parts that are empty, as the old app does when it saves. Its lists are never nil.
func (m Material) Cleaned() Material {
	out := m

	trimmed := make([]string, 0, len(m.Objectives))
	for _, objective := range m.Objectives {
		trimmed = append(trimmed, strings.TrimSpace(objective))
	}

	out.Objectives = kept(trimmed, blank)

	if blank(out.Notes) {
		out.Notes = ""
	}

	diagrams := slices.Clone(m.Diagrams)
	for index := range diagrams {
		diagrams[index].URL = strings.TrimSpace(diagrams[index].URL)
	}

	out.Definitions = kept(m.Definitions, func(d Definition) bool { return blank(d.Term) && blank(d.Definition) })
	out.Equations = kept(m.Equations, func(e Equation) bool { return blank(e.Latex) })
	out.Diagrams = kept(diagrams, func(d Diagram) bool { return blank(d.Caption) && !d.PictureOnDevice && d.URL == "" })
	out.Examples = kept(m.Examples, func(e Example) bool { return blank(e.Body) })
	out.Solved = kept(m.Solved, func(s Solved) bool { return blank(s.Problem) && blank(s.Solution) })
	out.Related = append(make([]string, 0, len(m.Related)), m.Related...)

	return out
}

// Empty reports whether there is nothing in it.
func (m Material) Empty() bool {
	return len(m.Objectives) == 0 && m.Notes == "" && len(m.Definitions) == 0 && len(m.Equations) == 0 &&
		len(m.Diagrams) == 0 && len(m.Examples) == 0 && len(m.Solved) == 0 && len(m.Related) == 0
}

// part is what a list of study material says about one item.
type part struct {
	id    uuid.UUID
	texts []string
	// longest is how long each of the texts may be.
	longest []int
}

// list checks one list of the input and returns how many characters are in it.
func (f *faults) list(field string, parts []part) int {
	if len(parts) > MostItems {
		f.add(field, WhyTooLong)
	}

	ids := map[uuid.UUID]bool{}
	letters := 0

	for _, one := range parts {
		if ids[one.id] {
			f.add(field, WhyTwice)
		}

		ids[one.id] = true

		for index, text := range one.texts {
			f.add(field, textWhy(text, one.longest[index]))
			letters += utf8.RuneCountInString(text)
		}
	}

	return letters
}

func partsOf[T any](items []T, of func(T) part) []part {
	out := make([]part, 0, len(items))
	for _, item := range items {
		out = append(out, of(item))
	}

	return out
}

// strings checks a list of texts that must all differ when unique is true.
func (f *faults) strings(field string, items []string, longest int, unique bool) int {
	if len(items) > MostItems {
		f.add(field, WhyTooLong)
	}

	seen := map[string]bool{}
	letters := 0

	for _, item := range items {
		if unique && seen[item] {
			f.add(field, WhyTwice)
		}

		seen[item] = true

		f.add(field, textWhy(item, longest))
		letters += utf8.RuneCountInString(item)
	}

	return letters
}

// Faults says what of study material, as it was sent, breaks a limit. The fields are those of the input.
func (m Material) Faults() []Fault {
	var found faults

	letters := found.strings("objectives", m.Objectives, longestObjective, false)
	found.add("notes", textWhy(m.Notes, LongestNote))
	letters += utf8.RuneCountInString(m.Notes)

	letters += found.list("definitions", partsOf(m.Definitions, func(d Definition) part {
		return part{d.ID, []string{d.Term, d.Definition}, []int{longestTerm, longestMeaning}}
	}))
	letters += found.list("equations", partsOf(m.Equations, func(e Equation) part {
		return part{e.ID, []string{e.Latex, e.Caption}, []int{longestLatex, longestCaption}}
	}))
	letters += found.list("diagrams", partsOf(m.Diagrams, func(d Diagram) part {
		return part{d.ID, []string{d.Caption, d.URL}, []int{longestCaption, longestURL}}
	}))
	letters += found.list("examples", partsOf(m.Examples, func(e Example) part {
		return part{e.ID, []string{e.Title, e.Body}, []int{longestTerm, longestBody}}
	}))
	letters += found.list("solved", partsOf(m.Solved, func(s Solved) part {
		return part{s.ID, []string{s.Problem, s.Solution}, []int{longestBody, longestBody}}
	}))
	letters += found.strings("relatedTopicIds", m.Related, longestTerm, true)

	for _, diagram := range m.Diagrams {
		found.add("diagrams", urlWhy(strings.TrimSpace(diagram.URL)))
	}

	if letters > MostMaterialLetters {
		found.add("input", WhyTooLong)
	}

	return found
}
