// Package received holds the syllabus documents that came with CourseFlow. tools/legacy-export writes syllabi.json.
package received

import (
	_ "embed"
	"encoding/json"
	"fmt"
	"time"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/syllabus"
)

//go:embed syllabi.json
var file []byte

// Library implements ports.ReceivedSyllabi.
type Library struct {
	documents []document
}

type document struct {
	ID         string   `json:"id"`
	SubjectID  string   `json:"subjectId"`
	Label      string   `json:"label"`
	FileName   string   `json:"fileName"`
	ReceivedOn string   `json:"receivedOn"`
	Format     string   `json:"format"`
	Meta       meta     `json:"meta"`
	Method     string   `json:"method"`
	RawText    string   `json:"rawText"`
	Readings   []string `json:"readings"`
	Units      []unit   `json:"units"`
}

type meta struct {
	Code string `json:"code"`
}

type unit struct {
	ID     string  `json:"id"`
	Label  string  `json:"label"`
	Title  string  `json:"title"`
	Hours  string  `json:"hours"`
	Topics []topic `json:"topics"`
}

type topic struct {
	ID        string     `json:"id"`
	Number    string     `json:"number"`
	Title     string     `json:"title"`
	Group     string     `json:"group"`
	Flags     []string   `json:"flags"`
	Subtopics []subtopic `json:"subtopics"`
}

type subtopic struct {
	ID    string `json:"id"`
	Title string `json:"title"`
}

// New reads the documents that are built into the binary.
func New() (*Library, error) {
	library := &Library{documents: nil}
	if err := json.Unmarshal(file, &library.documents); err != nil {
		return nil, fmt.Errorf("read the received syllabi: %w", err)
	}

	return library, nil
}

// OfSubject implements ports.ReceivedSyllabi. Each call builds its own copy.
func (l *Library) OfSubject(subjectID string) []syllabus.Received {
	var found []syllabus.Received

	for index := range l.documents {
		if l.documents[index].SubjectID == subjectID {
			found = append(found, l.documents[index].toDomain())
		}
	}

	return found
}

func (d *document) toDomain() syllabus.Received {
	return syllabus.Received{
		ID:        d.ID,
		SubjectID: d.SubjectID,
		Source: syllabus.Source{
			Kind:     syllabus.KindReceived,
			Label:    d.Label,
			FileName: d.FileName,
			Code:     d.Meta.Code,
			RawText:  d.RawText,
			Readings: append([]string(nil), d.Readings...),
			// It has no moment of its own: whoever imports it says when.
			ImportedAt: time.Time{},
		},
		ReceivedOn: d.ReceivedOn,
		Format:     syllabus.Format(d.Format),
		Method:     d.Method,
		Units:      each(d.Units, (*unit).toDomain),
	}
}

func (u *unit) toDomain() syllabus.Unit {
	return syllabus.Unit{
		ID: u.ID, Label: u.Label, Title: u.Title, Hours: u.Hours, Flags: nil, Topics: each(u.Topics, (*topic).toDomain),
	}
}

func (t *topic) toDomain() syllabus.Topic {
	return syllabus.Topic{
		ID: t.ID, Number: t.Number, Title: t.Title, Group: t.Group, AddedByHand: false,
		// The old app's flags are its own words.
		Flags: each(t.Flags, func(text *string) syllabus.Flag {
			return syllabus.Flag{Code: syllabus.FlagNote, Text: *text}
		}),
		Subtopics: each(t.Subtopics, func(line *subtopic) syllabus.Subtopic {
			return syllabus.Subtopic{ID: line.ID, Title: line.Title, Flags: nil}
		}),
	}
}

// each converts a list. None is nil.
func each[From, To any](from []From, convert func(one *From) To) []To {
	if len(from) == 0 {
		return nil
	}

	made := make([]To, 0, len(from))
	for index := range from {
		made = append(made, convert(&from[index]))
	}

	return made
}
