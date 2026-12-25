// Package study holds what a student has for themselves: their subjects, and what they recorded and wrote about topics.
package study

import (
	"time"
	"uuid"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/syllabus"
)

// Status is how far somebody is with a topic or a resource.
type Status string

// The statuses.
const (
	NotStarted Status = "not_started"
	InProgress Status = "in_progress"
	Completed  Status = "completed"
)

// Priority is how much something matters to the person.
type Priority string

// The priorities.
const (
	PriorityHigh   Priority = "high"
	PriorityNormal Priority = "normal"
	PriorityLow    Priority = "low"
)

// Limits for each person.
const (
	MostSubjects        = 50
	MostWork            = 500
	MostResources       = 1_000
	MostVideos          = 500
	MostItems           = 100
	MostLettersOfOne    = 1_000
	MostMaterialLetters = 200_000
	// MostEstimates is how many figures an estimate remembers. The first one and the newest stay.
	MostEstimates = 50
)

// Subject is a subject as a person has it: a shared one that a course of theirs belongs to, or one of their own.
type Subject struct {
	ID string
	// Name and Short are the person's own when they changed them.
	Name  string
	Short string
	Slot  int
	// Own is true for one that they added.
	Own bool
	// Hidden is true for a shared one that they deleted for themselves.
	Hidden bool
}

// Estimate is how long somebody expected a topic to take, and since when.
type Estimate struct {
	Minutes int
	At      time.Time
}

// TopicState is what a person recorded about one topic. Each part has the time it was last set, zero when it never was:
// merging looks at each by itself.
type TopicState struct {
	Status      Status
	CompletedAt time.Time
	StatusAt    time.Time

	Priority   Priority
	PriorityAt time.Time

	// Estimates are from old to new. The first is the default at the time they first changed it.
	Estimates []Estimate

	InReview bool
	// Revised holds each time it was revised.
	Revised  []time.Time
	ReviewAt time.Time

	// BookmarkedAt is zero when it is not bookmarked.
	BookmarkedAt time.Time
	BookmarkAt   time.Time
}

// Note is what a person wrote about a topic. An empty text is no note, but its version goes on.
type Note struct {
	Text      string
	Version   int
	UpdatedAt time.Time
}

// Material is the study material that a person wrote about a topic. When it is empty its version goes on.
type Material struct {
	Version     int
	Objectives  []string
	Notes       string
	Definitions []Definition
	Equations   []Equation
	Diagrams    []Diagram
	Examples    []Example
	Solved      []Solved
	Related     []string
	UpdatedAt   time.Time
}

// Definition is a term and what it means.
type Definition struct {
	ID         uuid.UUID
	Term       string
	Definition string
}

// Equation is written in LaTeX.
type Equation struct {
	ID      uuid.UUID
	Latex   string
	Caption string
}

// Diagram is a caption with a link, a picture on the person's device, or both.
type Diagram struct {
	ID              uuid.UUID
	Caption         string
	URL             string
	PictureOnDevice bool
}

// Example is a worked example.
type Example struct {
	ID    uuid.UUID
	Title string
	Body  string
}

// Solved is a problem with its solution.
type Solved struct {
	ID       uuid.UUID
	Problem  string
	Solution string
}

// Written is everything about one topic, as it is stored under that topic's id.
type Written struct {
	State    TopicState
	Note     Note
	Material Material
}

// Became is one topic that was merged into another.
type Became struct {
	Topic string
	Into  string
	At    time.Time
}

// Place is one topic with where it stands.
type Place struct {
	Subject  Subject
	Unit     syllabus.Unit
	Topic    syllabus.Topic
	Previous *syllabus.Topic
	Next     *syllabus.Topic
}

// WorkKind is what kind of assignment or test it is.
type WorkKind string

// The kinds.
const (
	WorkAssignment WorkKind = "assignment"
	WorkQuiz       WorkKind = "quiz"
	WorkMidsem     WorkKind = "midsem"
	WorkEndsem     WorkKind = "endsem"
	WorkLab        WorkKind = "lab"
	WorkOther      WorkKind = "other"
)

// Work is one assignment or test. Marks are in hundredths, so they add up exactly.
type Work struct {
	ID        uuid.UUID
	SubjectID string
	Kind      WorkKind
	Title     string
	// Day is such as 2026-12-19.
	Day   string
	Marks *int
	OutOf *int
	Done  bool
}

// ResourceType is what kind of thing it is.
type ResourceType string

// The types.
const (
	ResourceVideo     ResourceType = "video"
	ResourcePlaylist  ResourceType = "playlist"
	ResourceBook      ResourceType = "book"
	ResourceReading   ResourceType = "reading"
	ResourcePDF       ResourceType = "pdf"
	ResourceQuestions ResourceType = "questions"
	ResourceRevision  ResourceType = "revision"
	ResourceCustom    ResourceType = "custom"
)

// Resource is one thing in a person's own library. Empty texts and zeros are not set.
type Resource struct {
	ID        uuid.UUID
	Type      ResourceType
	Title     string
	SubjectID string
	UnitID    string
	TopicID   string
	URL       string
	FileName  string
	Minutes   *int
	Chapter   string
	Pages     int
	Questions int
	Priority  Priority
	Status    Status
	Notes     string
	// Videos are only for a playlist.
	Videos       []Video
	BookmarkedAt time.Time
	CreatedAt    time.Time
	UpdatedAt    time.Time
}

// Video is one of a playlist.
type Video struct {
	ID      uuid.UUID
	Title   string
	Seconds int
	URL     string
	Watched bool
}
