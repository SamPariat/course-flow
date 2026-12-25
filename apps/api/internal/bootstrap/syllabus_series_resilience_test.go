//go:build integration && devtools

// cspell:words testpackage cyclop

package bootstrap //nolint:testpackage // It uses the harness, which is inside the package.

// Nothing of a syllabus gets lost, whatever is done to it and in whatever order.

import (
	"math/rand/v2"
	"slices"
	"strconv"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const (
	seriesCount = 200
	seriesLong  = 5
)

// Few titles, so that there are repeats to merge and removed topics that come back.
func words() []string {
	return []string{"paging", "frames", "locks", "heaps", "trees", "Deadlock prevention", "prevention", "graphs"}
}

type topicRow struct {
	ID, Title, Group string
	Removed          bool
	Into             string
}

type series struct {
	*journey

	random  *rand.Rand
	topics  map[string]topicRow
	version int
	live    bool
	merged  bool
	// now is what the API showed at the last check.
	now shownSyllabus
}

func (s *series) pick(from []string) string {
	return from[s.random.IntN(len(from))]
}

func (s *series) text() string {
	lines := make([]string, 0, 3*6)

	for unit := range s.random.IntN(3) + 1 {
		lines = append(lines, "Unit "+strconv.Itoa(unit+1))

		for range s.random.IntN(5) + 1 {
			lines = append(lines, "- "+s.pick(words()))
		}
	}

	return strings.Join(lines, "\n")
}

// present reads the ids of the syllabus as the API shows it.
func (s *series) present(t *testing.T) shownSyllabus {
	t.Helper()

	var found *shownSyllabus

	s.owner.must(t, `{ syllabus(subjectId: "os") `+shownFields+` }`, nil, "syllabus", &found)
	s.live = found != nil

	if found == nil {
		return shownSyllabus{}
	}

	return *found
}

// step does one thing to the syllabus, and says what it was.
//
//nolint:cyclop // It is a list of what can be done, each as likely as written.
func (s *series) step(t *testing.T) (string, answer) {
	t.Helper()

	now := s.now
	base := now.Version

	var lines []string

	units, topics := make([]string, 0, len(now.Units)), []string{}

	for _, unit := range now.Units {
		units = append(units, unit.ID)

		for _, topic := range unit.Topics {
			topics = append(topics, topic.ID)
		}
	}

	require.NoError(t, s.admin.QueryRow(t.Context(), `select array(select p.id from courseflow.subtopics p
		join courseflow.topics t on t.subject_id = p.subject_id and t.id = p.topic_id
		where p.subject_id = 'os' and t.removed_at is null order by p.id)`).Scan(&lines))

	change := func(name string, value any) (string, answer) {
		return name, s.owner.query(t, changeDocument,
			map[string]any{"s": "os", "v": base, "c": map[string]any{name: value}})
	}
	mutation := func(name, fields string) (string, answer) {
		return name, s.owner.query(
			t,
			`mutation($v: Int!) { `+name+`(subjectId: "os", baseVersion: $v) { `+fields+` } }`,
			map[string]any{"v": base},
		)
	}
	direction := func() string { return s.pick([]string{"UP", "DOWN"}) }

	// A merge can only be undone before anything else is done, so half of them are at once.
	if s.merged && s.random.IntN(2) == 0 {
		s.merged = false

		return mutation("undoMerge", "version")
	}

	switch roll := s.random.IntN(20); {
	case !s.live || roll == 0:
		return "import", s.replacing(t, base, s.text())()
	case roll == 1:
		return mutation("removeSyllabus", "id")
	case roll <= 3:
		return mutation("mergeRepeatedTopics", "version")
	case roll <= 5:
		return mutation("undoMerge", "version")
	case roll == 6 || len(units) == 0:
		return change("addUnit", map[string]any{"label": "Unit", "title": s.pick(words())})
	case roll <= 9 || len(topics) == 0:
		return change("addTopic", map[string]any{"unitId": s.pick(units), "title": s.pick(words())})
	case roll <= 11:
		return change("deleteTopic", s.pick(topics))
	case roll == 12:
		return change("updateTopic", map[string]any{"id": s.pick(topics), "title": s.pick(words())})
	case roll == 13:
		return change("moveTopic", map[string]any{"id": s.pick(topics), "direction": direction()})
	case roll == 14:
		return change("moveTopicToUnit", map[string]any{"id": s.pick(topics), "unitId": s.pick(units)})
	case roll == 15:
		return change("deleteUnit", s.pick(units))
	case roll <= 17:
		return change("addSubtopic", map[string]any{"topicId": s.pick(topics), "title": s.pick(words())})
	case len(lines) > 0:
		return change("deleteSubtopic", s.pick(lines))
	default:
		return change("moveUnit", map[string]any{"id": s.pick(units), "direction": direction()})
	}
}

// check reads every topic row there is and compares it with what there was.
//
//nolint:revive // Each invariant is a few lines, and they are read together.
func (s *series) check(t *testing.T, did string) {
	t.Helper()

	rows, err := s.admin.Query(t.Context(), `select id, title, group_name, removed_at is not null,
		coalesce(merged_into, '') from courseflow.topics where subject_id = 'os'`)
	require.NoError(t, err)

	found, err := pgx.CollectRows(rows, pgx.RowToStructByPos[topicRow])
	require.NoError(t, err)

	topics := map[string]topicRow{}
	for _, row := range found {
		topics[row.ID] = row
	}

	for id, was := range s.topics {
		is, there := topics[id]
		require.True(t, there, "%s: the row of %s is gone", did, id)

		if was.Removed && !is.Removed && did != "undoMerge" {
			require.Empty(t, was.Into, "%s: %s was merged and its id is in use again", did, id)
			require.Equal(t, strings.ToLower(was.Title), strings.ToLower(is.Title),
				"%s: %s came back as another topic", did, id)
		}
	}

	for id, row := range topics {
		seen := map[string]bool{id: true}

		for next := row.Into; next != ""; next = topics[next].Into {
			require.True(t, row.Removed, "%s: %s is merged and not removed", did, id)
			require.Contains(t, topics, next, "%s: %s became nothing", did, id)
			require.False(t, seen[next], "%s: merges go round at %s", did, id)
			seen[next] = true
		}
	}

	s.topics = topics

	var version int

	require.NoError(t, s.admin.QueryRow(t.Context(), `select coalesce(max(version), 0) from courseflow.syllabuses
		where subject_id = 'os'`).Scan(&version))
	require.GreaterOrEqual(t, version, s.version, "%s: the version went back", did)
	s.version = version

	// What the API shows is what is not removed.
	var shown, kept []string

	s.now = s.present(t)

	for _, unit := range s.now.Units {
		for _, topic := range unit.Topics {
			shown = append(shown, topic.ID)
		}
	}

	for id, row := range topics {
		if !row.Removed {
			kept = append(kept, id)
		}
	}

	slices.Sort(shown)
	slices.Sort(kept)
	require.Equal(t, kept, shown, did)
}

func TestNoSeriesOfChangesLosesATopic(t *testing.T) {
	t.Parallel()

	story := &series{
		journey: newOwner(t), random: rand.New(rand.NewPCG(2, 1)), //nolint:gosec // The same series every time.
		topics: map[string]topicRow{},
	}
	done := map[string]int{}
	story.now = story.present(t)

	for number := range seriesCount {
		for range seriesLong {
			story.freshAllowances()

			did, got := story.step(t)
			assert.Contains(t, []string{"", "CONFLICT", "NOT_FOUND", "INVALID_INPUT"}, got.code(t),
				"series %d, %s: %s", number, did, got.body)

			if got.code(t) == "" {
				done[did]++
			}

			story.merged = did == "mergeRepeatedTopics" && got.code(t) == ""

			story.check(t, did)
		}
	}

	t.Logf("%d topic rows, version %d, done: %v", len(story.topics), story.version, done)

	for _, kind := range []string{"import", "removeSyllabus", "mergeRepeatedTopics", "undoMerge", "addTopic"} {
		assert.Positive(t, done[kind], kind)
	}
}
