package study_test

import (
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/study"
)

func TestAnEstimateIsThirtyMinutesAndTenForEachSubtopic(t *testing.T) {
	t.Parallel()

	var state study.TopicState

	assert.Equal(t, 30, study.DefaultEstimate(0))
	assert.Equal(t, 60, state.Estimate(study.DefaultEstimate(3)))

	require.True(t, state.SetEstimate(90, 60, on(1)))
	assert.Equal(t, []study.Estimate{{Minutes: 60, At: on(1)}, {Minutes: 90, At: on(1)}}, state.Estimates)
	assert.Equal(t, 90, state.Estimate(30), "the syllabus no longer changes it")

	assert.False(t, state.SetEstimate(90, 30, on(2)), "the same again changes nothing")

	for minutes := range study.MostEstimates * 2 {
		state.SetEstimate(minutes, 30, on(3))
	}

	assert.Len(t, state.Estimates, study.MostEstimates)
	assert.Equal(t, 60, state.Estimates[0].Minutes, "the first stays")
	assert.Equal(t, study.MostEstimates*2-1, state.Estimate(30), "and the newest")
}

func TestADayEndsAtThePersonsHourInTheirZone(t *testing.T) {
	t.Parallel()

	india, err := time.LoadLocation("Asia/Kolkata")
	require.NoError(t, err)

	// 02:00 on the 20th in India.
	at := time.Date(2026, time.December, 19, 20, 30, 0, 0, time.UTC)

	assert.Equal(t, "2026-12-19", study.Calendar{Zone: india, DayEndsHour: 4}.Day(at))
	assert.Equal(t, "2026-12-20", study.Calendar{Zone: india, DayEndsHour: 0}.Day(at))
	assert.Equal(t, "2026-12-19", study.Calendar{Zone: time.UTC, DayEndsHour: 4}.Day(at))
}

func TestAReviewIsDueAtOnceAndThenOnSpacedDays(t *testing.T) {
	t.Parallel()

	days := study.Calendar{Zone: time.UTC, DayEndsHour: 4}

	var state study.TopicState

	assert.Nil(t, state.Review(days, on(0)))
	assert.False(t, state.Revise(days, on(0)), "a topic that is not in review is not due")

	state.InReview = true
	assert.Equal(t, &study.Review{Due: "2026-12-01", IsDue: true, Round: 1, Rounds: 5}, state.Review(days, on(0)))

	now := on(0)
	for round, gap := range []int{1, 3, 7, 16} {
		require.True(t, state.Revise(days, now), round)
		assert.False(t, state.Revise(days, now), "a second click counts once")

		due := now.AddDate(0, 0, gap)
		assert.Equal(t, &study.Review{Due: days.Day(due), Round: round + 2, Rounds: 5}, state.Review(days, now))
		assert.False(t, state.Revise(days, due.AddDate(0, 0, -1)), "not the day before")

		now = due
	}

	require.True(t, state.Revise(days, now))
	assert.False(t, state.InReview, "after the fifth it is over")
	assert.Nil(t, state.Review(days, now))
	assert.Len(t, state.Revised, 5)

	state.InReview = true
	assert.Equal(t, 5, state.Review(days, now).Round, "never past the rounds")
}

func TestMarksAddUpExactly(t *testing.T) {
	t.Parallel()

	marked := func(marks, outOf float64) study.Work {
		got, of := study.Hundredths(marks), study.Hundredths(outOf)

		return study.Work{Marks: &got, OutOf: &of}
	}
	unmarked := study.Hundredths(10)

	total := study.Total([]study.Work{
		marked(0.1, 1), marked(0.2, 1), marked(12.345, 14), {OutOf: &unmarked},
	})

	assert.Equal(t, 1265, total.Got)
	assert.Equal(t, 1600, total.OutOf)
	assert.Equal(t, 79, *total.Percent)

	half := study.Total([]study.Work{marked(1, 8)})
	assert.Equal(t, 13, *half.Percent)

	assert.Nil(t, study.Total([]study.Work{{OutOf: &unmarked}}).Percent)
}

func TestAPlaylistSaysHowFarItIs(t *testing.T) {
	t.Parallel()

	videos := []study.Video{{Seconds: 100, Watched: true}, {Seconds: 200}, {}}

	assert.Equal(t, study.PlaylistTotals{
		Count: 3, WatchedCount: 1, TotalSeconds: 300, RemainingSeconds: 200, Percent: 33,
	}, study.Sum(videos))
	assert.Equal(t, 50, study.Sum([]study.Video{{Watched: true}, {}}).Percent, "by number without lengths")
	assert.Zero(t, study.Sum(nil).Percent)

	for name, one := range map[string]struct {
		videos []study.Video
		was    study.Status
		want   study.Status
	}{
		"all watched":            {[]study.Video{{Watched: true}}, study.NotStarted, study.Completed},
		"some":                   {videos, study.Completed, study.InProgress},
		"none, it was completed": {[]study.Video{{}}, study.Completed, study.NotStarted},
		"none, it was started":   {[]study.Video{{}}, study.InProgress, study.InProgress},
		"no videos":              {nil, study.Completed, study.NotStarted},
	} {
		assert.Equal(t, one.want, study.PlaylistStatus(one.videos, one.was), name)
	}
}

func TestEachTypeOfResourceHasItsFields(t *testing.T) {
	t.Parallel()

	full := study.Fields{URL: true, FileName: true, Minutes: true, Chapter: true, Pages: true, Questions: true}

	for kind, want := range map[study.ResourceType]study.Fields{
		study.ResourceVideo:     {URL: true, Minutes: true},
		study.ResourcePlaylist:  {URL: true},
		study.ResourceBook:      {URL: true, FileName: true, Pages: true, Chapter: true, Minutes: true},
		study.ResourceReading:   {URL: true, FileName: true, Pages: true, Minutes: true},
		study.ResourcePDF:       {URL: true, FileName: true, Pages: true, Minutes: true},
		study.ResourceQuestions: {URL: true, FileName: true, Questions: true, Minutes: true},
		study.ResourceRevision:  {Minutes: true},
		study.ResourceCustom:    {URL: true, FileName: true, Minutes: true},
	} {
		got, known := kind.Fields()
		assert.True(t, known, kind)
		assert.Equal(t, want, got, kind)
		assert.Empty(t, want.Beyond(full), kind)
	}

	_, known := study.ResourceType("song").Fields()
	assert.False(t, known)

	video, _ := study.ResourceVideo.Fields()
	assert.Equal(t, []string{"fileName", "chapter", "pages", "questions"}, full.Beyond(video))
}

func TestALinkIsHTTPOrHTTPSWithAHost(t *testing.T) {
	t.Parallel()

	for _, fine := range []string{"http://example.com", "https://example.com/a?b=c#d", "HTTPS://example.com"} {
		assert.True(t, study.IsWebURL(fine), fine)
	}

	for _, refused := range []string{
		"", "example.com", "javascript:alert(1)", "data:text/html,x", "ftp://example.com", "https://", "http:///x",
		"https://me:secret@example.com", "https://example.com/a b", `https://example.com\@evil.com`,
		"https://exämple.com",
	} {
		assert.False(t, study.IsWebURL(refused), refused)
	}
}

func TestPartsThatAreEmptyAreDropped(t *testing.T) {
	t.Parallel()

	got := study.Material{
		Objectives:  []string{" one ", "  "},
		Notes:       "  \n ",
		Definitions: []study.Definition{{Term: "t"}, {Term: " ", Definition: ""}},
		Equations:   []study.Equation{{Latex: " ", Caption: "c"}, {Latex: "x"}},
		Diagrams: []study.Diagram{
			{}, {Caption: "c"}, {PictureOnDevice: true}, {URL: "  https://example.com  "}, {URL: "  "},
		},
		Examples: []study.Example{{Title: "t"}, {Body: "b"}},
		Solved:   []study.Solved{{Problem: " "}, {Solution: "s"}},
	}.Cleaned()

	assert.Equal(t, []string{"one"}, got.Objectives)
	assert.Empty(t, got.Notes)
	assert.Len(t, got.Definitions, 1)
	assert.Len(t, got.Equations, 1)
	assert.Len(t, got.Diagrams, 3)
	assert.Equal(t, "https://example.com", got.Diagrams[2].URL)
	assert.Len(t, got.Examples, 1)
	assert.Len(t, got.Solved, 1)
	assert.False(t, got.Empty())
	assert.True(t, study.Material{Version: 3}.Empty())
}

func TestStudyMaterialHasLimits(t *testing.T) {
	t.Parallel()

	long := func(letters int) string { return strings.Repeat("é", letters) }
	many := make([]string, study.MostItems+1)

	for index := range many {
		many[index] = "x"
	}

	for field, one := range map[string]struct {
		material study.Material
		why      study.Why
	}{
		"objectives":  {study.Material{Objectives: many}, study.WhyTooLong},
		"notes":       {study.Material{Notes: long(100_001)}, study.WhyTooLong},
		"definitions": {study.Material{Definitions: []study.Definition{{Term: long(501)}}}, study.WhyTooLong},
		"equations":   {study.Material{Equations: []study.Equation{{Latex: long(5_001)}}}, study.WhyTooLong},
		"examples":    {study.Material{Examples: []study.Example{{Body: "a\x00"}}}, study.WhyFormat},
		"solved":      {study.Material{Solved: []study.Solved{{ID: [16]byte{1}}, {ID: [16]byte{1}}}}, study.WhyTwice},
		"diagrams":    {study.Material{Diagrams: []study.Diagram{{URL: "javascript:x"}}}, study.WhyFormat},
		"relatedTopicIds": {
			study.Material{Related: []string{"t", "t"}}, study.WhyTwice,
		},
		"input": {
			study.Material{Examples: []study.Example{
				{ID: [16]byte{1}, Body: long(50_000)}, {ID: [16]byte{2}, Body: long(50_000)},
				{ID: [16]byte{3}, Body: long(50_000)}, {ID: [16]byte{4}, Body: long(50_000)},
				{ID: [16]byte{5}, Body: "x"},
			}},
			study.WhyTooLong,
		},
	} {
		assert.Contains(t, one.material.Faults(), study.Fault{Field: field, Why: one.why}, field)
	}

	assert.Empty(t, study.Material{Objectives: []string{long(1_000)}}.Faults())
}
