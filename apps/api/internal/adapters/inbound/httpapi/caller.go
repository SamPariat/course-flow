package httpapi

import (
	"net/netip"

	"github.com/gin-gonic/gin"
)

// One network gets the last 64 bits of an IPv6 address to choose from, so they are not told apart.
const ipv6Network = 64

// callerKey is who is counted: an IPv4 address, or the /64 of an IPv6 one. The rate limit and the limit on wrong codes
// use the same.
func callerKey(address string) string {
	parsed, err := netip.ParseAddr(address)
	if err != nil {
		return address
	}

	parsed = parsed.Unmap().WithZone("")
	if parsed.Is4() {
		return parsed.String()
	}

	network, err := parsed.Prefix(ipv6Network)
	if err != nil {
		return parsed.String()
	}

	return network.String()
}

// callerOf reads the address the website's host named, when there is such a host, and otherwise what TRUSTED_PROXIES
// decides.
func callerOf(c *gin.Context) string {
	if visitor := c.GetString(keyVisitor); visitor != "" {
		return callerKey(visitor)
	}

	return callerKey(c.ClientIP())
}
