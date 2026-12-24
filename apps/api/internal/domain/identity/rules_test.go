package identity_test

import (
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
)

func moment() time.Time { return time.Date(2026, 12, 23, 10, 0, 0, 0, time.UTC) }

func TestInviteStateIsWorkedOutFromTheTime(t *testing.T) {
	t.Parallel()

	now := moment()
	revoked := now.Add(-time.Minute)
	open := identity.Invite{MaxUses: 2, Uses: 1, ExpiresAt: now.Add(time.Second)}

	used := open
	used.Uses = 2

	expired := open
	expired.ExpiresAt = now

	gone := used
	gone.RevokedAt = &revoked

	assert.Equal(t, identity.InviteOpen, open.State(now))
	assert.Equal(t, identity.InviteUsed, used.State(now))
	assert.Equal(t, identity.InviteExpired, expired.State(now), "it ends at the moment it expires")
	assert.Equal(t, identity.InviteRevoked, gone.State(now))
}

func TestASessionIsRenewedAtMostOnceAnHour(t *testing.T) {
	t.Parallel()

	now := moment()
	session := identity.Session{LastUsedAt: now}

	assert.False(t, session.IsDueForRenewal(now.Add(time.Hour-time.Second)))
	assert.True(t, session.IsDueForRenewal(now.Add(time.Hour)))

	renewed := session.Renewed(now.Add(2 * time.Hour))

	assert.Equal(t, now.Add(2*time.Hour), renewed.LastUsedAt)
	assert.Equal(t, now.Add(2*time.Hour).Add(180*24*time.Hour), renewed.ExpiresAt)
}

func TestDeviceCodesIgnoreDashesAndCase(t *testing.T) {
	t.Parallel()

	for _, typed := range []string{"abcd-efgh", " ABCD EFGH ", "AbCdEfGh", "ab-cd-ef-gh"} {
		code, ok := identity.ReadDeviceCode(typed)

		assert.True(t, ok)
		assert.Equal(t, "ABCDEFGH", code.Reveal())
	}

	for _, typed := range []string{"", "ABCD-EFG", "ABCD-EFGH-K"} {
		_, ok := identity.ReadDeviceCode(typed)

		assert.False(t, ok)
	}

	assert.Equal(t, "ABCD-EFGH", identity.ShowDeviceCode(identity.NewSecret("ABCDEFGH")).Reveal())
}

func TestDisplayNamesAreTrimmedAndShort(t *testing.T) {
	t.Parallel()

	name, ok := identity.CleanDisplayName("  Tara  ")
	assert.True(t, ok)
	assert.Equal(t, "Tara", name)

	_, ok = identity.CleanDisplayName(strings.Repeat("ü", 40))
	assert.True(t, ok, "characters are counted, not bytes")

	for _, wrong := range []string{"", "   ", strings.Repeat("a", 41), "two\nlines"} {
		_, ok = identity.CleanDisplayName(wrong)
		assert.False(t, ok)
	}
}

func TestTimeZonesAreIANANames(t *testing.T) {
	t.Parallel()

	assert.True(t, identity.IsTimeZone("Asia/Kolkata"))
	assert.True(t, identity.IsTimeZone("UTC"))

	for _, wrong := range []string{"", "Local", "Mars/Olympus", "../etc/passwd", strings.Repeat("a", 65)} {
		assert.False(t, identity.IsTimeZone(wrong))
	}
}
