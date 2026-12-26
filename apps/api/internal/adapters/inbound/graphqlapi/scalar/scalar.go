// cspell:words gqlgen

// Package scalar reads and writes the schema's own scalars.
package scalar

import (
	"io"
	"strconv"
	"strings"
	"time"
	"uuid"

	"github.com/99designs/gqlgen/graphql"

	"github.com/SamPariat/course-flow/apps/api/internal/adapters/inbound/graphqlapi/fault"
)

// MarshalID writes an id.
func MarshalID(id string) graphql.Marshaler {
	return graphql.MarshalID(id)
}

// UnmarshalID reads an id. PostgreSQL takes no zero character in a text, so no id has one: one that does is an id of
// nothing.
func UnmarshalID(value any) (string, error) {
	id, err := graphql.UnmarshalID(value)
	if err != nil {
		return "", invalid()
	}

	if strings.ContainsRune(id, 0) {
		return "", &fault.Error{Code: fault.CodeNotFound, Fields: nil}
	}

	return id, nil
}

// MarshalUUID writes a UUID.
func MarshalUUID(id uuid.UUID) graphql.Marshaler {
	return quoted(id.String())
}

// UnmarshalUUID reads a UUID.
func UnmarshalUUID(value any) (uuid.UUID, error) {
	text, ok := value.(string)
	if !ok {
		return uuid.Nil(), invalid()
	}

	id, err := uuid.Parse(text)
	if err != nil {
		return uuid.Nil(), invalid()
	}

	return id, nil
}

// MarshalDateTime writes a moment in UTC.
func MarshalDateTime(moment time.Time) graphql.Marshaler {
	return quoted(moment.UTC().Format(time.RFC3339Nano))
}

// UnmarshalDateTime reads a moment.
func UnmarshalDateTime(value any) (time.Time, error) {
	text, ok := value.(string)
	if !ok {
		return time.Time{}, invalid()
	}

	moment, err := time.Parse(time.RFC3339Nano, text)
	if err != nil {
		return time.Time{}, invalid()
	}

	return moment.UTC(), nil
}

// quoted writes a text that holds nothing to escape.
func quoted(text string) graphql.Marshaler {
	return graphql.WriterFunc(func(w io.Writer) {
		// The response is gone if this fails, and there is nobody to tell.
		_, _ = io.WriteString(w, strconv.Quote(text))
	})
}

// invalid refuses a value that is not of the scalar's form. The path says which it was.
func invalid() error {
	return &fault.Error{Code: fault.CodeInvalidInput, Fields: nil}
}
