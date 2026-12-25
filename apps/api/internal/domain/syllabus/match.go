package syllabus

// matcher finds again what a syllabus already has.
type matcher struct {
	fold    *folder
	current []Unit
	// byTitle are the current topics, by the title as compared.
	byTitle    map[string][]placed
	usedUnits  map[string]bool
	usedTopics map[string]bool
	// matched are the new topics that took the id of an old one.
	matched map[*Topic]bool
}

// placed is a topic with the unit that it is in.
type placed struct {
	unit  string
	topic Topic
}

func newMatcher(current []Unit) *matcher {
	m := &matcher{
		fold:       newFolder(),
		current:    current,
		byTitle:    map[string][]placed{},
		usedUnits:  map[string]bool{},
		usedTopics: map[string]bool{},
		matched:    map[*Topic]bool{},
	}

	for index := range current {
		for inner := range current[index].Topics {
			topic := current[index].Topics[inner]
			key := m.fold.norm(topic.Title)
			m.byTitle[key] = append(m.byTitle[key], placed{unit: current[index].ID, topic: topic})
		}
	}

	return m
}

// unit gives the unit the id of the old one with its label, preferring the one that also has its title.
func (m *matcher) unit(unit *Unit) bool {
	label, title := m.fold.norm(unit.Label), m.fold.norm(unit.Title)
	found := ""

	for index := range m.current {
		old := &m.current[index]
		if m.usedUnits[old.ID] || m.fold.norm(old.Label) != label {
			continue
		}

		if m.fold.norm(old.Title) == title {
			found = old.ID

			break
		}

		if found == "" {
			found = old.ID
		}
	}

	if found == "" {
		return false
	}

	m.usedUnits[found] = true
	unit.ID = found

	return true
}

// topic gives the topic the id of the old one with its title: in the same unit and group, or in the same unit, or the
// only one there is.
func (m *matcher) topic(topic *Topic, unit string) {
	var free, here []Topic

	named := m.byTitle[m.fold.norm(topic.Title)]
	for index := range named {
		candidate := &named[index]
		if m.usedTopics[candidate.topic.ID] {
			continue
		}

		free = append(free, candidate.topic)

		if unit != "" && candidate.unit == unit {
			here = append(here, candidate.topic)
		}
	}

	var old *Topic

	for index := range here {
		if here[index].Group == topic.Group {
			old = &here[index]

			break
		}
	}

	switch {
	case old != nil:
	case len(here) > 0:
		old = &here[0]
	case len(free) == 1:
		old = &free[0]
	default:
		return
	}

	m.usedTopics[old.ID] = true
	m.matched[topic] = true
	m.take(topic, old)
}

// take gives the topic the old one's id, and its subtopics those of the old ones with their titles.
func (m *matcher) take(topic, old *Topic) {
	topic.ID = old.ID
	byTitle := map[string][]string{}

	for _, line := range old.Subtopics {
		key := m.fold.norm(line.Title)
		byTitle[key] = append(byTitle[key], line.ID)
	}

	for index := range topic.Subtopics {
		key := m.fold.norm(topic.Subtopics[index].Title)
		if ids := byTitle[key]; len(ids) > 0 {
			topic.Subtopics[index].ID, byTitle[key] = ids[0], ids[1:]
		}
	}
}

// revive gives the topics that found nothing the ids of removed ones with the same title and group. from is where in
// each unit to begin.
func (m *matcher) revive(units []Unit, removed []Topic, from int) {
	if len(removed) == 0 {
		return
	}

	byName := map[[2]string][]int{}

	for index := range removed {
		key := [2]string{m.fold.norm(removed[index].Title), removed[index].Group}
		byName[key] = append(byName[key], index)
	}

	for index := range units {
		for inner := from; inner < len(units[index].Topics); inner++ {
			m.reviveOne(&units[index].Topics[inner], removed, byName)
		}
	}
}

// reviveOne takes the one removed topic that fits, if exactly one does.
func (m *matcher) reviveOne(topic *Topic, removed []Topic, byName map[[2]string][]int) {
	if m.matched[topic] {
		return
	}

	key := [2]string{m.fold.norm(topic.Title), topic.Group}
	if found := byName[key]; len(found) == 1 {
		m.take(topic, &removed[found[0]])
		delete(byName, key)
	}
}
