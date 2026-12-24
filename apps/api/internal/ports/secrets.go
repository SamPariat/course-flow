package ports

import "github.com/SamPariat/course-flow/apps/api/internal/domain/identity"

// Secrets makes and hashes everything that proves who somebody is, passwords excepted.
type Secrets interface {
	// NewToken returns 256 random bits, safe to put in a link or a cookie.
	NewToken() identity.Secret
	// NewDeviceCode returns 8 characters that are easy to type, without 0, O, 1, I or L.
	NewDeviceCode() identity.Secret
	Hash(secret identity.Secret) identity.SecretHash
	// IsOwnerCode compares with OWNER_SETUP_CODE in constant time. It is false when no code is set.
	IsOwnerCode(secret identity.Secret) bool
}
