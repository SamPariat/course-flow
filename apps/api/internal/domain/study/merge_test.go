package study_test

import (
	"testing"
	"time"

	"github.com/stretchr/testify/assert"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/study"
)

var start = time.Date(2026, time.December, 1, 12, 0, 0, 0, time.UTC)

// on is a time some days after the start.
func on(days int) time.Time { return start.AddDate(0, 0, days) }

func record(status study.Status, note string, version, day int) study.Record {
	var one study.Record

	if status != "" {
		one.State.Status, one.State.StatusAt = status, on(day)
		if status == study.Completed {
			one.State.CompletedAt = on(day)
		}
	}

	if version > 0 {
		one.Note = study.Note{Text: note, Version: version, UpdatedAt: on(day)}
		one.HasNote = note != ""
	}

	return one
}

// merged makes a into b on day 10 and b into c on day 20.
func merged() study.Merges {
	return study.NewMerges([]study.Became{{Topic: "a", Into: "b", At: on(10)}, {Topic: "b", Into: "c", At: on(20)}})
}

func TestAChainOfMergesEndsAtTheTopicThatStayed(t *testing.T) {
	t.Parallel()

	chain := merged()

	assert.Equal(t, "c", chain.Kept("a"))
	assert.Equal(t, "c", chain.Kept("b"))
	assert.Equal(t, "c", chain.Kept("c"))
	assert.Equal(t, "other", chain.Kept("other"))
	assert.Equal(t, []string{"c", "b", "a"}, chain.Under("c"))
	assert.Equal(t, []string{"other"}, chain.Under("other"))
}

func TestMergesThatGoRoundDoNotHang(t *testing.T) {
	t.Parallel()

	round := study.NewMerges([]study.Became{{Topic: "a", Into: "b", At: on(1)}, {Topic: "b", Into: "a", At: on(2)}})

	assert.NotEmpty(t, round.Kept("a"))
	assert.Len(t, round.Under("a"), 2)
}

func TestMergedTopicsShowTheFurthestStatusAndBothNotes(t *testing.T) {
	t.Parallel()

	got := merged().Together("c", map[string]study.Record{
		"a": record(study.Completed, "from a", 2, 1),
		"b": record(study.InProgress, "from b", 3, 2),
		"c": record(study.NotStarted, "from c", 4, 3),
	})

	assert.Equal(t, study.Completed, got.State.Status)
	assert.Equal(t, on(1), got.State.CompletedAt)
	assert.Equal(t, "from c\n\nfrom b\n\nfrom a", got.Note.Text)
	assert.Equal(t, 9, got.Note.Version)
	assert.Equal(t, on(3), got.Note.UpdatedAt)
	assert.True(t, got.HasNote)
}

func TestCopiesOfOneMergeAreJoinedInTheirOrder(t *testing.T) {
	t.Parallel()

	one := study.NewMerges([]study.Became{{Topic: "x", Into: "k", At: on(5)}, {Topic: "y", Into: "k", At: on(5)}})

	got := one.Together("k", map[string]study.Record{
		"x": record("", "x", 1, 1), "y": record("", "y", 1, 1),
	})

	assert.Equal(t, "x\n\ny", got.Note.Text)
}

func TestWhatIsWrittenAfterTheMergeStandsForTheWhole(t *testing.T) {
	t.Parallel()

	written := map[string]study.Record{
		"a": record(study.Completed, "from a", 2, 1),
		"b": record("", "from b", 3, 2),
		// Written on day 25, after both merges.
		"c": record(study.NotStarted, "the whole", 6, 25),
	}

	got := merged().Together("c", written)

	assert.Equal(t, study.NotStarted, got.State.Status)
	assert.Equal(t, "the whole", got.Note.Text)
	assert.Equal(t, 6, got.Note.Version, "the copies do not count, so a version never grows by itself")
}

func TestEachStepOfAChainIsLookedAtByItsOwnTime(t *testing.T) {
	t.Parallel()

	// b was written after a became b, on day 15, and before b became c. c was written between the merges too.
	got := merged().Together("c", map[string]study.Record{
		"a": record("", "from a", 1, 1),
		"b": record("", "b and a", 3, 15),
		"c": record("", "from c", 2, 16),
	})

	assert.Equal(t, "from c\n\nb and a", got.Note.Text)
	assert.Equal(t, 5, got.Note.Version)
}

func TestAWriteBetweenTheMergeAndTheNextStillCountsEarlierCopies(t *testing.T) {
	t.Parallel()

	// c was written on day 15: after a became b, and before b became c. a has not reached c by then.
	got := merged().Together("c", map[string]study.Record{
		"a": record("", "from a", 1, 1), "c": record("", "from c", 1, 15),
	})

	assert.Equal(t, "from c\n\nfrom a", got.Note.Text)
}

func TestAfterUndoEveryTopicHasItsOwnAgain(t *testing.T) {
	t.Parallel()

	written := map[string]study.Record{"a": record("", "from a", 1, 1), "c": record("", "from c", 2, 2)}
	none := study.NewMerges(nil)

	assert.Equal(t, "from a", none.Together("a", written).Note.Text)
	assert.Equal(t, "from c", none.Together("c", written).Note.Text)
}

func TestAnEmptiedNoteKeepsItsVersion(t *testing.T) {
	t.Parallel()

	got := merged().Together("c", map[string]study.Record{
		"a": record("", "from a", 2, 1), "c": record("", "", 3, 25),
	})

	assert.Empty(t, got.Note.Text)
	assert.False(t, got.HasNote)
	assert.Equal(t, 3, got.Note.Version)
}

func TestTheOtherPartsAreTheKeptTopicsOrElseTheFirstCopys(t *testing.T) {
	t.Parallel()

	var kept, first, second study.Record

	first.State = study.TopicState{
		Priority: study.PriorityHigh, PriorityAt: on(1),
		Estimates: []study.Estimate{{Minutes: 45, At: on(1)}},
		InReview:  true, ReviewAt: on(1), Revised: []time.Time{on(1)},
		BookmarkedAt: on(1), BookmarkAt: on(1),
	}
	second.State = study.TopicState{Priority: study.PriorityLow, PriorityAt: on(1)}
	first.Material = study.Material{Version: 1, Notes: "first", UpdatedAt: on(1)}
	first.HasMaterial = true
	second.Material = study.Material{Version: 2, Notes: "second", UpdatedAt: on(1)}
	second.HasMaterial = true

	one := study.NewMerges([]study.Became{{Topic: "x", Into: "k", At: on(5)}, {Topic: "y", Into: "k", At: on(5)}})
	written := map[string]study.Record{"k": kept, "x": first, "y": second}

	got := one.Together("k", written)
	assert.Equal(t, study.PriorityHigh, got.State.Priority)
	assert.Equal(t, 45, got.State.Estimates[0].Minutes)
	assert.True(t, got.State.InReview)
	assert.Len(t, got.State.Revised, 1)
	assert.Equal(t, on(1), got.State.BookmarkedAt)
	assert.Equal(t, "first", got.Material.Notes)
	assert.Equal(t, 3, got.Material.Version)

	// The kept topic's own wins, and a part that was taken away after the merge stays away.
	kept.State = study.TopicState{Priority: study.PriorityNormal, PriorityAt: on(6), ReviewAt: on(6), BookmarkAt: on(6)}
	kept.Material = study.Material{Version: 4, UpdatedAt: on(6)}
	written["k"] = kept

	got = one.Together("k", written)
	assert.Equal(t, study.PriorityNormal, got.State.Priority)
	assert.False(t, got.State.InReview)
	assert.True(t, got.State.BookmarkedAt.IsZero())
	assert.Empty(t, got.Material.Notes)
	assert.False(t, got.HasMaterial)
	assert.Equal(t, 4, got.Material.Version)
	assert.Equal(t, 45, got.State.Estimates[0].Minutes, "the estimate was not written, so the copy still counts")
}
