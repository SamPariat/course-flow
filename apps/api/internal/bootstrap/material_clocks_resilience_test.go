//go:build integration && devtools

// cspell:words testpackage

package bootstrap //nolint:testpackage // It uses the harness, which is inside the package.

// Deleted material at exactly thirty days, with clocks that differ or jump, and cleared out while somebody restores.

import (
	"log/slog"
	"testing"
	"time"
	"uuid"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/adapters/outbound/cedar"
	"github.com/SamPariat/course-flow/apps/api/internal/adapters/outbound/postgres"
	"github.com/SamPariat/course-flow/apps/api/internal/app/materials"
	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/material"
	"github.com/SamPariat/course-flow/apps/api/internal/platform/logging"
)

// shelf is the material use cases on the real database, with a clock of the test's.
type shelf struct {
	*journey

	app        *postgres.AppDatabase
	authorizer *cedar.Authorizer
	viewer     access.Viewer
}

func newShelf(t *testing.T) *shelf {
	t.Helper()

	story := newOwner(t)
	database, err := postgres.Open(t.Context(), logging.NewSecret(story.database),
		postgres.Limits{MaxConnections: 4}, slog.New(slog.DiscardHandler))
	require.NoError(t, err)
	t.Cleanup(database.Close)

	authorizer, err := cedar.New()
	require.NoError(t, err)

	var id string

	require.NoError(t, story.admin.QueryRow(t.Context(),
		"select id::text from courseflow.users where role = 'owner'").Scan(&id))

	return &shelf{
		journey: story, app: postgres.NewAppDatabase(database, time.Now), authorizer: authorizer,
		viewer: access.Viewer{ID: uuid.MustParse(id), Role: identity.RoleOwner},
	}
}

func at(moment time.Time) func() time.Time {
	return func() time.Time { return moment }
}

// deletedAt adds a note and deletes it at the moment given.
func (s *shelf) deletedAt(t *testing.T, moment time.Time) uuid.UUID {
	t.Helper()

	words := "words"
	added, err := materials.NewAddMaterial(s.app, s.authorizer, at(moment)).Execute(t.Context(),
		&materials.AddMaterialInput{
			Viewer: s.viewer, CourseID: "os_full", Kind: material.KindNote, Title: "n", Markdown: &words,
		})
	require.NoError(t, err)

	_, err = materials.NewDeleteMaterial(s.app, s.authorizer, at(moment)).Execute(t.Context(),
		materials.DeleteMaterialInput{Viewer: s.viewer, ID: added.Material.ID})
	require.NoError(t, err)

	return added.Material.ID
}

// listed says how many the deleted list holds at the moment given. Opening it clears out what is too old.
func (s *shelf) listed(t *testing.T, moment time.Time) int {
	t.Helper()

	found, err := materials.NewListCourseMaterial(s.app, s.authorizer, at(moment)).Execute(t.Context(),
		&materials.ListCourseMaterialInput{Viewer: s.viewer, CourseID: "os_full", Deleted: true})
	require.NoError(t, err)

	return len(found)
}

func (s *shelf) restore(t *testing.T, moment time.Time, id uuid.UUID) error {
	t.Helper()

	_, err := materials.NewRestoreMaterial(s.app, s.authorizer, at(moment)).Execute(t.Context(),
		materials.RestoreMaterialInput{Viewer: s.viewer, ID: id})

	return err
}

func codeOf(err error) refusal.Error {
	code, _ := refusal.CodeOf(err)

	return code
}

func deletionDay() time.Time {
	return time.Date(2026, time.June, 1, 12, 0, 0, 0, time.UTC)
}

func TestAMicrosecondBeforeAndAfterThirtyDays(t *testing.T) {
	t.Parallel()

	library := newShelf(t)
	id := library.deletedAt(t, deletionDay())
	end := deletionDay().Add(material.KeepDeleted)

	assert.Equal(t, refusal.ErrNotFound, codeOf(library.restore(t, end.Add(time.Microsecond), id)))
	assert.Equal(t, 1, library.listed(t, end.Add(-time.Microsecond)))
	require.NoError(t, library.restore(t, end.Add(-time.Microsecond), id))

	gone := library.deletedAt(t, deletionDay())
	assert.Zero(t, library.listed(t, end.Add(time.Microsecond)))
	assert.Equal(t, refusal.ErrNotFound, codeOf(library.restore(t, deletionDay(), gone)), "it was cleared out")
}

// What can be brought back is what the deleted list shows.
//
// Broken today: the list asks for "deleted after", the restore and the purge also take "deleted at".
func TestAtExactlyThirtyDaysTheListAndTheRestoreAgree(t *testing.T) {
	t.Parallel()

	library := newShelf(t)
	id := library.deletedAt(t, deletionDay())
	end := deletionDay().Add(material.KeepDeleted)

	listed := library.listed(t, end)
	restored := library.restore(t, end, id) == nil

	assert.Equal(t, restored, listed == 1, "restored: %v, listed: %d", restored, listed)
}

// Two copies of the API whose clocks differ: one clears out while the other brings back. Whichever is first, the
// answer says what happened.
func TestClearingOutWhileSomebodyRestores(t *testing.T) {
	t.Parallel()

	library := newShelf(t)
	end := deletionDay().Add(material.KeepDeleted)

	for range 25 {
		id := library.deletedAt(t, deletionDay())

		var restored error

		done := make(chan struct{})

		go func() {
			defer close(done)

			restored = library.restore(t, end.Add(-time.Second), id)
		}()

		library.listed(t, end.Add(time.Second))
		<-done

		there := library.countRows(t, "select count(*) from courseflow.material where id = $1", id.String())

		if restored == nil {
			assert.Equal(t, 1, there, "it said it was restored")

			continue
		}

		assert.Equal(t, refusal.ErrNotFound, codeOf(restored), "%v", restored)
		assert.Zero(t, there)
	}
}
