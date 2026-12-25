//go:build integration

package postgres_test

import (
	"context"
	"errors"
	"strconv"
	"testing"
	"uuid"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// Of two saves of the same version at once, the second finds the first's and is told so.
func TestTwoSavesAtOnceNeverLoseOneOfThem(t *testing.T) {
	t.Parallel()

	db := newWorld(t)
	owner := db.owner(t, "owner@example.com")
	db.exec(t, "delete from courseflow.syllabuses")

	// Starting a syllabus, and then changing it.
	for base := range 3 {
		ended := together(t, 10, func(int) error {
			return db.as(t, owner, func(ctx context.Context, store ports.AppStore) error {
				state, err := store.HoldSyllabus(ctx, "os")
				if err != nil {
					return err
				}

				if state.LastVersion != base {
					return ports.ErrConflict
				}

				return store.SaveSyllabus(ctx, sample(base+1, db.now))
			})
		})

		require.Equal(t, outcomes{succeeded: 1, conflicts: 9}, ended, "version %d", base)
	}
}

func TestCoursesMadeAtOnceHaveTheirOwnIdsAndPlaces(t *testing.T) {
	t.Parallel()

	db := newWorld(t)
	owner := db.owner(t, "owner@example.com")

	ended := together(t, 10, func(int) error {
		return db.as(t, owner, func(ctx context.Context, store ports.AppStore) error {
			courses, _, err := store.HoldCatalogue(ctx)
			if err != nil {
				return err
			}

			id := "course_" + strconv.Itoa(len(courses))

			return store.AddCourse(ctx, &access.Course{
				ID: id, Name: id, Colour: "#123456", Visibility: access.VisibilityAssigned, SubjectID: "os",
			})
		})
	})

	assert.Equal(t, outcomes{succeeded: 10, conflicts: 0}, ended)
	assert.Equal(t, 21, db.count(t, "select count(*) from courseflow.catalog_courses"))
	assert.Equal(t, 21, db.count(t, "select max(position) from courseflow.catalog_courses"))
}

func TestPeopleWhoMoveMaterialAtOnceLeaveAWholeOrder(t *testing.T) {
	t.Parallel()

	db := newWorld(t)
	owner := db.owner(t, "owner@example.com")

	db.do(t, owner, func(ctx context.Context, store ports.AppStore) error {
		for range 6 {
			require.NoError(t, store.AddMaterial(ctx, note("os_full", db.now)))
		}

		return nil
	})

	ended := together(t, 12, func(index int) error {
		return db.as(t, owner, func(ctx context.Context, store ports.AppStore) error {
			ids, err := store.HoldMaterial(ctx, "os_full")
			if err != nil {
				return err
			}

			at := index % (len(ids) - 1)
			ids[at], ids[at+1] = ids[at+1], ids[at]

			return store.OrderMaterial(ctx, "os_full", ids)
		})
	})

	assert.Equal(t, outcomes{succeeded: 12, conflicts: 0}, ended)
	assert.Equal(t, 6, db.count(t, "select count(distinct position) from courseflow.material"))
	assert.Equal(t, 21, db.count(t, "select sum(position) from courseflow.material"))
}

// Either the course is given before the person goes, and goes with them, or there is nobody to give it to.
func TestGivingACourseWhileThePersonIsRemoved(t *testing.T) {
	t.Parallel()

	db := newWorld(t)
	owner := db.owner(t, "owner@example.com")

	for round := range 10 {
		person := db.student(t, "p"+strconv.Itoa(round)+"@example.com")

		together(t, 2, func(index int) error {
			return db.as(t, owner, func(ctx context.Context, store ports.AppStore) error {
				if index == 0 {
					return store.RemovePerson(ctx, person.ID)
				}

				_, err := store.GiveCourse(ctx, "os_full", []uuid.UUID{person.ID})
				if errors.Is(err, ports.ErrNotFound) {
					return nil
				}

				return err
			})
		})

		require.Zero(t, db.count(t, "select count(*) from courseflow.users where id = $1", person.ID.String()))
	}

	assert.Zero(t, db.count(t, "select count(*) from courseflow.course_members"))
}
