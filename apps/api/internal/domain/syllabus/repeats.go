package syllabus

// cspell:words gobackn inputoutput leastcost criticalsection twophase distan distancevector linkstate stopwait
// cspell:words csma divideconquer

import (
	"regexp"
	"slices"
	"strings"
	"unicode"
)

// TopicName is a topic's name where its heading is not on screen: a piece of a sentence or a lone word gets the
// heading in front.
func TopicName(topic *Topic) string {
	title := topic.Title
	piece := (title != "" && title[0] >= 'a' && title[0] <= 'z') || !strings.ContainsFunc(trim(title), isSpace)

	heading := ""
	if topic.Group != "" {
		heading = groupName(topic.Group)
	}

	// "deadlock prevention" under Deadlocks already says its heading.
	says := strings.Contains(lower(title), strings.TrimSuffix(lower(heading), "s"))
	if heading != "" && piece && !says {
		return heading + ": " + title
	}

	return capital(title)
}

// groupName is a heading as it reads in front of a topic: "Overview of Operating systems" is "Operating systems".
func groupName(group string) string {
	for _, prefix := range []string{"overview of ", "the "} {
		if hasPrefixFold(group, prefix) {
			group = group[len(prefix):]

			break
		}
	}

	if ending := " concept"; hasSuffixFold(group, ending) {
		group = group[:len(group)-len(ending)]
	}

	return capital(group)
}

// hasPrefixFold ignores the case of ASCII letters only, as the old expressions do.
func hasPrefixFold(text, prefix string) bool {
	return len(text) >= len(prefix) && asciiEqual(text[:len(prefix)], prefix)
}

func hasSuffixFold(text, suffix string) bool {
	return len(text) >= len(suffix) && asciiEqual(text[len(text)-len(suffix):], suffix)
}

func asciiEqual(text, small string) bool {
	for index := range len(small) {
		letter := text[index]
		if letter >= 'A' && letter <= 'Z' {
			letter += 'a' - 'A'
		}

		if letter != small[index] {
			return false
		}
	}

	return true
}

// capital raises the first letter, unless the word starts like "iOS" or "n-Queen".
func capital(text string) string {
	small := func(at int) bool { return len(text) > at && text[at] >= 'a' && text[at] <= 'z' }
	if small(0) && small(1) {
		return string(unicode.ToUpper(rune(text[0]))) + text[1:]
	}

	return text
}

// Repeats are the topics that a unit lists more than once, each with the copies after the first. "deadlock prevention"
// and, under the heading Deadlocks, "prevention" are the same topic.
func Repeats(units []Unit) []Repeat {
	words := newKeywords()

	var (
		order []string
		found = map[string][]Topic{}
	)

	for index := range units {
		for inner := range units[index].Topics {
			topic := units[index].Topics[inner]
			name := TopicName(&topic)

			same := strings.Join(words.of(name), " ")
			if same == "" {
				same = lower(name)
			}

			key := units[index].ID + "|" + same
			if _, seen := found[key]; !seen {
				order = append(order, key)
			}

			found[key] = append(found[key], topic)
		}
	}

	var repeats []Repeat

	for _, key := range order {
		if copies := found[key]; len(copies) > 1 {
			repeats = append(repeats, Repeat{Keep: copies[0], Extra: copies[1:]})
		}
	}

	return repeats
}

// MergeRepeats makes the copies of every repeated topic into the first. Their subtopics that the first lacks go to
// it. The map takes the id of each copy to the topic that it became.
func MergeRepeats(units []Unit) ([]Unit, map[string]string) {
	merged := clone(units)
	into := map[string]string{}

	repeats := Repeats(units)
	for index := range repeats {
		repeat := &repeats[index]
		for _, extra := range repeat.Extra {
			into[extra.ID] = repeat.Keep.ID
		}
	}

	for index := range merged {
		unit := &merged[index]
		subtopics := map[string][]Subtopic{}

		for inner := range unit.Topics {
			if keep, gone := into[unit.Topics[inner].ID]; gone {
				subtopics[keep] = append(subtopics[keep], unit.Topics[inner].Subtopics...)
			}
		}

		unit.Topics = slices.DeleteFunc(unit.Topics, func(topic Topic) bool { return into[topic.ID] != "" })

		for at := range unit.Topics {
			topic := &unit.Topics[at]
			addMissing(topic, subtopics[topic.ID])
		}
	}

	return merged, into
}

// addMissing adds the lines whose words the topic did not have before.
func addMissing(topic *Topic, lines []Subtopic) {
	had := map[string]bool{}
	for _, line := range topic.Subtopics {
		had[line.Title] = true
	}

	for _, line := range lines {
		if !had[line.Title] {
			topic.Subtopics = append(topic.Subtopics, line)
		}
	}
}

// keywords finds the words of a name that say what it is about, as the old app's topicWork does.
type keywords struct {
	same            []replacement
	non, notInWords *regexp.Regexp
	short           *regexp.Regexp
	little          map[string]bool
}

type replacement struct {
	from *regexp.Regexp
	to   string
}

// SMALL of the old app: words that say nothing about the subject.
const little = "and the for with from its their into using use between versus overview introduction intro basic " +
	"basics concept concepts fundamental various other etc part review comparison algorithm problem protocol " +
	"technique method approach issue layered model based system case study latest modern traditional simple " +
	"software development wave"

func newKeywords() *keywords {
	words := &keywords{
		same:       nil,
		non:        pattern(`\b{non}[- ]`),
		notInWords: regexp.MustCompile(`[^A-Za-z0-9+/]+`),
		short:      regexp.MustCompile(`^[A-Z][A-Z0-9]$`),
		little:     map[string]bool{},
	}

	for _, pair := range [][2]string{
		{`{go}[- ]{back}[- ]{n}\b`, "gobackn"},
		{`\b{non}[- ]`, "non"},
		{`\b{i}~*/~*{o}\b`, "inputoutput"},
		{`{colo}[uU]?{ring}`, "coloring"},
		{`{travel}[lL]?{ing} {sales}\w*`, "tsp"},
		{`\b{world} {wide} {web}\b`, "www"},
		{`{domain} {name} {system}`, "dns"},
		{`{file} {transfer} {protocol}`, "ftp"},
		{`{lea}[sS]?{t} {cost}`, "leastcost"},
		{`{multi}(?:{ple})?[- ]?{processor}[sS]?`, "multiprocessor"},
		{`{critical}[- ]{section}`, "criticalsection"},
		{`{two}[- ]{phase}`, "twophase"},
		{`{free}[- ]{space}`, "freespace"},
		{`{distan}(?:{t}|{ce})[- ]{vector}`, "distancevector"},
		{`{link}[- ]{state}`, "linkstate"},
		{`{wi}-?{fi}`, "wifi"},
		{`{stop}[- ]{and}[- ]+{wait}`, "stopwait"},
		{`{border} {gateway} {protocol}`, "bgp"},
		{`{carrier} {sense} {multiple} {access}`, "csma"},
		{`{divide}~*(?:&|{and})~*{conquer}`, "divideconquer"},
		{`{fractional} {knapsack}`, "knapsack greedy"},
		{`{frame} {format}`, "header format"},
		{`{page} {interrupt} {fault}`, "page fault"},
	} {
		words.same = append(words.same, replacement{from: pattern(pair[0]), to: pair[1]})
	}

	for word := range strings.FieldsSeq(little) {
		words.little[word] = true
	}

	return words
}

// of returns the keywords of a name, sorted. Plurals are cut back so that they meet.
func (k *keywords) of(text string) []string {
	for _, same := range k.same {
		// "non-" only counts before a letter.
		if same.to == "non" {
			text = k.joinNon(text)

			continue
		}

		text = same.from.ReplaceAllString(text, same.to)
	}

	text = strings.NewReplacer("’", "", "'", "").Replace(text)

	var words []string

	seen := map[string]bool{}

	for word := range strings.SplitSeq(k.notInWords.ReplaceAllString(text, " "), " ") {
		if len(word) <= 2 && !k.short.MatchString(word) {
			continue
		}

		// Plurals are cut before the copies are dropped, so that "process" and "processes" are one word.
		word = singular(strings.ToLower(word))
		if !seen[word] && !k.little[word] {
			words = append(words, word)
		}

		seen[word] = true
	}

	slices.Sort(words)

	return words
}

func (k *keywords) joinNon(text string) string {
	var out []string

	done := 0

	for _, found := range k.non.FindAllStringIndex(text, -1) {
		after := found[1]
		if after < len(text) && isASCIILetter(text[after]) {
			out = append(out, text[done:found[0]], "non")
			done = after
		}
	}

	return strings.Join(append(out, text[done:]), "")
}

func isASCIILetter(letter byte) bool {
	return (letter >= 'a' && letter <= 'z') || (letter >= 'A' && letter <= 'Z')
}

func singular(word string) string {
	const shortest = 4
	if len(word) <= shortest {
		return word
	}

	if rest, found := strings.CutSuffix(word, "ies"); found {
		word = rest + "y"
	}

	if rest, found := strings.CutSuffix(word, "es"); found {
		if endsAny(rest, "ss", "ch", "sh", "x") {
			word = rest
		}
	}

	if rest, found := strings.CutSuffix(word, "s"); found && !endsAny(rest, "s", "u") {
		word = rest
	}

	return word
}

func endsAny(word string, endings ...string) bool {
	return slices.ContainsFunc(endings, func(ending string) bool { return strings.HasSuffix(word, ending) })
}
