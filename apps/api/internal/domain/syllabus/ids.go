package syllabus

import (
	"strings"
	"uuid"
)

// NewID makes the id of a new unit, topic or subtopic. The prefix is "u-", "t-" or "s-".
type NewID func(prefix string) string

// RandomID is the NewID of the running app: the prefix and twelve random characters, as the old app's ids are.
func RandomID(prefix string) string {
	const length = 12

	return prefix + strings.ReplaceAll(uuid.New().String(), "-", "")[:length]
}
