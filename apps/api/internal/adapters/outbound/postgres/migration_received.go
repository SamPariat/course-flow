package postgres

import (
	"context"
	"database/sql"
	"fmt"

	"github.com/pressly/goose/v3"

	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// receivedVersion is the migration that loads the syllabi that came with CourseFlow. It is in Go, because they are a
// file of their own and not SQL.
const receivedVersion = 4

// GoMigrations are the migrations that are not SQL files. Every provider of migrations needs them.
func GoMigrations(documents ports.ReceivedSyllabi) []*goose.Migration {
	up := &goose.GoFunc{
		RunTx: func(ctx context.Context, tx *sql.Tx) error { return loadReceived(ctx, tx, documents) },
		RunDB: nil,
		Mode:  goose.TransactionEnabled,
	}

	// Down, the tables go with the migration before.
	return []*goose.Migration{goose.NewGoMigration(receivedVersion, up, nil)}
}

// loadReceived gives each subject its first syllabus. It runs once, and leaves alone a subject that somebody has made
// one for.
func loadReceived(ctx context.Context, tx *sql.Tx, documents ports.ReceivedSyllabi) error {
	for _, statement := range []string{"set local lock_timeout = '2s'", "set local statement_timeout = '30s'"} {
		if _, err := tx.ExecContext(ctx, statement); err != nil {
			return fmt.Errorf("limit the wait: %w", err)
		}
	}

	subjects, err := subjectIDs(ctx, tx)
	if err != nil {
		return err
	}

	for _, id := range subjects {
		if found := documents.OfSubject(id); len(found) > 0 {
			if err := loadOne(ctx, tx, &found[0]); err != nil {
				return fmt.Errorf("load a received syllabus: %w", err)
			}
		}
	}

	return nil
}

func subjectIDs(ctx context.Context, tx *sql.Tx) ([]string, error) {
	found, err := tx.QueryContext(ctx, "select id from courseflow.subjects order by made")
	if err != nil {
		return nil, fmt.Errorf("list subjects: %w", err)
	}

	defer func() { _ = found.Close() }()

	var ids []string

	for found.Next() {
		var id string
		if err := found.Scan(&id); err != nil {
			return nil, fmt.Errorf("read a subject: %w", err)
		}

		ids = append(ids, id)
	}

	if err := found.Err(); err != nil {
		return nil, fmt.Errorf("list subjects: %w", err)
	}

	return ids, nil
}
