//go:build integration && devtools

// cspell:words testpackage paralleltest

package bootstrap

// What a subject's past costs: topics are never deleted, so the removed ones only grow.

import (
	"runtime"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// cost is what one piece of work took, and what it allocated on the way, the test's own reading of the answer included.
type cost struct {
	took      time.Duration
	allocated uint64
}

func costOf(work func()) cost {
	var before, after runtime.MemStats

	runtime.ReadMemStats(&before)

	started := time.Now()

	work()

	took := time.Since(started)

	runtime.ReadMemStats(&after)

	return cost{took: took, allocated: after.TotalAlloc - before.TotalAlloc}
}

// Not in parallel with the others, so that the numbers are its own.
//
//nolint:paralleltest // It measures.
func TestEightyThousandRemovedTopicsDoNotMakeAChangeSlow(t *testing.T) {
	const (
		slowest = 2 * time.Second
		most    = 64 << 20
	)

	story := newOwner(t)
	made := story.imported(t, "Unit 1\n- paging\n- frames")

	_, err := story.admin.Exec(t.Context(), `insert into courseflow.topics
		(subject_id, id, position, title, removed_at)
		select 'os', 'gone-' || n, 1, 'a topic that was removed ' || n, now() - n * interval '1 second'
		from generate_series(1, 80000) n`)
	require.NoError(t, err)

	_, err = story.admin.Exec(t.Context(), `insert into courseflow.subtopics (subject_id, id, topic_id, position, title)
		select 'os', 'gone-' || n || '-s1', 'gone-' || n, 1, 'a line of it' from generate_series(1, 80000) n`)
	require.NoError(t, err)

	_, err = story.admin.Exec(t.Context(), "analyze courseflow.topics, courseflow.subtopics")
	require.NoError(t, err)

	var changed shownSyllabus

	change := costOf(func() {
		changed = story.changed(t, made.Version, map[string]any{"updateTopic": map[string]any{
			"id": made.Units[0].Topics[0].ID, "title": "swapping",
		}})
	})

	assert.Equal(t, "swapping", changed.Units[0].Topics[0].Title)

	var imported shownSyllabus

	// The name of one that was removed long ago, but among those looked at: it comes back as that one.
	importing := costOf(func() {
		imported = story.imported(t, "Unit 1\n- swapping\n- a topic that was removed 4000\n- new")
	})

	require.Len(t, imported.Units[0].Topics, 3)
	assert.Equal(t, "gone-4000", imported.Units[0].Topics[1].ID)

	var received shownSyllabus

	receiving := costOf(func() {
		story.owner.must(t, `mutation($v: Int!) {
			importSyllabus(input: {subjectId: "os", baseVersion: $v, receivedId: "os-pdf"}) `+shownFields+` }`,
			map[string]any{"v": imported.Version}, "importSyllabus", &received)
	})

	require.NotEmpty(t, received.Units)

	for name, got := range map[string]cost{"a change": change, "an import": importing, "a received one": receiving} {
		t.Logf("%s: %v, %d MB", name, got.took, got.allocated>>20)
		assert.Less(t, got.took, slowest, name)
		assert.Less(t, got.allocated, uint64(most), name)
	}
}
