//go:build integration

package postgres_test

import (
	"context"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/syllabus"
)

func TestTheReceivedSyllabiAreLoadedWithTheirIds(t *testing.T) {
	t.Parallel()

	db := newWorld(t)
	owner := db.owner(t, "owner@example.com")
	library := documents(t)

	for _, subject := range []string{"daa", "os", "adc", "se", "cn"} {
		want := library.OfSubject(subject)[0]
		made := db.found(t, owner, subject)

		assert.Equal(t, 1, made.Version)
		assert.Equal(t, want.Units, made.Units, subject)
		assert.Equal(t, want.Source.Code, made.Source.Code)
		assert.Equal(t, want.Source.RawText, made.Source.RawText)
		assert.Equal(t, syllabus.KindReceived, made.Source.Kind)
		assert.False(t, made.Source.ImportedAt.IsZero())
		assert.False(t, made.Edited)
	}
}

// Somebody can have made a syllabus before the documents are loaded, when the two arrive in one release.
func TestLoadingTheReceivedSyllabiLeavesWhatSomebodyMade(t *testing.T) {
	t.Parallel()

	url := shared.Empty(t)
	admin := direct(t, url)
	_, err := admin.Exec(t.Context(), "create schema courseflow")
	require.NoError(t, err)
	_, err = gooseOn(t, url).UpTo(t.Context(), 3)
	require.NoError(t, err)

	_, err = admin.Exec(t.Context(), `insert into courseflow.syllabuses
		(subject_id, version, kind, label, imported_at, updated_at) values ('se', 7, 'manual', 'mine', now(), now())`)
	require.NoError(t, err)
	require.NoError(t, migrator(t, url).Up(t.Context()))

	var version, others, units int

	require.NoError(t, admin.QueryRow(context.Background(), `select
		(select version from courseflow.syllabuses where subject_id = 'se'),
		(select count(*) from courseflow.syllabuses where version = 1),
		(select count(*) from courseflow.units where subject_id = 'se')`).Scan(&version, &others, &units))
	assert.Equal(t, 7, version)
	assert.Equal(t, 4, others)
	assert.Zero(t, units)

	// It runs once.
	require.NoError(t, migrator(t, url).Up(t.Context()))
}
