// Package fault is how resolvers refuse a request: a code the website knows, and nothing that could hold someone's
// data.
package fault

// The codes of the schema.
const (
	CodeSignedOut       = "SIGNED_OUT"
	CodeNotAllowed      = "NOT_ALLOWED"
	CodeNotFound        = "NOT_FOUND"
	CodeInvalidInput    = "INVALID_INPUT"
	CodeConflict        = "CONFLICT"
	CodeFeatureOff      = "FEATURE_OFF"
	CodeTooManyRequests = "TOO_MANY_REQUESTS"
	CodeInternal        = "INTERNAL"
)

// Field says which input was refused and by which rule.
type Field struct {
	Field string `json:"field"`
	Rule  string `json:"rule"`
}

// Error is a refusal whose code reaches the caller.
type Error struct {
	Code   string
	Fields []Field
}

// Error implements error.
func (e *Error) Error() string { return e.Code }
