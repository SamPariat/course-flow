package fakes

import (
	"context"
	"errors"
	"maps"
	"slices"
	"time"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/syllabus"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

var errSameID = errors.New("fakes: two things of one syllabus have the same id")

func syllabusLock(subjectID string) string { return "syllabus " + subjectID }

// Received is the documents that came with CourseFlow.
type Received []syllabus.Received

// OfSubject implements ports.ReceivedSyllabi.
func (r Received) OfSubject(subjectID string) []syllabus.Received {
	var out []syllabus.Received

	for index := range r {
		if r[index].SubjectID == subjectID {
			one := r[index]
			one.Units = CopyUnits(one.Units)
			out = append(out, one)
		}
	}

	return out
}

// CopyUnits copies units down to their subtopics, as reading them from a database does.
func CopyUnits(units []syllabus.Unit) []syllabus.Unit {
	out := copyList(units)

	for index := range out {
		out[index].Flags = copyList(out[index].Flags)
		out[index].Topics = copyTopics(out[index].Topics)
	}

	return out
}

func copyTopics(topics []syllabus.Topic) []syllabus.Topic {
	out := copyList(topics)

	for index := range out {
		out[index].Flags = copyList(out[index].Flags)
		out[index].Subtopics = copySubtopics(out[index].Subtopics)
	}

	return out
}

// copyList copies a list. An empty one comes back as nil, as it does from PostgreSQL.
func copyList[T any](list []T) []T {
	if len(list) == 0 {
		return nil
	}

	return slices.Clone(list)
}

func copySubtopics(lines []syllabus.Subtopic) []syllabus.Subtopic {
	out := copyList(lines)
	for index := range out {
		out[index].Flags = copyList(out[index].Flags)
	}

	return out
}

func copySyllabus(given *syllabus.Syllabus) syllabus.Syllabus {
	out := *given
	out.Source.Readings = copyList(out.Source.Readings)
	out.Units = CopyUnits(out.Units)

	return out
}

func (s *store) FindSyllabus(ctx context.Context, subjectID string) (syllabus.Syllabus, error) {
	if _, err := s.FindSubject(ctx, subjectID); err != nil {
		return syllabus.Syllabus{}, err
	}

	stored, found := s.state().Syllabi[subjectID]
	if !found {
		return syllabus.Syllabus{}, ports.ErrNotFound
	}

	return copySyllabus(&stored), nil
}

func (s *store) HoldSyllabus(_ context.Context, subjectID string) (ports.SyllabusState, error) {
	if err := s.fault("HoldSyllabus"); err != nil {
		return ports.SyllabusState{}, err
	}

	s.wait("HoldSyllabus")
	s.locks[syllabusLock(subjectID)] = true
	state := ports.SyllabusState{
		Current: nil, LastVersion: s.state().Versions[subjectID], LastMerge: nil,
	}

	if stored, found := s.state().Syllabi[subjectID]; found {
		current := copySyllabus(&stored)
		state.Current = &current
	}

	if merge, found := s.state().Merges[subjectID]; found {
		merge.Before = copySyllabus(&merge.Before)
		merge.Into = maps.Clone(merge.Into)
		state.LastMerge = &merge
	}

	return state, nil
}

func (s *store) RemovedTopics(_ context.Context, subjectID string, limit int) ([]syllabus.Topic, error) {
	if err := s.fault("RemovedTopics"); err != nil {
		return nil, err
	}

	merged := s.state().MergedInto[subjectID]

	var out []syllabus.Topic

	for _, topic := range copyTopics(s.state().Removed[subjectID]) {
		if _, gone := merged[topic.ID]; !gone && len(out) < limit {
			out = append(out, topic)
		}
	}

	return out, nil
}

func (s *store) TakenTopics(_ context.Context, ids []string) ([]string, error) {
	if err := s.fault("TakenTopics"); err != nil {
		return nil, err
	}

	had := s.hadTopics()

	return slices.DeleteFunc(slices.Clone(ids), func(id string) bool { return !had[id] }), nil
}

// hadTopics are the ids that a topic of any subject has or once had.
func (s *store) hadTopics() map[string]bool {
	had := map[string]bool{}
	note := func(topics []syllabus.Topic) {
		for index := range topics {
			had[topics[index].ID] = true
		}
	}

	for subjectID := range s.state().Syllabi {
		for _, unit := range s.state().Syllabi[subjectID].Units {
			note(unit.Topics)
		}
	}

	for _, topics := range s.state().Removed {
		note(topics)
	}

	for _, merged := range s.state().MergedInto {
		for id := range merged {
			had[id] = true
		}
	}

	return had
}

// remove marks the topics that are not kept, the last removed first.
func (s *store) remove(subjectID string, kept map[string]bool) {
	var gone []syllabus.Topic

	for _, unit := range s.state().Syllabi[subjectID].Units {
		for _, topic := range unit.Topics {
			if !kept[topic.ID] {
				gone = append(gone, topic)
			}
		}
	}

	for _, topic := range s.state().Removed[subjectID] {
		if !kept[topic.ID] {
			gone = append(gone, topic)
		}
	}

	s.state().Removed[subjectID] = gone
}

func (s *store) SaveSyllabus(_ context.Context, next *syllabus.Syllabus) error {
	if err := s.locked(syllabusLock(next.SubjectID)); err != nil {
		return err
	}

	ids, kept := map[string]bool{}, map[string]bool{}
	twice := false
	note := func(id string) {
		twice = twice || ids[id]
		ids[id] = true
	}

	for _, unit := range next.Units {
		note(unit.ID)

		for _, topic := range unit.Topics {
			note(topic.ID)
			kept[topic.ID] = true

			for _, line := range topic.Subtopics {
				note(line.ID)
			}
		}
	}

	if twice {
		return errSameID
	}

	s.remove(next.SubjectID, kept)

	for id := range kept {
		delete(s.state().MergedInto[next.SubjectID], id)
	}

	s.state().Syllabi[next.SubjectID] = copySyllabus(next)
	s.state().Versions[next.SubjectID] = max(next.Version, s.state().Versions[next.SubjectID])

	return nil
}

func (s *store) RemoveSyllabus(_ context.Context, subjectID string, _ time.Time) error {
	if err := s.locked(syllabusLock(subjectID)); err != nil {
		return err
	}

	s.remove(subjectID, map[string]bool{})
	delete(s.state().Syllabi, subjectID)

	return nil
}

func (s *store) SaveMerge(_ context.Context, subjectID string, merge *syllabus.Merge) error {
	if err := s.locked(syllabusLock(subjectID)); err != nil {
		return err
	}

	if s.state().MergedInto[subjectID] == nil {
		s.state().MergedInto[subjectID] = map[string]string{}
	}

	maps.Copy(s.state().MergedInto[subjectID], merge.Into)

	stored := *merge
	stored.Before = copySyllabus(&merge.Before)
	stored.Into = maps.Clone(merge.Into)
	s.state().Merges[subjectID] = stored

	return nil
}

func (s *store) ForgetMerge(_ context.Context, subjectID string) error {
	if err := s.locked(syllabusLock(subjectID)); err != nil {
		return err
	}

	delete(s.state().Merges, subjectID)

	return nil
}
