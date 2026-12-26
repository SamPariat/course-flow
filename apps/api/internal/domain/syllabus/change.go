package syllabus

// Direction is which way something moves: one place up or down.
type Direction string

// The directions.
const (
	Up   Direction = "up"
	Down Direction = "down"
)

// Change is one change by hand. Exactly one field is set.
type Change struct {
	AddUnit         *AddUnit
	UpdateUnit      *UpdateUnit
	DeleteUnit      *string
	MoveUnit        *Move
	AddTopic        *AddTopic
	UpdateTopic     *UpdateTopic
	DeleteTopic     *string
	MoveTopic       *Move
	MoveTopicToUnit *MoveTopicToUnit
	AddSubtopic     *AddSubtopic
	UpdateSubtopic  *UpdateSubtopic
	DeleteSubtopic  *string
	MoveSubtopic    *Move
}

// AddUnit adds a unit at the end.
type AddUnit struct {
	Label string
	Title string
}

// UpdateUnit changes a unit. What is nil stays as it is, and an empty Title or Hours takes it away.
type UpdateUnit struct {
	ID    string
	Label *string
	Title *string
	Hours *string
}

// AddTopic adds a topic at the end of a unit.
type AddTopic struct {
	UnitID string
	Title  string
	Group  string
}

// UpdateTopic changes a topic. What is nil stays as it is, and an empty Number or Group takes it away.
type UpdateTopic struct {
	ID     string
	Title  *string
	Number *string
	Group  *string
}

// MoveTopicToUnit puts a topic at the end of another unit.
type MoveTopicToUnit struct {
	ID     string
	UnitID string
}

// AddSubtopic adds a line at the end of a topic.
type AddSubtopic struct {
	TopicID string
	Title   string
}

// UpdateSubtopic renames a subtopic.
type UpdateSubtopic struct {
	ID    string
	Title string
}

// Move takes a unit, topic or subtopic one place. At the end of its list it stays.
type Move struct {
	ID        string
	Direction Direction
}

// Repeat is a topic that a unit lists more than once: the first, and the copies after it.
type Repeat struct {
	Keep  Topic
	Extra []Topic
}

// Name is which change it is, such as "add_topic", for the audit log. It is empty when none is set.
func (c *Change) Name() string {
	for _, one := range []struct {
		set  bool
		name string
	}{
		{c.AddUnit != nil, "add_unit"},
		{c.UpdateUnit != nil, "update_unit"},
		{c.DeleteUnit != nil, "delete_unit"},
		{c.MoveUnit != nil, "move_unit"},
		{c.AddTopic != nil, "add_topic"},
		{c.UpdateTopic != nil, "update_topic"},
		{c.DeleteTopic != nil, "delete_topic"},
		{c.MoveTopic != nil, "move_topic"},
		{c.MoveTopicToUnit != nil, "move_topic_to_unit"},
		{c.AddSubtopic != nil, "add_subtopic"},
		{c.UpdateSubtopic != nil, "update_subtopic"},
		{c.DeleteSubtopic != nil, "delete_subtopic"},
		{c.MoveSubtopic != nil, "move_subtopic"},
	} {
		if one.set {
			return one.name
		}
	}

	return ""
}
