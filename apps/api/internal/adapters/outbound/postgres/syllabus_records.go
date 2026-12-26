package postgres

import (
	"time"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/syllabus"
)

// The records are a syllabus as it is written to the tables, and, nested, as the last merge keeps the one before. The
// names are the columns'.

type flagRecord struct {
	Code string `json:"code"`
	Text string `json:"text"`
}

type unitRecord struct {
	ID       string        `json:"id"`
	Position int           `json:"position"`
	Label    string        `json:"label"`
	Title    string        `json:"title"`
	Hours    string        `json:"hours"`
	Flags    []flagRecord  `json:"flags"`
	Topics   []topicRecord `json:"topics,omitempty"`
}

//nolint:tagliatelle // These are the columns of the table.
type topicRecord struct {
	ID          string           `json:"id"`
	UnitID      string           `json:"unit_id"`
	Position    int              `json:"position"`
	Number      string           `json:"number"`
	Title       string           `json:"title"`
	Group       string           `json:"group_name"`
	AddedByHand bool             `json:"added_by_hand"`
	Flags       []flagRecord     `json:"flags"`
	Subtopics   []subtopicRecord `json:"subtopics,omitempty"`
}

//nolint:tagliatelle // These are the columns of the table.
type subtopicRecord struct {
	ID       string       `json:"id"`
	TopicID  string       `json:"topic_id"`
	Position int          `json:"position"`
	Title    string       `json:"title"`
	Flags    []flagRecord `json:"flags"`
}

// rows is a syllabus flattened, one list for each table. The lists are never nil: PostgreSQL reads "null" as no list,
// and a comparison with no list matches nothing.
type rows struct {
	units     []unitRecord
	topics    []topicRecord
	subtopics []subtopicRecord
}

// kept are the ids of the rows, by table.
type kept struct{ units, topics, subtopics []string }

func (r *rows) ids() kept {
	found := kept{
		units:     make([]string, 0, len(r.units)),
		topics:    make([]string, 0, len(r.topics)),
		subtopics: make([]string, 0, len(r.subtopics)),
	}

	for index := range r.units {
		found.units = append(found.units, r.units[index].ID)
	}

	for index := range r.topics {
		found.topics = append(found.topics, r.topics[index].ID)
	}

	for index := range r.subtopics {
		found.subtopics = append(found.subtopics, r.subtopics[index].ID)
	}

	return found
}

func flatten(units []unitRecord) rows {
	flat := rows{units: make([]unitRecord, 0, len(units)), topics: []topicRecord{}, subtopics: []subtopicRecord{}}

	for index := range units {
		unit := units[index]

		for position := range unit.Topics {
			topic := unit.Topics[position]
			flat.subtopics = append(flat.subtopics, topic.Subtopics...)
			topic.Subtopics = nil
			flat.topics = append(flat.topics, topic)
		}

		unit.Topics = nil
		flat.units = append(flat.units, unit)
	}

	return flat
}

// nest is flatten backwards. Each list is in its order already.
func nest(flat *rows) []unitRecord {
	topics := nestTopics(flat.topics, flat.subtopics)

	byUnit := map[string][]topicRecord{}
	for index := range topics {
		byUnit[topics[index].UnitID] = append(byUnit[topics[index].UnitID], topics[index])
	}

	units := make([]unitRecord, 0, len(flat.units))

	for index := range flat.units {
		unit := flat.units[index]
		unit.Topics = byUnit[unit.ID]
		units = append(units, unit)
	}

	return units
}

func nestTopics(topics []topicRecord, subtopics []subtopicRecord) []topicRecord {
	byTopic := map[string][]subtopicRecord{}
	for index := range subtopics {
		byTopic[subtopics[index].TopicID] = append(byTopic[subtopics[index].TopicID], subtopics[index])
	}

	for index := range topics {
		topics[index].Subtopics = byTopic[topics[index].ID]
	}

	return topics
}

func recordsOfFlags(flags []syllabus.Flag) []flagRecord {
	records := make([]flagRecord, 0, len(flags))
	for _, flag := range flags {
		records = append(records, flagRecord{Code: string(flag.Code), Text: flag.Text})
	}

	return records
}

// each converts a list. None is nil, as in a syllabus that was never stored.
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

func flagsOfRecords(records []flagRecord) []syllabus.Flag {
	return each(records, func(record *flagRecord) syllabus.Flag {
		return syllabus.Flag{Code: syllabus.FlagCode(record.Code), Text: record.Text}
	})
}

func recordsOfUnits(units []syllabus.Unit) []unitRecord {
	records := make([]unitRecord, 0, len(units))

	for index := range units {
		unit := &units[index]
		topics := make([]topicRecord, 0, len(unit.Topics))

		for position := range unit.Topics {
			topics = append(topics, recordOfTopic(&unit.Topics[position], unit.ID, position+1))
		}

		records = append(records, unitRecord{
			ID: unit.ID, Position: index + 1, Label: unit.Label, Title: unit.Title, Hours: unit.Hours,
			Flags: recordsOfFlags(unit.Flags), Topics: topics,
		})
	}

	return records
}

func recordOfTopic(topic *syllabus.Topic, unitID string, position int) topicRecord {
	subtopics := make([]subtopicRecord, 0, len(topic.Subtopics))

	for index, each := range topic.Subtopics {
		subtopics = append(subtopics, subtopicRecord{
			ID: each.ID, TopicID: topic.ID, Position: index + 1, Title: each.Title, Flags: recordsOfFlags(each.Flags),
		})
	}

	return topicRecord{
		ID: topic.ID, UnitID: unitID, Position: position, Number: topic.Number, Title: topic.Title,
		Group: topic.Group, AddedByHand: topic.AddedByHand, Flags: recordsOfFlags(topic.Flags), Subtopics: subtopics,
	}
}

func unitsOfRecords(records []unitRecord) []syllabus.Unit {
	return each(records, func(unit *unitRecord) syllabus.Unit {
		return syllabus.Unit{
			ID: unit.ID, Label: unit.Label, Title: unit.Title, Hours: unit.Hours,
			Flags: flagsOfRecords(unit.Flags), Topics: topicsOfRecords(unit.Topics),
		}
	})
}

func topicsOfRecords(records []topicRecord) []syllabus.Topic {
	return each(records, func(topic *topicRecord) syllabus.Topic {
		return syllabus.Topic{
			ID: topic.ID, Number: topic.Number, Title: topic.Title, Group: topic.Group,
			AddedByHand: topic.AddedByHand, Flags: flagsOfRecords(topic.Flags),
			Subtopics: each(topic.Subtopics, func(line *subtopicRecord) syllabus.Subtopic {
				return syllabus.Subtopic{ID: line.ID, Title: line.Title, Flags: flagsOfRecords(line.Flags)}
			}),
		}
	})
}

// syllabusRecord is a whole syllabus, as the last merge keeps the one before it.
type syllabusRecord struct {
	SubjectID  string       `json:"subjectId"`
	Version    int          `json:"version"`
	Kind       string       `json:"kind"`
	Label      string       `json:"label"`
	FileName   string       `json:"fileName"`
	Code       string       `json:"code"`
	RawText    string       `json:"rawText"`
	Readings   []string     `json:"readings"`
	ImportedAt time.Time    `json:"importedAt"`
	UpdatedAt  time.Time    `json:"updatedAt"`
	Edited     bool         `json:"edited"`
	Units      []unitRecord `json:"units"`
}

func recordOfSyllabus(made *syllabus.Syllabus) syllabusRecord {
	return syllabusRecord{
		SubjectID: made.SubjectID, Version: made.Version, Kind: string(made.Source.Kind), Label: made.Source.Label,
		FileName: made.Source.FileName, Code: made.Source.Code, RawText: made.Source.RawText,
		Readings: made.Source.Readings, ImportedAt: made.Source.ImportedAt, UpdatedAt: made.UpdatedAt,
		Edited: made.Edited, Units: recordsOfUnits(made.Units),
	}
}

func (r *syllabusRecord) syllabus() syllabus.Syllabus {
	var readings []string
	if len(r.Readings) > 0 {
		readings = r.Readings
	}

	return syllabus.Syllabus{
		SubjectID: r.SubjectID,
		Version:   r.Version,
		Source: syllabus.Source{
			Kind: syllabus.Kind(r.Kind), Label: r.Label, FileName: r.FileName, Code: r.Code, RawText: r.RawText,
			Readings: readings, ImportedAt: r.ImportedAt.UTC(),
		},
		UpdatedAt: r.UpdatedAt.UTC(),
		Edited:    r.Edited,
		Units:     unitsOfRecords(r.Units),
	}
}
