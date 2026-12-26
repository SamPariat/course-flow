// cspell:words nilnil

package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/SamPariat/course-flow/apps/api/internal/adapters/outbound/postgres/queries"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/syllabus"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

func (s *appStore) FindSyllabus(ctx context.Context, subjectID string) (syllabus.Syllabus, error) {
	row, err := s.q.ReadSyllabus(ctx, subjectID)
	if err != nil {
		return syllabus.Syllabus{}, storeError("read the syllabus", err)
	}

	if row.RemovedAt != nil {
		return syllabus.Syllabus{}, fmt.Errorf("read the syllabus: %w", ports.ErrNotFound)
	}

	return toSyllabus(&row)
}

func (s *appStore) HoldSyllabus(ctx context.Context, subjectID string) (ports.SyllabusState, error) {
	var state ports.SyllabusState

	if err := s.q.HoldSyllabus(ctx, subjectID); err != nil {
		return state, storeError("take the syllabus", err)
	}

	row, err := s.q.ReadSyllabus(ctx, subjectID)

	switch {
	case errors.Is(err, pgx.ErrNoRows):
		return state, nil
	case err != nil:
		return state, storeError("read the syllabus", err)
	}

	state.LastVersion = int(row.Version)

	if row.RemovedAt == nil {
		current, failed := toSyllabus(&row)
		if failed != nil {
			return state, failed
		}

		state.Current = &current
	}

	state.LastMerge, err = s.lastMerge(ctx, subjectID)

	return state, err
}

func toSyllabus(row *queries.ReadSyllabusRow) (syllabus.Syllabus, error) {
	var flat rows

	err := errors.Join(
		json.Unmarshal(row.Units, &flat.units),
		json.Unmarshal(row.Topics, &flat.topics),
		json.Unmarshal(row.Subtopics, &flat.subtopics),
	)
	if err != nil {
		return syllabus.Syllabus{}, fmt.Errorf("read the syllabus: %w", err)
	}

	record := syllabusRecord{
		SubjectID: row.SubjectID, Version: int(row.Version), Kind: row.Kind, Label: row.Label,
		FileName: row.FileName, Code: row.Code, RawText: row.RawText, Readings: row.Readings,
		ImportedAt: row.ImportedAt, UpdatedAt: row.UpdatedAt, Edited: row.Edited, Units: nest(&flat),
	}

	return record.syllabus(), nil
}

func (s *appStore) TakenTopics(ctx context.Context, ids []string) ([]string, error) {
	found, err := s.q.TakenTopics(ctx, ids)
	if err != nil {
		return nil, storeError("look up topic ids", err)
	}

	return found, nil
}

func (s *appStore) RemovedTopics(ctx context.Context, subjectID string, limit int) ([]syllabus.Topic, error) {
	row, err := s.q.ReadRemovedTopics(ctx, queries.ReadRemovedTopicsParams{SubjectID: subjectID, Most: count(limit)})
	if err != nil {
		return nil, storeError("read removed topics", err)
	}

	var (
		topics    []topicRecord
		subtopics []subtopicRecord
	)

	err = errors.Join(json.Unmarshal(row.Topics, &topics), json.Unmarshal(row.Subtopics, &subtopics))
	if err != nil {
		return nil, fmt.Errorf("read removed topics: %w", err)
	}

	return topicsOfRecords(nestTopics(topics, subtopics)), nil
}

func (s *appStore) lastMerge(ctx context.Context, subjectID string) (*syllabus.Merge, error) {
	row, err := s.q.FindMerge(ctx, subjectID)

	switch {
	case errors.Is(err, pgx.ErrNoRows):
		return nil, nil //nolint:nilnil // The port says nil when there was none.
	case err != nil:
		return nil, storeError("read the last merge", err)
	}

	var (
		before syllabusRecord
		into   map[string]string
	)

	if err := errors.Join(json.Unmarshal(row.Before, &before), json.Unmarshal(row.IntoTopics, &into)); err != nil {
		return nil, fmt.Errorf("read the last merge: %w", err)
	}

	return &syllabus.Merge{Version: int(row.Version), Before: before.syllabus(), Into: into}, nil
}

// SaveSyllabus writes each table in one statement.
func (s *appStore) SaveSyllabus(ctx context.Context, next *syllabus.Syllabus) error {
	readings := next.Source.Readings
	if readings == nil {
		readings = []string{}
	}

	err := s.q.SaveSyllabusHead(ctx, queries.SaveSyllabusHeadParams{
		SubjectID: next.SubjectID, Version: count(next.Version), Kind: string(next.Source.Kind),
		Label: next.Source.Label, FileName: next.Source.FileName, Code: next.Source.Code,
		RawText: next.Source.RawText, Readings: readings, ImportedAt: next.Source.ImportedAt,
		UpdatedAt: next.UpdatedAt, Edited: next.Edited,
	})
	if err != nil {
		return written("save the syllabus", err)
	}

	flat := flatten(recordsOfUnits(next.Units))

	return s.saveRows(ctx, next.SubjectID, &flat, next.UpdatedAt)
}

// saveRows puts the units and topics in place before anything is taken away, so that a topic that moved out of a unit
// that goes is not left behind.
func (s *appStore) saveRows(ctx context.Context, subjectID string, flat *rows, now time.Time) error {
	units, unitsFailed := json.Marshal(flat.units)
	topics, topicsFailed := json.Marshal(flat.topics)
	subtopics, subtopicsFailed := json.Marshal(flat.subtopics)

	if err := errors.Join(unitsFailed, topicsFailed, subtopicsFailed); err != nil {
		return fmt.Errorf("encode the syllabus: %w", err)
	}

	err := s.q.SaveUnits(ctx, queries.SaveUnitsParams{SubjectID: subjectID, Units: units})
	if err != nil {
		return written("save units", err)
	}

	err = s.q.SaveTopics(ctx, queries.SaveTopicsParams{SubjectID: subjectID, Topics: topics})
	if err != nil {
		return written("save topics", err)
	}

	ids := flat.ids()
	if failed := s.dropRows(ctx, subjectID, ids.units, ids.topics, now); failed != nil {
		return failed
	}

	err = s.q.SaveSubtopics(ctx, queries.SaveSubtopicsParams{SubjectID: subjectID, Subtopics: subtopics})
	if err != nil {
		return written("save subtopics", err)
	}

	return written("delete subtopics", s.q.DeleteSubtopics(ctx,
		queries.DeleteSubtopicsParams{SubjectID: subjectID, Topics: ids.topics, Kept: ids.subtopics}))
}

// dropRows marks the topics that are not kept, and then deletes the units that are not.
func (s *appStore) dropRows(ctx context.Context, subjectID string, units, topics []string, now time.Time) error {
	err := s.q.MarkTopicsRemoved(ctx,
		queries.MarkTopicsRemovedParams{RemovedAt: now, SubjectID: subjectID, Kept: topics})
	if err != nil {
		return written("mark removed topics", err)
	}

	return written("delete units", s.q.DeleteUnits(ctx,
		queries.DeleteUnitsParams{SubjectID: subjectID, Kept: units}))
}

func (s *appStore) RemoveSyllabus(ctx context.Context, subjectID string, now time.Time) error {
	rows, err := s.q.RemoveSyllabusHead(ctx,
		queries.RemoveSyllabusHeadParams{RemovedAt: now, SubjectID: subjectID})
	if failed := changedOne("remove the syllabus", rows, err); failed != nil {
		return failed
	}

	if err := s.dropRows(ctx, subjectID, []string{}, []string{}, now); err != nil {
		return err
	}

	return s.ForgetMerge(ctx, subjectID)
}

func (s *appStore) SaveMerge(ctx context.Context, subjectID string, merge *syllabus.Merge) error {
	into := merge.Into
	if into == nil {
		into = map[string]string{}
	}

	copies, err := json.Marshal(into)
	if err != nil {
		return fmt.Errorf("encode the copies: %w", err)
	}

	before, err := json.Marshal(recordOfSyllabus(&merge.Before))
	if err != nil {
		return fmt.Errorf("encode the syllabus before: %w", err)
	}

	err = s.q.MarkMergedTopics(ctx, queries.MarkMergedTopicsParams{IntoTopics: copies, SubjectID: subjectID})
	if err != nil {
		return written("mark merged topics", err)
	}

	return written("keep the merge", s.q.SaveMergeRecord(ctx, queries.SaveMergeRecordParams{
		SubjectID: subjectID, Version: count(merge.Version), Before: before, IntoTopics: copies,
	}))
}

func (s *appStore) ForgetMerge(ctx context.Context, subjectID string) error {
	return done("forget the merge", s.q.ForgetMerge(ctx, subjectID))
}
