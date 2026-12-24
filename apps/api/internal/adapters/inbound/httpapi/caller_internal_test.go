package httpapi

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestCallerKey(t *testing.T) {
	t.Parallel()

	for address, key := range map[string]string{
		"203.0.113.7":            "203.0.113.7",
		"::ffff:203.0.113.7":     "203.0.113.7",
		"2001:db8:1:2:3:4:5:6":   "2001:db8:1:2::/64",
		"2001:db8:1:2:ffff::1":   "2001:db8:1:2::/64",
		"2001:db8:1:3::1":        "2001:db8:1:3::/64",
		"fe80::1%en0":            "fe80::/64",
		"not an address at all!": "not an address at all!",
	} {
		assert.Equal(t, key, callerKey(address), address)
	}
}
