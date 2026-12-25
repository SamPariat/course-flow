package study

import (
	"slices"
	"time"
)

// ReviewRounds is how often a topic is revised before its review is over.
const ReviewRounds = 5

// Review is when a topic in review comes back.
type Review struct {
	// Due is a day, such as 2026-12-19, as the person counts days.
	Due   string
	IsDue bool
	// Round is 1 to Rounds.
	Round  int
	Rounds int
}

// dayLayout is how a day is written.
const dayLayout = "2006-01-02"

// Calendar is how a person counts days: in their time zone, each ending at their hour.
type Calendar struct {
	Zone        *time.Location
	DayEndsHour int
}

// Day is the day that a moment counts for.
func (c Calendar) Day(at time.Time) string {
	return at.Add(-time.Duration(c.DayEndsHour) * time.Hour).In(c.Zone).Format(dayLayout)
}

// later is the day that is so many days after the day of a moment.
func (c Calendar) later(at time.Time, days int) string {
	day, err := time.Parse(dayLayout, c.Day(at))
	if err != nil {
		return c.Day(at)
	}

	return day.AddDate(0, 0, days).Format(dayLayout)
}

// Review is the old app's topicReview: due at once, then 1, 3, 7 and 16 days after each time it was revised. It is nil
// while the topic is not in review.
func (s *TopicState) Review(days Calendar, now time.Time) *Review {
	if !s.InReview {
		return nil
	}

	gaps := [...]int{1, 3, 7, 16}
	revised := len(s.Revised)
	due := days.Day(now)

	if revised > 0 {
		due = days.later(s.Revised[revised-1], gaps[min(revised, len(gaps))-1])
	}

	return &Review{Due: due, IsDue: due <= days.Day(now), Round: min(revised+1, ReviewRounds), Rounds: ReviewRounds}
}

// Revise counts one round, and says whether it did: only while the review is due.
func (s *TopicState) Revise(days Calendar, now time.Time) bool {
	review := s.Review(days, now)
	if review == nil || !review.IsDue {
		return false
	}

	s.Revised = append(slices.Clone(s.Revised), now)
	s.InReview, s.ReviewAt = len(s.Revised) < ReviewRounds, now

	return true
}
