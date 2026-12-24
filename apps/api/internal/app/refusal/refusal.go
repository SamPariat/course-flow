// Package refusal holds every way a use case can say no. Adapters map the codes; the website picks the words.
//
// Every refusal is an error with a stable code, which CodeOf reads. Input also says which fields, and Wait for how
// long.
package refusal

import (
	"errors"
	"time"
)

// Error is the stable code of a refusal, and the plainest refusal there is. It is part of the API.
type Error string

// The codes.
const (
	ErrSignedOut          Error = "SIGNED_OUT"
	ErrNotAllowed         Error = "NOT_ALLOWED"
	ErrForeignOrigin      Error = "FOREIGN_ORIGIN"
	ErrSuspended          Error = "SUSPENDED"
	ErrFeatureOff         Error = "FEATURE_OFF"
	ErrNotFound           Error = "NOT_FOUND"
	ErrLinkUnknown        Error = "LINK_UNKNOWN"
	ErrLinkUsed           Error = "LINK_USED"
	ErrLinkExpired        Error = "LINK_EXPIRED"
	ErrConflict           Error = "CONFLICT"
	ErrOwnerDetailsNeeded Error = "OWNER_DETAILS_NEEDED"
	ErrWrongPassword      Error = "WRONG_PASSWORD"
	ErrInvalidInput       Error = "INVALID_INPUT"
	ErrTooManyRequests    Error = "TOO_MANY_REQUESTS"
)

// The rules a field can break.
const (
	RuleRequired = "required"
	RuleTooLong  = "max"
	RuleTooFew   = "min"
	RuleEmail    = "email"
	RuleTimeZone = "timezone"
	RuleUnknown  = "unknown"
	RuleTwice    = "unique"
	RuleFormat   = "format"
	// RuleCommon is a password that is tried first, and RuleOwnAddress the person's own address used as one.
	RuleCommon     = "common"
	RuleOwnAddress = "own_address"
)

// Error implements error.
func (e Error) Error() string { return "refused: " + string(e) }

// Code returns the code itself.
func (e Error) Code() Error { return e }

// BecauseError is a refusal that remembers what went wrong, for the log.
type BecauseError struct {
	Refused Error
	Cause   error
}

// Error implements error.
func (e BecauseError) Error() string { return e.Refused.Error() }

// Code returns the code.
func (e BecauseError) Code() Error { return e.Refused }

// Unwrap returns the cause.
func (e BecauseError) Unwrap() error { return e.Cause }

// Field says which field was refused and by which rule. It never holds the value.
type Field struct {
	Field string
	Rule  string
}

// InputError is INVALID_INPUT, with the fields that were wrong.
type InputError struct {
	Fields []Field
}

// Error implements error.
func (InputError) Error() string { return ErrInvalidInput.Error() }

// Code returns the code.
func (InputError) Code() Error { return ErrInvalidInput }

// WaitError is TOO_MANY_REQUESTS, with how long to stay away.
type WaitError struct {
	RetryAfter time.Duration
}

// Error implements error.
func (WaitError) Error() string { return ErrTooManyRequests.Error() }

// Code returns the code.
func (WaitError) Code() Error { return ErrTooManyRequests }

type coded interface {
	error
	Code() Error
}

// CodeOf returns the code of a refusal, and false for any other error.
func CodeOf(err error) (Error, bool) {
	if refused, ok := errors.AsType[coded](err); ok {
		return refused.Code(), true
	}

	return "", false
}
