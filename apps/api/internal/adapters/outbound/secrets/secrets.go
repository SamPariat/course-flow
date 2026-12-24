// cspell:words ABCDEFGHJKMNPQRSTUVWXYZ

// Package secrets makes and hashes what proves who somebody is.
package secrets

import (
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"errors"
	"math/big"
	"strings"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/platform/logging"
)

const (
	tokenBytes        = 32
	deviceCodeLength  = 8
	shortestOwnerCode = 16
	// deviceAlphabet leaves out 0, O, 1, I and L.
	deviceAlphabet = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"
)

var errOwnerCodeShort = errors.New("OWNER_SETUP_CODE must have at least 16 characters")

// Secrets implements ports.Secrets.
type Secrets struct {
	ownerCode *[sha256.Size]byte
}

// New returns the secrets. An empty ownerCode turns signing in with a code off.
func New(ownerCode logging.Secret) (*Secrets, error) {
	code := ownerCode.Reveal()
	if code == "" {
		return &Secrets{ownerCode: nil}, nil
	}

	if len(code) < shortestOwnerCode {
		return nil, errOwnerCodeShort
	}

	hash := sha256.Sum256([]byte(code))

	return &Secrets{ownerCode: &hash}, nil
}

// NewToken implements ports.Secrets.
func (*Secrets) NewToken() identity.Secret {
	random := make([]byte, tokenBytes)
	// Read never fails: it stops the program when the system has no randomness to give.
	_, _ = rand.Read(random)

	return identity.NewSecret(base64.RawURLEncoding.EncodeToString(random))
}

// NewDeviceCode implements ports.Secrets.
func (*Secrets) NewDeviceCode() identity.Secret {
	code := make([]byte, deviceCodeLength)
	size := big.NewInt(int64(len(deviceAlphabet)))

	for index := range code {
		// Int fails only when the system has no randomness, and then nothing may be handed out.
		chosen, err := rand.Int(rand.Reader, size)
		if err != nil {
			panic("no randomness")
		}

		code[index] = deviceAlphabet[chosen.Int64()]
	}

	return identity.NewSecret(string(code))
}

// Hash implements ports.Secrets. A typed device code ignores case, dashes and spaces.
func (*Secrets) Hash(secret identity.Secret) identity.SecretHash {
	return sha256.Sum256([]byte(canonical(secret.Reveal())))
}

// canonical rewrites what looks like a device code the way it was made. A token is far longer, so it is never touched.
func canonical(text string) string {
	code := strings.ToUpper(strings.NewReplacer("-", "", " ", "").Replace(text))
	if len(code) != deviceCodeLength || strings.Trim(code, deviceAlphabet) != "" {
		return text
	}

	return code
}

// IsOwnerCode implements ports.Secrets. Hashes are compared, so that the time taken says nothing about the length.
func (s *Secrets) IsOwnerCode(secret identity.Secret) bool {
	if s.ownerCode == nil {
		return false
	}

	offered := sha256.Sum256([]byte(secret.Reveal()))

	return subtle.ConstantTimeCompare(offered[:], s.ownerCode[:]) == 1
}
