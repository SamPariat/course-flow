package syllabus

// cspell:words ivxlcdm umcpb acelrst

import (
	"regexp"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"
)

// Read turns a text into units, topics and subtopics, to be checked before it is saved. It never rewords: every title
// is a piece of the text. Lines that it cannot place are listed as skipped.
func Read(text string, mode Mode) Draft {
	rules := newGrammar()
	asJSON := trim(visible(text, spaceOrControl))

	if mode == ModeAuto || mode == "" {
		if strings.HasPrefix(asJSON, "[") || strings.HasPrefix(asJSON, "{") {
			mode = ModeJSON
		} else {
			mode = DetectMode(trim(rules.seen(text)))
		}
	}

	var draft Draft

	if mode == ModeJSON {
		draft = readJSON(asJSON)
	} else {
		draft = rules.read(widen(rules.seen(text)), mode)
	}

	draft.Mode = mode

	if draft.Problem == "" && tooLarge(draft.Units) {
		draft.Problem = ProblemTooLarge
	}

	if draft.Problem != "" {
		draft.Units = nil
	}

	return draft
}

// DetectMode says whether a text reads better line by line or as paragraphs.
func DetectMode(text string) Mode {
	return newGrammar().detect(widen(text))
}

// tooLarge reports whether there are more units, topics, subtopics or letters than a syllabus holds.
func tooLarge(units []Unit) bool {
	found := counts(units, nil)

	for index, most := range limits() {
		if found[index] > most {
			return true
		}
	}

	return false
}

// What makes a line look like part of a paragraph, and the depth of a number that makes a line a subtopic.
const (
	longLine        = 90
	manyCommas      = 3
	subtopicDepth   = 3
	numberedDepth   = 2
	longestSubtitle = 80
	// afterDash is how far after a spaced dash the next part starts.
	afterDash = 2
)

// grammar holds the old app's regular expressions, with JavaScript's meaning of a space and of "any character", and
// with both cases of each letter written out: Go's ignoring of case also matches letters outside ASCII.
type grammar struct {
	unit, stop, number, bullet, hours, hoursOnly, strong, weak, colon, and, trailingDash *regexp.Regexp
}

// pattern compiles one. "~" stands for a space, "^." for any character but a line end, and a word in braces for that
// word in either case.
func pattern(source string) *regexp.Regexp {
	source = regexp.MustCompile(`\{(\w+)\}`).ReplaceAllStringFunc(source, func(word string) string {
		out := make([]string, 0, len(word))

		for _, letter := range word[1 : len(word)-1] {
			out = append(out, "["+strings.ToLower(string(letter))+strings.ToUpper(string(letter))+"]")
		}

		return strings.Join(out, "")
	})
	source = strings.ReplaceAll(source, "[~", "["+spaces+"")
	source = strings.ReplaceAll(source, "~", "["+spaces+"]")

	return regexp.MustCompile(strings.ReplaceAll(source, "ANY", "[^\n\r\u2028\u2029]"))
}

func newGrammar() *grammar {
	const hourWord = `(?:{hr}[sS]?|{hour}[sS]?|{lecture}[sS]?`

	return &grammar{
		unit: pattern(`^~*((?:{unit}|{module}|{chapter}|{part}|{block})~*[-–—:]?~*(?:\d+|[ivxlcdmIVXLCDM]+)\b)` +
			`~*[-–—:.)]*~*(ANY*)$`),
		stop: pattern(`^~*(?:{text}~*{book}[sS]?|{reference}~*{book}[sS]?|{references}|{suggested}~*{reading}[sS]?|` +
			`{recommended}~*(?:{books}|{readings})|{course}~*{outcome}[sS]?|{co}[~-]?{po}|` +
			`{lab}(?:{oratory})?~*(?:{plan}|{experiments})|{list}~+{of}~+{experiments}|{evaluation}~*{scheme}|` +
			`{assessment})\b`),
		number:       pattern(`^~*((?:\d+\.)*\d+)[.)]?~+(ANY+)$`),
		bullet:       pattern(`^(~*)([-*•●▪◦‣]|\([a-zA-Z0-9]{1,3}\)|[a-zA-Z]\))~+(ANY+)$`),
		hours:        pattern(`~*[\[(]~*(\d+~*` + hourWord + `|[lL]))~*[\])]~*$`),
		hoursOnly:    pattern(`^~*[\[(]?~*(\d+~*` + hourWord + `))~*[\])]?~*$`),
		strong:       pattern(`^(ANY{2,70}?)~*(?:[–—]|~-~)~*(ANY+)$`),
		weak:         pattern(`^(ANY{2,70}?[A-Za-z)])-~+([A-Z0-9]ANY*)$`),
		colon:        pattern(`^([^:]{2,70}?):~+(ANY+)$`),
		and:          pattern(`^{and}~+`),
		trailingDash: pattern(`[-–—:]~*$`),
	}
}

// seen drops what nobody sees from each line, before the lines are read. A list mark or number that is left with
// nothing after it is a blank line: the old rules would make a topic of the mark itself.
func (g *grammar) seen(text string) string {
	// The old app takes U+0085 for a part of a word, so it stays beside one.
	keep := func(r rune) bool { return isSpace(r) || r == '\u0085' }
	lines := strings.Split(text, "\n")

	for index, line := range lines {
		lines[index] = visible(line, keep)
		if lines[index] != line && g.markOnly(lines[index]) {
			lines[index] = ""
		}
	}

	return strings.Join(lines, "\n")
}

// markOnly is true for a list mark or a number with nothing after it.
func (g *grammar) markOnly(line string) bool {
	const after = "x"

	probe := collapse(line) + " " + after

	if found := g.numberLine(probe); found != nil {
		return found[2] == after
	}

	found := g.bulletLine(probe)

	return len(found) > 3 && found[3] == after
}

// clean is the old app's: single spaces, and no punctuation at the end.
func clean(text string) string {
	return trim(strings.TrimRight(collapse(text), ".;,"))
}

// unitLine matches a unit heading. Looking at the first letter keeps long texts of short lines quick.
func (g *grammar) unitLine(line string) []string {
	start := strings.TrimLeftFunc(line, isSpace)
	if start == "" || !strings.ContainsRune("umcpbUMCPB", rune(start[0])) {
		return nil
	}

	return g.unit.FindStringSubmatch(line)
}

func (g *grammar) stopLine(line string) bool {
	start := strings.TrimLeftFunc(line, isSpace)

	return start != "" && strings.ContainsRune("acelrstACELRST", rune(start[0])) && g.stop.MatchString(line)
}

func (g *grammar) numberLine(line string) []string {
	start := strings.TrimLeftFunc(line, isSpace)
	if start == "" || start[0] < '0' || start[0] > '9' {
		return nil
	}

	return g.number.FindStringSubmatch(line)
}

func (g *grammar) bulletLine(line string) []string {
	start := strings.TrimLeftFunc(line, isSpace)
	first, size := utf8.DecodeRuneInString(start)
	lettered := len(start) > size && start[size] == ')'

	if start == "" || (!strings.ContainsRune("-*•●▪◦‣(", first) && !lettered) {
		return nil
	}

	return g.bullet.FindStringSubmatch(line)
}

// hourText is the hours of a unit as they are written.
type hourText = string

// withoutHours takes the hours in brackets off the end of a text, and returns the rest and the hours.
func (g *grammar) withoutHours(text string) (string, hourText) {
	end := strings.TrimRightFunc(text, isSpace)
	if !strings.HasSuffix(end, ")") && !strings.HasSuffix(end, "]") {
		return text, ""
	}

	found := g.hours.FindStringSubmatchIndex(text)
	if found == nil {
		return text, ""
	}

	return text[:found[0]], text[found[2]:found[3]]
}

func (g *grammar) hoursAlone(line string) string {
	start := strings.TrimLeftFunc(line, isSpace)
	if start == "" || !strings.ContainsRune("0123456789[(", rune(start[0])) {
		return ""
	}

	if found := g.hoursOnly.FindStringSubmatch(line); found != nil {
		return found[1]
	}

	return ""
}

func (g *grammar) detect(text string) Mode {
	lines, listed, long := 0, 0, 0

	for line := range strings.SplitSeq(text, "\n") {
		line = trim(line)
		if line == "" || g.unitLine(line) != nil {
			continue
		}

		lines++

		if g.numberLine(line) != nil || g.bulletLine(line) != nil {
			listed++
		}

		if length(line) > longLine || strings.Count(line, ",") >= manyCommas {
			long++
		}
	}

	if lines == 0 || float64(listed) >= float64(lines)/2 || float64(long) < float64(lines)/3 {
		return ModeLines
	}

	return ModeParagraph
}

// reading is one text being read.
type reading struct {
	g       *grammar
	draft   Draft
	stopped bool
	// buffer holds the lines of a paragraph until it ends.
	buffer      []string
	topicIndent int
}

// unit is the one that lines go into, or nil before the first.
func (r *reading) unit() *Unit {
	if len(r.draft.Units) == 0 {
		return nil
	}

	return &r.draft.Units[len(r.draft.Units)-1]
}

func (g *grammar) read(text string, mode Mode) Draft {
	draft := noDraft("")
	draft.Mode = mode
	r := &reading{g: g, draft: draft, stopped: false, buffer: nil, topicIndent: 0}
	lines := strings.Split(strings.ReplaceAll(text, "\r", ""), "\n")

	if !slices.ContainsFunc(lines, func(line string) bool { return g.unitLine(line) != nil }) {
		only := unitOf("", unitName(0), "", "")
		only.Flags = []Flag{{Code: FlagNoUnitHeadings, Text: ""}}
		r.draft.Units = []Unit{only}
	}

	for _, line := range lines {
		r.line(strings.ReplaceAll(line, "\t", "    "), mode)
	}

	r.flush()

	r.draft.SplitFromParagraphs = mode == ModeParagraph

	for index := range r.draft.Units {
		unit := &r.draft.Units[index]
		if len(unit.Topics) == 0 {
			unit.Flags = append(unit.Flags, Flag{Code: FlagNoTopics, Text: ""})
		}
	}

	narrowDraft(&r.draft)

	return r.draft
}

func (r *reading) line(line string, mode Mode) {
	if trim(line) == "" {
		return
	}

	if heading := r.g.unitLine(line); heading != nil {
		r.heading(heading)

		return
	}

	unit := r.unit()

	switch {
	case r.g.stopLine(line):
		r.flush()
		r.stopped = true
		r.skip(line, SkipNotContent)
	case r.stopped:
		r.skip(line, SkipPartOfNotContent)
	case unit == nil:
		r.skip(line, SkipBeforeFirstUnit)
	case mode == ModeParagraph:
		r.buffer = append(r.buffer, trim(line))
	default:
		r.listLine(unit, line)
	}
}

func (r *reading) skip(line string, reason SkipReason) {
	r.draft.Skipped = append(r.draft.Skipped, Skipped{Text: trim(line), Reason: reason})
}

func (r *reading) heading(found []string) {
	r.flush()
	r.stopped = false
	title, hours := r.g.withoutHours(found[2])
	label := r.g.trailingDash.ReplaceAllString(clean(found[1]), "")
	r.draft.Units = append(r.draft.Units, unitOf("", label, clean(title), hours))
}

// listLine reads one line of a unit in the lines mode.
func (r *reading) listLine(unit *Unit, line string) {
	if hours := r.g.hoursAlone(line); hours != "" {
		unit.Hours = hours

		return
	}

	if found := r.g.numberLine(line); found != nil {
		depth := strings.Count(found[1], ".") + 1

		switch {
		case depth >= subtopicDepth && len(unit.Topics) > 0:
			addLine(&unit.Topics[len(unit.Topics)-1], found[2])
		case depth >= numberedDepth:
			unit.Topics = append(unit.Topics, topicOf(clean(found[2]), found[1], ""))
		default:
			unit.Topics = append(unit.Topics, topicOf(clean(found[2]), "", ""))
		}

		return
	}

	if found := r.g.bulletLine(line); found != nil {
		r.bulleted(unit, length(found[1]), found[2], found[3])

		return
	}

	rest, hours := r.g.withoutHours(line)
	if hours != "" {
		unit.Hours = hours
	}

	if clean(rest) != "" {
		unit.Topics = append(unit.Topics, topicOf(clean(rest), "", ""))
	}
}

func (r *reading) bulleted(unit *Unit, indent int, mark, title string) {
	if len(unit.Topics) > 0 && (indent > r.topicIndent+1 || mark == "◦" || mark == "‣") {
		addLine(&unit.Topics[len(unit.Topics)-1], title)

		return
	}

	r.topicIndent = indent

	unit.Topics = append(unit.Topics, topicOf(clean(title), "", ""))
}

// flush reads the paragraph that has been gathered.
func (r *reading) flush() {
	unit := r.unit()
	if unit == nil || len(r.buffer) == 0 {
		r.buffer = nil

		return
	}

	joined, hours := r.g.withoutHours(strings.Join(r.buffer, " "))
	if hours != "" {
		unit.Hours = hours
	}

	unit.Topics = append(unit.Topics, r.g.paragraph(joined)...)
	r.buffer = nil
}

// sentences splits at the spaces that follow a full stop and come before a capital.
func sentences(text string) []string {
	var out []string

	start, from := 0, 0

	for {
		at := strings.IndexByte(text[from:], '.')
		if at < 0 {
			return append(out, text[start:])
		}

		stop := from + at + 1
		rest := strings.TrimLeftFunc(text[stop:], isSpace)
		next := len(text) - len(rest)

		if next > stop && rest != "" && rest[0] >= 'A' && rest[0] <= 'Z' {
			out = append(out, text[start:stop])
			start = next
		}

		from = stop
	}
}

// paragraph splits running text into topics. A heading before a colon or a dash becomes the group of what follows.
func (g *grammar) paragraph(text string) []Topic {
	var topics []Topic

	group := ""

	for _, raw := range sentences(text) {
		rest := clean(raw)
		if rest == "" {
			continue
		}

		if found := g.colon.FindStringSubmatch(rest); found != nil {
			group, rest = clean(found[1]), found[2]
		}

		topics, group = g.sentence(topics, rest, group)
	}

	return topics
}

// sentence adds the topics of one sentence, or of what is left of it, and returns the group that holds from here on.
func (g *grammar) sentence(topics []Topic, rest, group string) ([]Topic, string) {
	// A strong dash at the start names the group for this list.
	if head, tail, dashed := dashed(g.strong, rest); dashed && !strings.Contains(head, ",") {
		items := g.items(tail)
		if len(items) <= 1 {
			return append(topics, withLines(head, group, items)), group
		}

		group, rest = head, tail
	}

	for _, item := range g.items(rest) {
		topics = append(topics, g.item(item, group))
	}

	return topics, group
}

func withLines(title, group string, lines []string) Topic {
	topic := topicOf(clean(title), "", group)
	for _, line := range lines {
		addLine(&topic, line)
	}

	return topic
}

// item is one topic of a list, which a dash may split into topic and subtopic. A strong dash counts before a weak one,
// which is one as in "Switching- Circuit". A hyphen inside a word never splits.
func (g *grammar) item(text, group string) Topic {
	head, tail, found := dashed(g.strong, text)
	if !found {
		head, tail, found = dashed(g.weak, text)
	}

	if !found || strings.Contains(head, ",") || length(tail) >= longestSubtitle {
		return topicOf(clean(text), "", group)
	}

	return withLines(head, group, []string{tail})
}

// listText is what a heading introduces.
type listText = string

// dashed finds a dash that introduces a list, and returns what stands before and after it.
func dashed(dash *regexp.Regexp, text string) (string, listText, bool) {
	if match := dash.FindStringSubmatch(text); match != nil {
		return clean(match[1]), match[2], true
	}

	return "", "", false
}

// items splits a list at its commas and semicolons, or, when it has none but several strong dashes, at the dashes.
func (g *grammar) items(text string) []string {
	items := g.splitTopLevel(text)
	if len(items) != 1 {
		return items
	}

	parts := dashesBetweenSpaces(text)
	if len(parts) == 1 {
		return items
	}

	out := make([]string, 0, len(parts))

	for _, part := range parts {
		if part = clean(part); part != "" {
			out = append(out, part)
		}
	}

	return out
}

// dashesBetweenSpaces splits at an en or em dash with a space on each side.
func dashesBetweenSpaces(text string) []string {
	var parts []string

	runes := []rune(text)
	start := 0

	for index := 1; index+1 < len(runes); index++ {
		dash := runes[index] == '–' || runes[index] == '—'
		if dash && index > start && isSpace(runes[index-1]) && isSpace(runes[index+1]) {
			parts = append(parts, string(runes[start:index-1]))
			start = index + afterDash
			index++
		}
	}

	return append(parts, string(runes[start:]))
}

// splitTopLevel splits at commas and semicolons that are not inside brackets.
func (g *grammar) splitTopLevel(text string) []string {
	var parts []string

	depth, start := 0, 0

	for index, letter := range text {
		depth = max(0, depth+nesting(letter))

		if depth == 0 && (letter == ',' || letter == ';') {
			parts = append(parts, text[start:index])
			start = index + 1
		}
	}

	parts = append(parts, text[start:])
	out := make([]string, 0, len(parts))

	for _, part := range parts {
		if part = g.and.ReplaceAllString(clean(part), ""); part != "" {
			out = append(out, part)
		}
	}

	return out
}

// nesting is how a character changes the depth of brackets.
func nesting(letter rune) int {
	switch letter {
	case '(', '[':
		return 1
	case ')', ']':
		return -1
	default:
		return 0
	}
}

func narrowDraft(draft *Draft) {
	for index := range draft.Skipped {
		draft.Skipped[index].Text = narrow(draft.Skipped[index].Text)
	}

	for index := range draft.Units {
		unit := &draft.Units[index]
		unit.Label, unit.Title, unit.Hours = narrow(unit.Label), narrow(unit.Title), narrow(unit.Hours)

		for inner := range unit.Topics {
			topic := &unit.Topics[inner]
			topic.Title, topic.Group, topic.Number = narrow(topic.Title), narrow(topic.Group), narrow(topic.Number)

			for last := range topic.Subtopics {
				topic.Subtopics[last].Title = narrow(topic.Subtopics[last].Title)
			}
		}
	}
}

// unitName is the label of a unit that was given none.
func unitName(index int) string { return "Unit " + strconv.Itoa(index+1) }
