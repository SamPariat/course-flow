package identity

import "log/slog"

const hidden = "[hidden]"

// Secret is a link, a code or a session token in plain text. It hides itself when logged or printed.
type Secret struct {
	value string
}

// NewSecret wraps a secret.
func NewSecret(value string) Secret { return Secret{value: value} }

// Reveal returns the secret itself.
func (s Secret) Reveal() string { return s.value }

// String implements fmt.Stringer.
func (Secret) String() string { return hidden }

// GoString implements fmt.GoStringer.
func (Secret) GoString() string { return hidden }

// LogValue implements slog.LogValuer.
func (Secret) LogValue() slog.Value { return slog.StringValue(hidden) }

// MarshalText implements encoding.TextMarshaler, which JSON uses.
func (Secret) MarshalText() ([]byte, error) { return []byte(hidden), nil }

// SecretHash is the SHA-256 of a secret, the only form that is stored. The secrets are long and random, or live for
// minutes behind a limit on tries, so a slow password hash would add nothing.
type SecretHash [32]byte
