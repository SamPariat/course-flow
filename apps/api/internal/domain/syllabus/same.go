package syllabus

import "slices"

// Same is true when the two say the same. An empty list and none are alike.
func Same(one, other []Unit) bool {
	return slices.EqualFunc(one, other, func(a, b Unit) bool {
		return a.ID == b.ID && a.Label == b.Label && a.Title == b.Title && a.Hours == b.Hours &&
			slices.Equal(a.Flags, b.Flags) && slices.EqualFunc(a.Topics, b.Topics, sameTopic)
	})
}

func sameTopic(a, b Topic) bool { //nolint:gocritic // slices.EqualFunc passes values
	return a.ID == b.ID && a.Number == b.Number && a.Title == b.Title && a.Group == b.Group &&
		a.AddedByHand == b.AddedByHand && slices.Equal(a.Flags, b.Flags) &&
		slices.EqualFunc(a.Subtopics, b.Subtopics, sameSubtopic)
}

func sameSubtopic(a, b Subtopic) bool {
	return a.ID == b.ID && a.Title == b.Title && slices.Equal(a.Flags, b.Flags)
}
