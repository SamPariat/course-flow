package invites

import (
	"context"
	"fmt"
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// The limits of an uploaded list, and the mark some programs put in front of a file.
const (
	mostLines      = 500
	longestUpload  = 200_000
	byteOrderMark  = "\xef\xbb\xbf"
	columnNotGiven = -1
)

// UploadProblem is why a line of a list cannot be invited.
type UploadProblem string

// The problems, as the schema names them.
const (
	LineUnreadable UploadProblem = "LINE_UNREADABLE"
	EmailMissing   UploadProblem = "EMAIL_MISSING"
	EmailWrong     UploadProblem = "EMAIL_WRONG"
	EmailTwice     UploadProblem = "EMAIL_TWICE"
	AlreadyJoined  UploadProblem = "ALREADY_JOINED"
	NameTooLong    UploadProblem = "NAME_TOO_LONG"
	CourseUnknown  UploadProblem = "COURSE_UNKNOWN"
)

// UploadRow is one line of the file. It can be invited when there are no problems.
type UploadRow struct {
	// Line is where it is in the file, counting the heading as 1.
	Line        int
	Email       string
	DisplayName string
	// Courses are those named on the line that exist.
	Courses  []access.Course
	Problems []UploadProblem
}

// PreviewPeopleUploadInput is the text of a file.
type PreviewPeopleUploadInput struct {
	Viewer access.Viewer
	CSV    string
}

// PreviewPeopleUpload reads a list of people and says what is wrong with it. It saves nothing.
type PreviewPeopleUpload struct {
	app        ports.AppDatabase
	authorizer ports.Authorizer
}

// NewPreviewPeopleUpload returns the use case.
func NewPreviewPeopleUpload(app ports.AppDatabase, authorizer ports.Authorizer) *PreviewPeopleUpload {
	return &PreviewPeopleUpload{app: app, authorizer: authorizer}
}

// Execute returns one row for each line that has something on it.
func (u *PreviewPeopleUpload) Execute(ctx context.Context, in PreviewPeopleUploadInput) ([]UploadRow, error) {
	var rows []UploadRow

	err := write(ctx, u.app, u.authorizer, in.Viewer, func(ctx context.Context, store ports.AppStore) error {
		lines, err := readList(in.CSV)
		if err != nil {
			return err
		}

		rows, err = judge(ctx, store, lines)

		return err
	})
	if err != nil {
		return nil, fmt.Errorf("preview upload: %w", err)
	}

	return rows, nil
}

// line is one line of the file, as written. Of an unreadable one only the number is known.
type line struct {
	number     int
	unreadable bool
	email      string
	name       string
	courses    []string
}

// columns says where each thing is, going by the heading.
type columns struct {
	email   int
	name    int
	courses int
}

func wrongList(rule string) error {
	return refusal.InputError{Fields: []refusal.Field{{Field: "csv", Rule: rule}}}
}

// readList reads each line on its own, so that one with a fault does not take others with it.
func readList(text string) ([]line, error) {
	if utf8.RuneCountInString(text) > longestUpload {
		return nil, wrongList(refusal.RuleTooLong)
	}

	written := splitLines(strings.TrimPrefix(text, byteOrderMark))

	first := slices.IndexFunc(written, func(one string) bool { return strings.TrimSpace(one) != "" })
	if first < 0 {
		return nil, wrongList(refusal.RuleRequired)
	}

	comma := separator(written[first])

	heading := splitLine(written[first], comma)
	at := findColumns(heading.cells)

	if heading.fault != noFault || at.email == columnNotGiven {
		return nil, wrongList(refusal.RuleFormat)
	}

	return readLines(written, first+1, comma, at)
}

// splitLines cuts the text at every kind of line end: \n, \r\n, and the lone \r of older programs.
func splitLines(text string) []string {
	return strings.Split(strings.ReplaceAll(strings.ReplaceAll(text, "\r\n", "\n"), "\r", "\n"), "\n")
}

// separator takes semicolons for commas when the heading has only those: Excel does that where a comma is the decimal
// sign.
func separator(heading string) string {
	if strings.Contains(heading, ";") && !strings.Contains(heading, ",") {
		return ";"
	}

	return ","
}

func findColumns(heading []string) columns {
	names := make([]string, len(heading))
	for index, name := range heading {
		names[index] = strings.ToLower(strings.TrimSpace(name))
	}

	return columns{
		email:   slices.Index(names, "email"),
		name:    slices.Index(names, "name"),
		courses: slices.Index(names, "courses"),
	}
}

func readLines(written []string, from int, comma string, at columns) ([]line, error) {
	var (
		lines []line
		cells quotedCells
	)

	for index := from; index < len(written); index++ {
		split := splitLine(written[index], comma)
		inside := cells.holds(written, index, split.fault)
		next := line{
			number: index + 1, unreadable: inside || split.fault != noFault, email: "", name: "", courses: nil,
		}

		if !next.unreadable {
			if strings.TrimSpace(strings.Join(split.cells, "")) == "" {
				continue
			}

			next.email = cell(split.cells, at.email)
			next.name = oneLine(cell(split.cells, at.name))
			next.courses = strings.Fields(cell(split.cells, at.courses))
		}

		if len(lines) == mostLines {
			return nil, wrongList(refusal.RuleTooLong)
		}

		lines = append(lines, next)
	}

	return lines, nil
}

// quotedCells finds the lines that belong to a cell written over several of them. Nothing on those lines is a person,
// whatever it looks like.
type quotedCells struct {
	// last is the line that closes the cell being read.
	last int
	// noneCloses is set once no later line could close a cell, so that the rest of the file is searched only once.
	noneCloses bool
}

// holds reports whether the line is part of such a cell. A cell that is not closed on its line goes on to the next
// line with an odd number of quotes. When there is none, it was a stray quote and takes no other line with it.
func (q *quotedCells) holds(written []string, index int, found fault) bool {
	if index <= q.last {
		return true
	}

	if found != unclosed || q.noneCloses {
		return false
	}

	ahead := slices.IndexFunc(written[index+1:], func(one string) bool { return strings.Count(one, `"`)%2 == 1 })
	if ahead < 0 {
		q.noneCloses = true

		return false
	}

	q.last = index + 1 + ahead

	return true
}

// fault is why a line cannot be read.
type fault int

const (
	noFault fault = iota
	// unclosed is a quoted cell without its closing quote.
	unclosed
	// overrun is something behind the closing quote of a cell.
	overrun
)

type cellsOfLine struct {
	cells []string
	fault fault
}

// splitLine cuts one line into its cells. It reads on behind a cell with something after its closing quote, to see
// whether a later cell of the line is left open.
func splitLine(text, comma string) cellsOfLine {
	split := cellsOfLine{cells: nil, fault: noFault}

	for rest, more := text, true; more; {
		next := takeCell(strings.TrimLeftFunc(rest, unicode.IsSpace), comma)
		if next.fault != noFault {
			split.fault = next.fault
		}

		split.cells = append(split.cells, next.value)
		rest, more = next.rest, next.more
	}

	return split
}

// taken is the first cell of what is left of a line.
type taken struct {
	value string
	rest  string
	// more is true when another cell follows.
	more  bool
	fault fault
}

// takeCell reads one cell. A quote inside a cell that does not start with one is read as written.
func takeCell(text, comma string) taken {
	quoted, found := strings.CutPrefix(text, `"`)
	if found {
		return takeQuoted(quoted, comma)
	}

	value, rest, more := strings.Cut(text, comma)

	return taken{value: value, rest: rest, more: more, fault: noFault}
}

// takeQuoted reads what follows an opening quote, up to the closing one. Two quotes stand for one. The cell is copied
// once, however many quotes it holds.
func takeQuoted(text, comma string) taken {
	end := closingQuote(text)
	if end < 0 {
		return taken{value: "", rest: "", more: false, fault: unclosed}
	}

	behind, rest, more := strings.Cut(text[end+1:], comma)
	if strings.TrimSpace(behind) != "" {
		return taken{value: "", rest: rest, more: more, fault: overrun}
	}

	return taken{value: strings.ReplaceAll(text[:end], `""`, `"`), rest: rest, more: more, fault: noFault}
}

// closingQuote is where the first quote without a second behind it is, or -1.
func closingQuote(text string) int {
	for from := 0; ; {
		found := strings.IndexByte(text[from:], '"')
		if found < 0 {
			return -1
		}

		at := from + found
		if !strings.HasPrefix(text[at+1:], `"`) {
			return at
		}

		from = at + len(`""`)
	}
}

// cell is empty for a column that the file or the line does not have.
func cell(record []string, column int) string {
	if column == columnNotGiven || column >= len(record) {
		return ""
	}

	return strings.TrimSpace(record[column])
}

// oneLine turns line breaks and runs of spaces into one space, and drops what a name may not hold. A name of which
// nothing can be seen is no name.
func oneLine(text string) string {
	return identity.CleanName(strings.Join(strings.Fields(text), " "))
}

// judge looks up the courses and the addresses that have joined, and names every problem.
func judge(ctx context.Context, store ports.AppStore, lines []line) ([]UploadRow, error) {
	courses, err := store.ListCourses(ctx)
	if err != nil {
		return nil, fmt.Errorf("list courses: %w", err)
	}

	joined, err := store.JoinedEmails(ctx, addresses(lines))
	if err != nil {
		return nil, fmt.Errorf("find who has joined: %w", err)
	}

	rows := make([]UploadRow, 0, len(lines))
	seen := map[identity.Email]bool{}

	for _, written := range lines {
		if written.unreadable {
			rows = append(rows, UploadRow{
				Line: written.number, Email: "", DisplayName: "",
				Courses: []access.Course{}, Problems: []UploadProblem{LineUnreadable},
			})

			continue
		}

		row := UploadRow{
			Line: written.number, Email: written.email, DisplayName: written.name,
			Courses: []access.Course{}, Problems: []UploadProblem{},
		}
		row.judgeEmail(seen, joined)

		if utf8.RuneCountInString(written.name) > identity.LongestDisplayName {
			row.Problems = append(row.Problems, NameTooLong)
		}

		row.judgeCourses(written.courses, courses)
		rows = append(rows, row)
	}

	return rows, nil
}

func addresses(lines []line) []identity.Email {
	var emails []identity.Email

	for _, written := range lines {
		if email, err := identity.ParseEmail(written.email); err == nil && !slices.Contains(emails, email) {
			emails = append(emails, email)
		}
	}

	return emails
}

func (r *UploadRow) judgeEmail(seen map[identity.Email]bool, joined []identity.Email) {
	email, err := identity.ParseEmail(r.Email)

	switch {
	case r.Email == "":
		r.Problems = append(r.Problems, EmailMissing)
	case err != nil:
		r.Problems = append(r.Problems, EmailWrong)
	default:
		r.Email = email.Reveal()

		if seen[email] {
			r.Problems = append(r.Problems, EmailTwice)
		}

		if slices.Contains(joined, email) {
			r.Problems = append(r.Problems, AlreadyJoined)
		}

		seen[email] = true
	}
}

func (r *UploadRow) judgeCourses(asked []string, known []access.Course) {
	unknown := false

	for _, id := range asked {
		index := slices.IndexFunc(known, func(course access.Course) bool { return course.ID == id })

		switch {
		case index < 0:
			unknown = true
		case !slices.Contains(r.Courses, known[index]):
			r.Courses = append(r.Courses, known[index])
		default:
		}
	}

	if unknown {
		r.Problems = append(r.Problems, CourseUnknown)
	}
}
