// cspell:words recordset

package postgres

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/syllabus"
)

// The statements write what the queries of the stores write, over the connection that goose has.
const (
	seedHead = `insert into courseflow.syllabuses
		(subject_id, version, kind, label, file_name, code, raw_text, readings, imported_at, updated_at)
		values ($1, 1, $2, $3, $4, $5, $6,
			array(select jsonb_array_elements_text($7::jsonb)), now(), now())
		on conflict (subject_id) do nothing`
	seedUnits = `insert into courseflow.units (subject_id, id, position, label, title, hours, flags)
		select $1, r.id, r.position, r.label, r.title, r.hours, r.flags
		from jsonb_populate_recordset(null::courseflow.units, $2::jsonb) r`
	seedTopics = `insert into courseflow.topics
		(subject_id, id, unit_id, position, number, title, group_name, added_by_hand, flags)
		select $1, r.id, r.unit_id, r.position, r.number, r.title, r.group_name, r.added_by_hand, r.flags
		from jsonb_populate_recordset(null::courseflow.topics, $2::jsonb) r`
	seedSubtopics = `insert into courseflow.subtopics (subject_id, id, topic_id, position, title, flags)
		select $1, r.id, r.topic_id, r.position, r.title, r.flags
		from jsonb_populate_recordset(null::courseflow.subtopics, $2::jsonb) r`
)

// loadOne writes one document, with the ids it has.
func loadOne(ctx context.Context, tx *sql.Tx, document *syllabus.Received) error {
	readings, err := asJSON(append([]string{}, document.Source.Readings...))
	if err != nil {
		return err
	}

	source := &document.Source

	made, err := tx.ExecContext(ctx, seedHead, document.SubjectID, string(source.Kind), source.Label,
		source.FileName, source.Code, source.RawText, readings)
	if err != nil {
		return fmt.Errorf("add the syllabus: %w", err)
	}

	added, err := made.RowsAffected()
	if err != nil {
		return fmt.Errorf("add the syllabus: %w", err)
	}

	if added == 0 {
		return nil
	}

	flat := flatten(recordsOfUnits(document.Units))

	for _, table := range []struct {
		statement string
		rows      any
	}{{seedUnits, flat.units}, {seedTopics, flat.topics}, {seedSubtopics, flat.subtopics}} {
		encoded, err := asJSON(table.rows)
		if err != nil {
			return err
		}

		if _, err := tx.ExecContext(ctx, table.statement, document.SubjectID, encoded); err != nil {
			return fmt.Errorf("add its rows: %w", err)
		}
	}

	return nil
}

// asJSON gives a text: the driver of database/sql would send bytes as bytea.
func asJSON(value any) (string, error) {
	encoded, err := json.Marshal(value)
	if err != nil {
		return "", fmt.Errorf("encode: %w", err)
	}

	return string(encoded), nil
}
