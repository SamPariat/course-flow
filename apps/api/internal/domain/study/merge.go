package study

import (
	"cmp"
	"slices"
	"strings"
)

// Record is everything under one topic id. HasNote and HasMaterial say that there is a text, also where a list leaves
// the text out.
type Record struct {
	Written
	HasNote     bool
	HasMaterial bool
}

// Merges are the topics of some subjects that were merged into others. Nothing is copied when that happens: what a
// topic shows is put together when it is read.
type Merges struct {
	into   map[string]string
	copies map[string][]Became
}

// NewMerges takes them in any order, except that those of one merge stay in the order they are given.
func NewMerges(merged []Became) Merges {
	ordered := slices.Clone(merged)
	slices.SortStableFunc(ordered, func(a, b Became) int { return cmp.Compare(a.At.UnixNano(), b.At.UnixNano()) })

	m := Merges{into: map[string]string{}, copies: map[string][]Became{}}

	for _, one := range ordered {
		m.into[one.Topic] = one.Into
		m.copies[one.Into] = append(m.copies[one.Into], one)
	}

	return m
}

// Kept is the topic that the id became, over every step, and the id itself when it was not merged.
func (m Merges) Kept(id string) string {
	seen := map[string]bool{}

	for next, merged := m.into[id]; merged && !seen[next]; next, merged = m.into[id] {
		seen[id] = true
		id = next
	}

	return id
}

// Under is the id and every id that became it.
func (m Merges) Under(id string) []string {
	ids := []string{id}
	seen := map[string]bool{id: true}

	for at := 0; at < len(ids); at++ {
		for _, one := range m.copies[ids[at]] {
			if !seen[one.Topic] {
				seen[one.Topic] = true
				ids = append(ids, one.Topic)
			}
		}
	}

	return ids
}

// Together is what the topic shows: its own, and that of each topic which became it, part by part. A copy counts for a
// part as long as that part was not written under this topic after the merge.
func (m Merges) Together(id string, written map[string]Record) Record {
	return m.together(id, written, map[string]bool{})
}

func (m Merges) together(id string, written map[string]Record, seen map[string]bool) Record {
	seen[id] = true
	own := written[id]
	out := own

	for _, one := range m.copies[id] {
		if seen[one.Topic] {
			continue
		}

		from := m.together(one.Topic, written, seen)
		join(&out, &own, &from, one)
	}

	return out
}

// join adds one copy to what is put together so far. own is what was written under the kept topic itself.
func join(out, own, from *Record, merge Became) {
	at := merge.At
	state, was := &out.State, &own.State

	if !was.StatusAt.After(at) && rank(from.State.Status) > rank(state.Status) {
		state.Status, state.CompletedAt, state.StatusAt = from.State.Status, from.State.CompletedAt, from.State.StatusAt
	}

	if !was.PriorityAt.After(at) && state.PriorityAt.IsZero() {
		state.Priority, state.PriorityAt = from.State.Priority, from.State.PriorityAt
	}

	if !was.EstimatedAt().After(at) && len(state.Estimates) == 0 {
		state.Estimates = from.State.Estimates
	}

	if !was.ReviewAt.After(at) && state.ReviewAt.IsZero() {
		state.InReview, state.Revised, state.ReviewAt = from.State.InReview, from.State.Revised, from.State.ReviewAt
	}

	if !was.BookmarkAt.After(at) && state.BookmarkedAt.IsZero() && !from.State.BookmarkedAt.IsZero() {
		state.BookmarkedAt, state.BookmarkAt = from.State.BookmarkedAt, from.State.BookmarkAt
	}

	joinNote(out, own, from, merge)
	joinMaterial(out, own, from, merge)
}

func joinNote(out, own, from *Record, merge Became) {
	if own.Note.UpdatedAt.After(merge.At) {
		return
	}

	out.Note.Version += from.Note.Version
	out.HasNote = out.HasNote || from.HasNote

	if from.Note.UpdatedAt.After(out.Note.UpdatedAt) {
		out.Note.UpdatedAt = from.Note.UpdatedAt
	}

	texts := slices.DeleteFunc([]string{out.Note.Text, from.Note.Text}, func(text string) bool { return text == "" })
	out.Note.Text = strings.Join(texts, "\n\n")
}

func joinMaterial(out, own, from *Record, merge Became) {
	if own.Material.UpdatedAt.After(merge.At) {
		return
	}

	version := out.Material.Version + from.Material.Version

	if !out.HasMaterial && from.HasMaterial {
		out.Material, out.HasMaterial = from.Material, true
	}

	out.Material.Version = version
}

func rank(status Status) int {
	switch status {
	case Completed:
		return 2
	case InProgress:
		return 1
	case NotStarted:
		return 0
	default:
		return 0
	}
}
