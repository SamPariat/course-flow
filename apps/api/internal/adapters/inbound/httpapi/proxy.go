package httpapi

import (
	"crypto/sha256"
	"crypto/subtle"
	"net/http"
	"net/netip"
	"strings"

	"github.com/gin-gonic/gin"

	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
	"github.com/SamPariat/course-flow/apps/api/internal/platform/logging"
)

const (
	headerProxySecret  = "X-Site-Proxy-Secret" //nolint:gosec // The header's name.
	headerForwardedFor = "X-Forwarded-For"
	// keyVisitor holds the address that the website's host said the request came from.
	keyVisitor = "visitor_address"
)

// guardProxy lets in only what came through the website's host, which adds the secret to each request. Health checks
// come from the API's own host and pass without it. Without a secret there is no such host, and nothing is asked.
//
// A request that is turned away costs one hash and its line in the log: nobody is looked up and no body is read, so it
// has no limit of its own.
func guardProxy(secret logging.Secret) gin.HandlerFunc {
	want := sha256.Sum256([]byte(secret.Reveal()))

	return func(c *gin.Context) {
		path := c.Request.URL.Path
		if secret.IsEmpty() || path == routeLive || path == routeReady {
			return
		}

		// Hashes are compared, so that the time taken says nothing about the length.
		offered := sha256.Sum256([]byte(c.GetHeader(headerProxySecret)))
		if subtle.ConstantTimeCompare(offered[:], want[:]) != 1 {
			code := string(refusal.ErrNotAllowed)
			refuse(c, http.StatusForbidden, code, code)

			return
		}

		c.Set(keyVisitor, visitorOf(c))
	}
}

// visitorOf is the first address in X-Forwarded-For: the website's host writes the header anew, and the proxies after
// it add to the end. Ask only when the secret was right. Anything but one address there leaves the connection's.
func visitorOf(c *gin.Context) string {
	first, _, _ := strings.Cut(c.GetHeader(headerForwardedFor), ",")

	address, err := netip.ParseAddr(strings.TrimSpace(first))
	if err != nil {
		return c.RemoteIP()
	}

	return address.String()
}
