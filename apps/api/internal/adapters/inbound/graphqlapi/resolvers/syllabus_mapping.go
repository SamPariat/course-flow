package resolvers

import (
	"strings"

	"github.com/SamPariat/course-flow/apps/api/internal/adapters/inbound/graphqlapi/model"
	"github.com/SamPariat/course-flow/apps/api/internal/app/syllabuses"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/syllabus"
)

// lower is how the domain writes the schema's fixed words.
func lower[Word, Enum ~string](word Enum) Word {
	return Word(strings.ToLower(string(word)))
}

// texts is a list that is never null.
func texts(all []string) []string {
	return append([]string{}, all...)
}

func toFlags(flags []syllabus.Flag) []*model.SyllabusFlag {
	found := make([]*model.SyllabusFlag, 0, len(flags))
	for _, flag := range flags {
		found = append(found, &model.SyllabusFlag{
			Code: upper[model.SyllabusFlagCode](flag.Code), Text: optional(flag.Text),
		})
	}

	return found
}

func toTopic(topic *syllabus.Topic) *model.Topic {
	subtopics := make([]*model.Subtopic, 0, len(topic.Subtopics))
	for _, one := range topic.Subtopics {
		subtopics = append(subtopics, &model.Subtopic{ID: one.ID, Title: one.Title, Flags: toFlags(one.Flags)})
	}

	return &model.Topic{
		ID:          topic.ID,
		Number:      optional(topic.Number),
		Title:       topic.Title,
		Group:       optional(topic.Group),
		Name:        syllabus.TopicName(topic),
		AddedByHand: topic.AddedByHand,
		Flags:       toFlags(topic.Flags),
		Subtopics:   subtopics,
	}
}

func toTopics(topics []syllabus.Topic) []*model.Topic {
	found := make([]*model.Topic, 0, len(topics))
	for index := range topics {
		found = append(found, toTopic(&topics[index]))
	}

	return found
}

func toUnits(units []syllabus.Unit) []*model.Unit {
	found := make([]*model.Unit, 0, len(units))
	for index := range units {
		unit := &units[index]
		found = append(found, &model.Unit{
			ID: unit.ID, Label: unit.Label, Title: unit.Title, Hours: optional(unit.Hours),
			Flags: toFlags(unit.Flags), Topics: toTopics(unit.Topics),
		})
	}

	return found
}

func toSyllabus(shown *syllabuses.View) *model.Syllabus {
	held := &shown.Syllabus
	repeats := make([]*model.RepeatedTopic, 0, len(shown.Repeats))

	for index := range shown.Repeats {
		repeats = append(repeats, &model.RepeatedTopic{
			Keep: toTopic(&shown.Repeats[index].Keep), Extra: toTopics(shown.Repeats[index].Extra),
		})
	}

	return &model.Syllabus{
		Subject:           toSubject(&shown.Subject),
		Version:           held.Version,
		Kind:              upper[model.SyllabusKind](held.Source.Kind),
		Label:             optional(held.Source.Label),
		FileName:          optional(held.Source.FileName),
		Code:              optional(held.Source.Code),
		RawText:           optional(held.Source.RawText),
		Readings:          texts(held.Source.Readings),
		ImportedAt:        held.Source.ImportedAt,
		UpdatedAt:         held.UpdatedAt,
		EditedAfterImport: held.Edited,
		Units:             toUnits(held.Units),
		Repeats:           repeats,
	}
}

func toDraftUnits(units []syllabus.Unit) []*model.DraftUnit {
	found := make([]*model.DraftUnit, 0, len(units))

	for index := range units {
		unit := &units[index]
		topics := make([]*model.DraftTopic, 0, len(unit.Topics))

		for _, topic := range unit.Topics {
			subtopics := make([]*model.DraftSubtopic, 0, len(topic.Subtopics))
			for _, one := range topic.Subtopics {
				subtopics = append(subtopics, &model.DraftSubtopic{Title: one.Title, Flags: toFlags(one.Flags)})
			}

			topics = append(topics, &model.DraftTopic{
				Number: optional(topic.Number), Title: topic.Title, Group: optional(topic.Group),
				Flags: toFlags(topic.Flags), Subtopics: subtopics,
			})
		}

		found = append(found, &model.DraftUnit{
			Label: unit.Label, Title: unit.Title, Hours: optional(unit.Hours),
			Flags: toFlags(unit.Flags), Topics: topics,
		})
	}

	return found
}

func toDraft(draft *syllabus.Draft) *model.SyllabusDraft {
	var problem *model.SyllabusDraftProblem

	if draft.Problem != "" {
		found := upper[model.SyllabusDraftProblem](draft.Problem)
		problem = &found
	}

	skipped := make([]*model.SkippedLine, 0, len(draft.Skipped))
	for _, line := range draft.Skipped {
		skipped = append(skipped, &model.SkippedLine{
			Text: line.Text, Reason: upper[model.SkippedLineReason](line.Reason),
		})
	}

	return &model.SyllabusDraft{
		Mode:                upper[model.SyllabusMode](draft.Mode),
		Problem:             problem,
		SplitFromParagraphs: draft.SplitFromParagraphs,
		Units:               toDraftUnits(draft.Units),
		Skipped:             skipped,
	}
}

func toReceived(all []syllabus.Received) []*model.ReceivedSyllabus {
	found := make([]*model.ReceivedSyllabus, 0, len(all))

	for index := range all {
		doc := &all[index]
		found = append(found, &model.ReceivedSyllabus{
			ID:         doc.ID,
			Label:      doc.Source.Label,
			FileName:   optional(doc.Source.FileName),
			ReceivedOn: doc.ReceivedOn,
			Format:     upper[model.ReceivedFormat](doc.Format),
			Code:       optional(doc.Source.Code),
			Method:     doc.Method,
			RawText:    doc.Source.RawText,
			Readings:   texts(doc.Source.Readings),
			Units:      toDraftUnits(doc.Units),
		})
	}

	return found
}

// given maps what is set, and keeps what is not as nil.
func given[In, Out any](in *In, mapped func(*In) Out) *Out {
	if in == nil {
		return nil
	}

	out := mapped(in)

	return &out
}

func moveOf(move *model.MoveInput) syllabus.Move {
	return syllabus.Move{ID: move.ID, Direction: lower[syllabus.Direction](move.Direction)}
}

func addUnitOf(in *model.AddUnitInput) syllabus.AddUnit {
	return syllabus.AddUnit{Label: in.Label, Title: in.Title}
}

func updateUnitOf(in *model.UpdateUnitInput) syllabus.UpdateUnit {
	return syllabus.UpdateUnit{ID: in.ID, Label: in.Label, Title: in.Title, Hours: in.Hours}
}

func addTopicOf(in *model.AddTopicInput) syllabus.AddTopic {
	return syllabus.AddTopic{UnitID: in.UnitID, Title: in.Title, Group: valueOf(in.Group)}
}

func updateTopicOf(in *model.UpdateTopicInput) syllabus.UpdateTopic {
	return syllabus.UpdateTopic{ID: in.ID, Title: in.Title, Number: in.Number, Group: in.Group}
}

func moveTopicToUnitOf(in *model.MoveTopicToUnitInput) syllabus.MoveTopicToUnit {
	return syllabus.MoveTopicToUnit{ID: in.ID, UnitID: in.UnitID}
}

func addSubtopicOf(in *model.AddSubtopicInput) syllabus.AddSubtopic {
	return syllabus.AddSubtopic{TopicID: in.TopicID, Title: in.Title}
}

func updateSubtopicOf(in *model.UpdateSubtopicInput) syllabus.UpdateSubtopic {
	return syllabus.UpdateSubtopic{ID: in.ID, Title: in.Title}
}

// toChange takes every field that is set. The domain refuses none, and more than one.
func toChange(in *model.SyllabusChangeInput) syllabus.Change {
	return syllabus.Change{
		AddUnit:         given(in.AddUnit, addUnitOf),
		UpdateUnit:      given(in.UpdateUnit, updateUnitOf),
		DeleteUnit:      in.DeleteUnit,
		MoveUnit:        given(in.MoveUnit, moveOf),
		AddTopic:        given(in.AddTopic, addTopicOf),
		UpdateTopic:     given(in.UpdateTopic, updateTopicOf),
		DeleteTopic:     in.DeleteTopic,
		MoveTopic:       given(in.MoveTopic, moveOf),
		MoveTopicToUnit: given(in.MoveTopicToUnit, moveTopicToUnitOf),
		AddSubtopic:     given(in.AddSubtopic, addSubtopicOf),
		UpdateSubtopic:  given(in.UpdateSubtopic, updateSubtopicOf),
		DeleteSubtopic:  in.DeleteSubtopic,
		MoveSubtopic:    given(in.MoveSubtopic, moveOf),
	}
}
