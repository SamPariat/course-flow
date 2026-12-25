// Package syllabus holds the units and topics of a subject, how they are read from text, and how they change.
package syllabus

import "time"

// Kind says where a syllabus came from.
type Kind string

// The kinds.
const (
	KindReceived Kind = "received"
	KindPasted   Kind = "pasted"
	KindFile     Kind = "file"
	KindJSON     Kind = "json"
	KindManual   Kind = "manual"
)

// Source is what a syllabus was made from. An empty text means there is none.
type Source struct {
	Kind     Kind
	Label    string
	FileName string
	Code     string
	RawText  string
	Readings []string
	// ReceivedID is the document's, for KindReceived.
	ReceivedID string
	ImportedAt time.Time
}

// Syllabus is a subject's units and topics.
type Syllabus struct {
	SubjectID string
	// Version goes up by one with every change, also over a removal.
	Version   int
	Source    Source
	UpdatedAt time.Time
	// Edited is true once it was changed by hand after an import.
	Edited bool
	Units  []Unit
}

// Unit is one unit. Its id, and those of topics and subtopics, are unique inside the subject and never used again for
// something else.
type Unit struct {
	ID     string
	Label  string
	Title  string
	Hours  string
	Flags  []Flag
	Topics []Topic
}

// Topic is one topic.
type Topic struct {
	ID     string
	Number string
	Title  string
	// Group is the heading it stands under inside its unit.
	Group       string
	AddedByHand bool
	// Source is the words it was read from. A stored syllabus is read without them: StudyStore.FindTopicSource has them.
	Source    string
	Flags     []Flag
	Subtopics []Subtopic
}

// Subtopic is one line under a topic.
type Subtopic struct {
	ID    string
	Title string
	Flags []Flag
}

// FlagCode is why something should be checked.
type FlagCode string

// The codes.
const (
	FlagNoUnitHeadings FlagCode = "no_unit_headings"
	FlagNoTopics       FlagCode = "no_topics"
	FlagNote           FlagCode = "note"
)

// Flag is something to check against the syllabus. Text is only for FlagNote.
type Flag struct {
	Code FlagCode
	Text string
}

// Merge is one merging of repeated topics, with what is needed to take it back.
type Merge struct {
	// Version is the one it gave the syllabus. It can be undone only while that is still the version.
	Version int
	// Before is the syllabus as it was.
	Before Syllabus
	// Into maps the id of each copy to the topic it became.
	Into map[string]string
}

// Mode is how a text is read.
type Mode string

// The modes.
const (
	ModeAuto      Mode = "auto"
	ModeLines     Mode = "lines"
	ModeParagraph Mode = "paragraph"
	ModeJSON      Mode = "json"
)

// Problem is why a text gives no draft.
type Problem string

// The problems. An empty Problem means there is none.
const (
	ProblemJSONUnreadable   Problem = "json_unreadable"
	ProblemJSONWithoutUnits Problem = "json_without_units"
	ProblemTooLarge         Problem = "too_large"
)

// SkipReason is why a line was not imported.
type SkipReason string

// The reasons.
const (
	SkipNotContent       SkipReason = "not_content"
	SkipPartOfNotContent SkipReason = "part_of_not_content"
	SkipBeforeFirstUnit  SkipReason = "before_first_unit"
)

// Skipped is a line that was not imported.
type Skipped struct {
	Text   string
	Reason SkipReason
}

// Draft is what a text would become. Its units, topics and subtopics have no ids.
type Draft struct {
	// Mode is how it was read, and never ModeAuto.
	Mode                Mode
	Problem             Problem
	SplitFromParagraphs bool
	Units               []Unit
	Skipped             []Skipped
}

// Format is what a received document was.
type Format string

// The formats.
const (
	FormatPDF   Format = "pdf"
	FormatImage Format = "image"
	FormatText  Format = "text"
)

// Received is a document that came with CourseFlow, already read. Its units have the ids of the old app.
type Received struct {
	ID        string
	SubjectID string
	Source    Source
	// ReceivedOn is a day, such as 2026-12-19.
	ReceivedOn string
	Format     Format
	// Method says in words how it was structured.
	Method string
	Units  []Unit
}

// The most that one syllabus holds.
const (
	MostUnits     = 100
	MostTopics    = 2_000
	MostSubtopics = 10_000
	// MostLetters is for every text of a syllabus together, as people count characters: labels, titles, hours, numbers,
	// groups, flag notes and readings. An import reads half as much, so it takes much work by hand to get there.
	// Without it a class that opens one syllabus could take all of the server's memory.
	MostLetters = 400_000
)
