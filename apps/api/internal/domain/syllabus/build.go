package syllabus

// The values of this package are made here, each with all its fields.

func unitOf(id, label, title, hours string) Unit {
	return Unit{ID: id, Label: label, Title: title, Hours: hours, Flags: nil, Topics: nil}
}

func topicOf(title, number, group string) Topic {
	return Topic{
		ID: "", Number: number, Title: title, Group: group, AddedByHand: false, Flags: nil, Subtopics: nil,
	}
}

func lineOf(id, title string) Subtopic { return Subtopic{ID: id, Title: title, Flags: nil} }

func addLine(topic *Topic, title string) {
	topic.Subtopics = append(topic.Subtopics, lineOf("", clean(title)))
}

func noDraft(problem Problem) Draft {
	return Draft{Mode: "", Problem: problem, SplitFromParagraphs: false, Units: nil, Skipped: nil}
}
