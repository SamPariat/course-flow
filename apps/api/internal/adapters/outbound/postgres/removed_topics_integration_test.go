//go:build integration

package postgres_test

import (
	"context"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/syllabus"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

//nolint:gocritic // Tests pass people by value, as the port does.
func (db *world) removed(t *testing.T, person identity.Person, limit int) []syllabus.Topic {
	t.Helper()

	var topics []syllabus.Topic

	db.do(t, person, func(ctx context.Context, store ports.AppStore) error {
		var err error

		topics, err = store.RemovedTopics(ctx, "os", limit)

		return err
	})

	return topics
}

//nolint:gocritic // Tests pass people by value, as the port does.
func (db *world) taken(t *testing.T, person identity.Person, ids ...string) []string {
	t.Helper()

	var found []string

	db.do(t, person, func(ctx context.Context, store ports.AppStore) error {
		var err error

		found, err = store.TakenTopics(ctx, ids)

		return err
	})

	return found
}

func TestOnlyTheTopicsRemovedLastAreRead(t *testing.T) {
	t.Parallel()

	db := newWorld(t)
	owner := db.owner(t, "owner@example.com")
	db.exec(t, "delete from courseflow.syllabuses")

	db.save(t, owner, sample(1, db.now))

	// t2 goes first, then t1 and t3.
	second := sample(2, db.now.Add(time.Hour))
	second.Units[0].Topics = second.Units[0].Topics[:1]
	db.save(t, owner, second)

	third := sample(3, db.now.Add(2*time.Hour))
	third.Units = third.Units[:1]
	third.Units[0].Topics = []syllabus.Topic{{ID: "t4", Title: "Four"}}
	db.save(t, owner, third)

	assert.Equal(t, []string{"t1", "t3", "t2"}, topicIDs(db.removed(t, owner, 10)))

	two := db.removed(t, owner, 2)
	require.Equal(t, []string{"t1", "t3"}, topicIDs(two))
	assert.Len(t, two[0].Subtopics, 2, "a removed topic keeps its lines")
	assert.Empty(t, db.removed(t, owner, 0))
}

// An id goes to one topic for ever, so those of other subjects count, also of subjects the person cannot see. Nothing
// else about them is told.
func TestAnIDThatIsTakenAnywhereIsSaidToBeTaken(t *testing.T) {
	t.Parallel()

	room := newClassroom(t)
	room.exec(t, `update courseflow.topics set removed_at = now(), merged_into = 'os-pdf-u1-t1'
		where subject_id = 'os' and id = 'os-pdf-u1-t2'`)
	room.exec(t, `insert into courseflow.subjects (id, name, short, slot) values ('hidden', 'H', 'H', 1)`)
	room.exec(t, `insert into courseflow.syllabuses (subject_id, version, kind, label, imported_at, updated_at)
		values ('hidden', 1, 'pasted', 'l', now(), now())`)
	room.exec(t, `insert into courseflow.topics (subject_id, id, position, title, removed_at)
		values ('hidden', 'secret-topic', 1, 'A secret title', now())`)
	require.Zero(t, room.rows(t, room.editor, "select 1 from courseflow.topics where subject_id = 'hidden'"))

	asked := []string{"os-pdf-u1-t1", "os-pdf-u1-t2", "secret-topic", "nobody-has-this"}
	assert.ElementsMatch(t, asked[:3], room.taken(t, room.editor, asked...))
	assert.ElementsMatch(t, asked[:3], room.taken(t, room.owner, asked...))
	assert.Empty(t, room.taken(t, room.owner))

	// Who changes no syllabus is told nothing: it would say what is in subjects they cannot see.
	for _, person := range []identity.Person{room.student, room.stranger, room.partial, room.tests} {
		assert.Empty(t, room.taken(t, person, asked...))
	}
}
