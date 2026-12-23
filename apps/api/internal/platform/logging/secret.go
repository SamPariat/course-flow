package logging

import "log/slog"

const redacted = "[hidden]"

// Secret is text that must never be written down: a token, a code, a key or a connection string. It hides itself when
// logged, printed or turned into JSON. Reveal is the only way to read it.
type Secret struct {
	value string
}

// NewSecret wraps a secret.
func NewSecret(value string) Secret {
	return Secret{value: value}
}

// Reveal returns the secret itself.
func (s Secret) Reveal() string { return s.value }

// IsEmpty reports whether nothing was given.
func (s Secret) IsEmpty() bool { return s.value == "" }

// String implements fmt.Stringer.
func (Secret) String() string { return redacted }

// GoString implements fmt.GoStringer, so that %#v hides it too.
func (Secret) GoString() string { return redacted }

// LogValue implements slog.LogValuer.
func (Secret) LogValue() slog.Value { return slog.StringValue(redacted) }

// MarshalText implements encoding.TextMarshaler, which JSON uses.
func (Secret) MarshalText() ([]byte, error) { return []byte(redacted), nil }

// UnmarshalText implements encoding.TextUnmarshaler, so that settings can be read into it.
func (s *Secret) UnmarshalText(text []byte) error {
	s.value = string(text)

	return nil
}
