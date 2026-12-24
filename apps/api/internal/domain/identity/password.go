package identity

import "log/slog"

// How long a password has to be, in characters.
const (
	ShortestPassword = 8
	LongestPassword  = 128
)

// PasswordHash is what is stored of a password: a slow hash with its own salt and settings, in one line of text. It
// hides itself when logged or printed. The zero value stands for somebody who has none.
type PasswordHash struct {
	value string
}

// NewPasswordHash wraps a hash as it is stored.
func NewPasswordHash(value string) PasswordHash { return PasswordHash{value: value} }

// Reveal returns the hash itself.
func (h PasswordHash) Reveal() string { return h.value }

// IsEmpty reports whether there is none.
func (h PasswordHash) IsEmpty() bool { return h.value == "" }

// String implements fmt.Stringer.
func (PasswordHash) String() string { return hidden }

// GoString implements fmt.GoStringer.
func (PasswordHash) GoString() string { return hidden }

// LogValue implements slog.LogValuer.
func (PasswordHash) LogValue() slog.Value { return slog.StringValue(hidden) }

// MarshalText implements encoding.TextMarshaler, which JSON uses.
func (PasswordHash) MarshalText() ([]byte, error) { return []byte(hidden), nil }
