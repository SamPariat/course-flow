// Package material holds the notes and links that owners and editors add to a course.
package material

import (
	"time"
	"uuid"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
)

// Kind is what a material is. All but KindNote are links.
type Kind string

// The kinds.
const (
	KindNote   Kind = "note"
	KindPDF    Kind = "pdf"
	KindSlides Kind = "slides"
	KindImage  Kind = "image"
	KindPage   Kind = "page"
)

// Material is one note or link in a course.
type Material struct {
	ID       uuid.UUID
	CourseID string
	Kind     Kind
	Title    string
	// URL is for links and Markdown for notes. The other one is empty.
	URL       string
	Markdown  string
	Published bool
	// Version goes up when the title, the link or the text changes.
	Version   int
	UpdatedAt time.Time
	// DeletedAt is nil for what is not deleted.
	DeletedAt *time.Time
}

// Status is how far a student is with something.
type Status string

// The statuses.
const (
	StatusNotStarted Status = "not_started"
	StatusInProgress Status = "in_progress"
	StatusCompleted  Status = "completed"
)

// InLibrary is published material as one student sees it.
type InLibrary struct {
	Material Material
	Course   access.Course
	Status   Status
}

const (
	// MostInCourse is how much one course holds, deleted material aside.
	MostInCourse = 500
	// KeepDeleted is how long deleted material can be brought back.
	KeepDeleted = 30 * 24 * time.Hour
)

// Direction is which way material moves: one place up or down.
type Direction string

// The directions.
const (
	Up   Direction = "up"
	Down Direction = "down"
)
