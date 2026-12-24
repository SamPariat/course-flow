package identity

import (
	"errors"
	"log/slog"
	"net/mail"
	"strings"
)

const longestEmail = 254

// ErrEmail means the text is not an e-mail address.
var ErrEmail = errors.New("not an e-mail address")

// Email is an address in lower case. It hides itself when logged.
type Email struct {
	address string
}

// ParseEmail reads an address that somebody typed. It takes printable ASCII only: addresses that look alike would be
// accounts of their own.
func ParseEmail(text string) (Email, error) {
	typed := strings.TrimSpace(text)
	// Before lower case, which turns some letters from elsewhere into ASCII ones.
	if strings.ContainsFunc(typed, isNotPrintableASCII) {
		return Email{address: ""}, ErrEmail
	}

	trimmed := strings.ToLower(typed)

	parsed, err := mail.ParseAddress(trimmed)
	if err != nil || parsed.Address != trimmed || len(trimmed) > longestEmail {
		return Email{address: ""}, ErrEmail
	}

	return Email{address: trimmed}, nil
}

func isNotPrintableASCII(r rune) bool { return r < ' ' || r > '~' }

// Reveal returns the address itself.
func (e Email) Reveal() string { return e.address }

// IsEmpty reports whether there is no address.
func (e Email) IsEmpty() bool { return e.address == "" }

// String implements fmt.Stringer.
func (Email) String() string { return hidden }

// GoString implements fmt.GoStringer.
func (Email) GoString() string { return hidden }

// LogValue implements slog.LogValuer.
func (Email) LogValue() slog.Value { return slog.StringValue(hidden) }

// MarshalText implements encoding.TextMarshaler, which JSON uses.
func (Email) MarshalText() ([]byte, error) { return []byte(hidden), nil }
