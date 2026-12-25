package study

import (
	"cmp"
	"math"
	"slices"
	"strings"
)

// Footprint is what a person has in one subject.
type Footprint struct {
	// Topics are those with a tick, a priority, an estimate, a review or a bookmark.
	Topics        int
	Notes         int
	StudyMaterial int
	Resources     int
	Work          int
}

// Marked reports whether there is a tick, a priority, an estimate, a review or a bookmark on the topic.
func (s *TopicState) Marked() bool {
	return rank(s.Status) > 0 || (s.Priority != "" && s.Priority != PriorityNormal) || len(s.Estimates) > 0 ||
		s.InReview || len(s.Revised) > 0 || !s.BookmarkedAt.IsZero()
}

const hundred = 100

// Hundredths is marks with two decimals, as a whole number.
func Hundredths(marks float64) int { return int(math.Round(marks * hundred)) }

// Marks turns hundredths back into marks.
func Marks(hundredths int) float64 { return float64(hundredths) / hundred }

// Totals are the marks received so far, out of what that work was worth, in hundredths.
type Totals struct {
	Got   int
	OutOf int
	// Percent is nil while nothing is marked.
	Percent *int
}

// Total leaves out work that is not marked yet.
func Total(work []Work) Totals {
	var total Totals

	for index := range work {
		if one := &work[index]; one.Marks != nil && one.OutOf != nil {
			total.Got += *one.Marks
			total.OutOf += *one.OutOf
		}
	}

	if total.OutOf > 0 {
		total.Percent = new(int(math.Round(float64(total.Got*hundred) / float64(total.OutOf))))
	}

	return total
}

// SortWork puts it by day and then by title.
func SortWork(work []Work) {
	slices.SortFunc(work, func(a, b Work) int {
		return cmp.Or(
			strings.Compare(a.Day, b.Day),
			strings.Compare(strings.ToLower(a.Title), strings.ToLower(b.Title)),
			strings.Compare(a.Title, b.Title),
			a.ID.Compare(b.ID),
		)
	})
}

// PlaylistTotals sums up the videos of a playlist.
type PlaylistTotals struct {
	Count            int
	WatchedCount     int
	TotalSeconds     int
	RemainingSeconds int
	// Percent is by length, or by number while no video has one. Rounded.
	Percent int
}

// Sum is the old app's playlistTotals.
func Sum(videos []Video) PlaylistTotals {
	totals := PlaylistTotals{Count: len(videos), WatchedCount: 0, TotalSeconds: 0, RemainingSeconds: 0, Percent: 0}
	watched := 0

	for index := range videos {
		totals.TotalSeconds += videos[index].Seconds

		if videos[index].Watched {
			totals.WatchedCount++
			watched += videos[index].Seconds
		}
	}

	totals.RemainingSeconds = totals.TotalSeconds - watched

	switch {
	case totals.TotalSeconds > 0:
		totals.Percent = int(math.Round(float64(watched) / float64(totals.TotalSeconds) * hundred))
	case totals.Count > 0:
		totals.Percent = int(math.Round(float64(totals.WatchedCount) / float64(totals.Count) * hundred))
	default:
	}

	return totals
}

// PlaylistStatus is the status of a playlist after its videos changed, as the old app's patchVideos.
func PlaylistStatus(videos []Video, was Status) Status {
	watched := Sum(videos).WatchedCount

	switch {
	case len(videos) > 0 && watched == len(videos):
		return Completed
	case watched > 0:
		return InProgress
	case was == Completed:
		return NotStarted
	default:
		return was
	}
}

// Direction is which way something moves in a person's own order: one place up or down.
type Direction string

// The directions.
const (
	Up   Direction = "up"
	Down Direction = "down"
)

// Move takes one a place up or down. At the end of the list, or when it is not there, the order stays.
func Move[T comparable](list []T, one T, direction Direction) []T {
	out := slices.Clone(list)
	from := slices.Index(out, one)
	to := from - 1

	if direction == Down {
		to = from + 1
	}

	if from >= 0 && to >= 0 && to < len(out) {
		out[from], out[to] = out[to], out[from]
	}

	return out
}
