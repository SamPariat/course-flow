package view

import (
	"time"
	"uuid"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/study"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/syllabus"
)

// Syllabus is a subject's syllabus as the person asking sees it. Its lists are never nil.
type Syllabus struct {
	Syllabus syllabus.Syllabus
	Subject  Subject
	// Repeats are the topics that a unit lists more than once.
	Repeats []syllabus.Repeat
	// Mine holds what the person recorded about each topic, by topic id. It is nil where the syllabus was not read with
	// the person's own things: study.ReadTopicStates has them then.
	Mine map[string]TopicState
}

// TopicState is what a person recorded about one topic.
type TopicState struct {
	Status study.Status
	// CompletedAt is nil unless the status is completed.
	CompletedAt     *time.Time
	Priority        study.Priority
	EstimateMinutes int
	// Review is nil while the topic is not in review.
	Review           *study.Review
	Bookmarked       bool
	HasNote          bool
	HasStudyMaterial bool
}

// TopicRef is a topic with what the person recorded about it.
type TopicRef struct {
	Topic syllabus.Topic
	Mine  TopicState
}

// UnitName is a unit without its topics.
type UnitName struct {
	ID    string
	Label string
	Title string
}

// MySubject is a subject as the person asking has it.
type MySubject struct {
	ID string
	// Name and Short are the person's own when they changed them.
	Name  string
	Short string
	Slot  int
	Own   bool
	// Syllabus is nil when it has none.
	Syllabus *Syllabus
	// ReceivedID is empty when there is no document to import.
	ReceivedID     string
	UnitCount      int
	TopicCount     int
	CompletedCount int
	// CompletedPercent is 0 to 100, not rounded.
	CompletedPercent float64
	Marks            Marks
	Footprint        study.Footprint
	CanEditSyllabus  bool
}

// Note is what a person wrote about a topic.
type Note struct {
	Text      string
	Version   int
	UpdatedAt time.Time
}

// RelatedTopic is a topic that study material points at.
type RelatedTopic struct {
	ID string
	// Topic is nil when it is in no syllabus of the person any more. Its own StudyMaterial lists ids only: the Topic of
	// each of those is nil.
	Topic *StudyTopic
}

// StudyMaterial is what a person wrote about a topic. Its lists are never nil.
type StudyMaterial struct {
	Version     int
	Objectives  []string
	Notes       string
	Definitions []study.Definition
	Equations   []study.Equation
	Diagrams    []study.Diagram
	Examples    []study.Example
	Solved      []study.Solved
	Related     []RelatedTopic
	UpdatedAt   time.Time
}

// StudyTopic is one topic with its place in the syllabus, and what the person wrote about it.
type StudyTopic struct {
	Topic   syllabus.Topic
	Mine    TopicState
	Subject *MySubject
	Unit    UnitName
	// Previous and Next are nil at the ends.
	Previous *TopicRef
	Next     *TopicRef
	// Note is nil when there is none.
	Note *Note
	// Complete is false for a topic of a list: Source and StudyMaterial are then left out, whether there are any or
	// not, and study.ReadStudyTopic has them.
	Complete bool
	// Source is the words of the syllabus that it was read from, or empty.
	Source string
	// StudyMaterial is nil when there is none.
	StudyMaterial *StudyMaterial
}

// Work is one assignment or test.
type Work struct {
	ID   uuid.UUID
	Kind study.WorkKind
	// Title, and Date such as 2026-12-19.
	Title string
	Date  string
	// Marks and OutOf are nil until they are set.
	Marks   *float64
	OutOf   *float64
	Done    bool
	Overdue bool
}

// Marks are the work of one subject and its totals.
type Marks struct {
	// Work is by day and then by title, never nil.
	Work  []Work
	Got   float64
	OutOf float64
	// Percent is nil while nothing is marked.
	Percent *int
}

// Playlist is the videos of a playlist and their sums.
type Playlist struct {
	// Videos is never nil.
	Videos []study.Video
	Totals study.PlaylistTotals
}

// Resource is one thing in a person's own library.
type Resource struct {
	// Resource has its texts, numbers and times. Its SubjectID, UnitID, TopicID and Videos are what is stored: show
	// what stands below instead.
	Resource study.Resource
	Subject  *MySubject
	// Unit and Topic are nil when there is none to show.
	Unit  *UnitName
	Topic *TopicRef
	// Playlist is nil for everything but a playlist. A playlist has no minutes.
	Playlist   *Playlist
	Bookmarked bool
}
