package syllabus

import (
	"encoding/json"
	"errors"
	"io"
	"strings"
)

// readJSON reads {"units": [...]} or a bare list of units, as the old app did: what is not of the expected kind is
// left out.
func readJSON(text string) Draft {
	var data any

	decoder := json.NewDecoder(strings.NewReader(text))
	decoder.UseNumber()

	if err := decoder.Decode(&data); err != nil {
		return noDraft(ProblemJSONUnreadable)
	}

	if _, err := decoder.Token(); !errors.Is(err, io.EOF) {
		return noDraft(ProblemJSONUnreadable)
	}

	list, ok := data.([]any)
	if object, isObject := data.(map[string]any); isObject {
		list, ok = object["units"].([]any)
	}

	if !ok {
		return noDraft(ProblemJSONWithoutUnits)
	}

	draft := noDraft("")
	draft.Units = make([]Unit, 0, len(list))

	for index, entry := range list {
		unit, ok := jsonUnit(entry, index)
		if !ok {
			return noDraft(ProblemJSONWithoutUnits)
		}

		draft.Units = append(draft.Units, unit)
	}

	return draft
}

// fieldsOf is the value when it is an object, and empty otherwise.
func fieldsOf(value any) map[string]any {
	if object, ok := value.(map[string]any); ok {
		return object
	}

	return map[string]any{}
}

// listOf is the value when it is a list, and empty otherwise.
func listOf(value any) []any {
	if list, ok := value.([]any); ok {
		return list
	}

	return nil
}

// jsonUnit is false for a null unit or topic, which the old app could not read either.
func jsonUnit(entry any, index int) (Unit, bool) {
	object := fieldsOf(entry)
	unit := unitOf("", trim(textOf(object["label"])), trim(textOf(object["title"])), textOf(object["hours"]))

	if unit.Label == "" {
		unit.Label = unitName(index)
	}

	for _, item := range listOf(object["topics"]) {
		if item == nil {
			return unit, false
		}

		if topic, named := jsonTopic(item); named {
			unit.Topics = append(unit.Topics, topic)
		}
	}

	return unit, entry != nil
}

// jsonTopic is false for one without a title, which is left out.
func jsonTopic(item any) (Topic, bool) {
	fields := fieldsOf(item)
	if title, bare := item.(string); bare {
		fields = map[string]any{"title": title}
	}

	topic := topicOf(trim(textOf(fields["title"])), textOf(fields["number"]), textOf(fields["group"]))

	for _, line := range listOf(fields["subtopics"]) {
		if title := trim(textOf(line)); title != "" {
			topic.Subtopics = append(topic.Subtopics, lineOf("", title))
		}
	}

	return topic, topic.Title != ""
}

// textOf is the value when it is a text, and empty otherwise. What is not seen is dropped, and so is a zero character,
// which the database cannot hold.
func textOf(value any) string {
	text, ok := value.(string)
	if !ok {
		return ""
	}

	return written(strings.ReplaceAll(text, "\x00", ""))
}
