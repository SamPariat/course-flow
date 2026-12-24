package httpapi

import (
	"golang.org/x/text/unicode/norm"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
)

// Password is a password from a request's body. It hides itself when logged or printed. Keyboards send the same letter
// in different ways, so it is brought to one Unicode form before anything counts its characters. Nothing else is done
// to what was typed.
type Password struct{ identity.Secret }

// UnmarshalText implements encoding.TextUnmarshaler, which JSON uses for a string. Anything else is refused.
func (p *Password) UnmarshalText(text []byte) error {
	p.Secret = identity.NewSecret(norm.NFC.String(string(text)))

	return nil
}
