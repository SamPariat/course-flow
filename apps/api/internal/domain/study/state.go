package study

import (
	"slices"
	"time"
)

// An estimate is this until the person sets one.
const (
	baseMinutes        = 30
	minutesPerSubtopic = 10
)

// DefaultEstimate is for a topic with that many subtopics.
func DefaultEstimate(subtopics int) int { return baseMinutes + minutesPerSubtopic*subtopics }

// Estimate is the minutes in use: the newest figure, or else the default.
func (s *TopicState) Estimate(byDefault int) int {
	if len(s.Estimates) == 0 {
		return byDefault
	}

	return s.Estimates[len(s.Estimates)-1].Minutes
}

// EstimatedAt is when an estimate was last set, zero when it never was.
func (s *TopicState) EstimatedAt() time.Time {
	if len(s.Estimates) == 0 {
		return time.Time{}
	}

	return s.Estimates[len(s.Estimates)-1].At
}

// SetEstimate records a new figure, and says whether it changed anything. The first one remembered is the default at
// that time. Of more than MostEstimates the first and the newest stay.
func (s *TopicState) SetEstimate(minutes, byDefault int, now time.Time) bool {
	estimates := slices.Clone(s.Estimates)

	switch {
	case len(estimates) == 0:
		estimates = []Estimate{{Minutes: byDefault, At: now}}
	case s.Estimate(byDefault) == minutes:
		return false
	default:
	}

	estimates = append(estimates, Estimate{Minutes: minutes, At: now})

	if extra := len(estimates) - MostEstimates; extra > 0 {
		estimates = slices.Delete(estimates, 1, 1+extra)
	}

	s.Estimates = estimates

	return true
}

// SetStatus keeps when it was completed for as long as it stays completed.
func (s *TopicState) SetStatus(status Status, now time.Time) {
	switch {
	case status != Completed:
		s.CompletedAt = time.Time{}
	case s.Status != Completed || s.CompletedAt.IsZero():
		s.CompletedAt = now
	default:
	}

	s.Status, s.StatusAt = status, now
}

// SetBookmark keeps the time of a bookmark that is there already: bookmarks are listed in the order they were made.
func (s *TopicState) SetBookmark(on bool, now time.Time) {
	switch {
	case !on:
		s.BookmarkedAt = time.Time{}
	case s.BookmarkedAt.IsZero():
		s.BookmarkedAt = now
	default:
	}

	s.BookmarkAt = now
}
