package httpapi

import (
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
)

// The cookies. Over https the name carries __Host-, which a browser accepts only from this very host over https.
const (
	sessionCookie   = "courseflow"
	hostPrefix      = "__Host-"
	headerSetCookie = "Set-Cookie"
)

type cookies struct {
	secure bool
	now    func() time.Time
}

func (k cookies) name(name string) string {
	if k.secure {
		return hostPrefix + name
	}

	return name
}

func (k cookies) read(c *gin.Context, name string) identity.Secret {
	found, err := c.Request.Cookie(k.name(name))
	if err != nil {
		return identity.NewSecret("")
	}

	return identity.NewSecret(found.Value)
}

func (k cookies) set(c *gin.Context, name string, value identity.Secret, expires time.Time) {
	k.write(c, name, value.Reveal(), max(int(expires.Sub(k.now()).Seconds()), 1))
}

func (k cookies) clear(c *gin.Context, name string) {
	k.write(c, name, "", -1)
}

// write takes the place of what was to be said about the same cookie, so an answer says it once.
func (k cookies) write(c *gin.Context, name, value string, maxAge int) {
	// SameSite=Lax is sent along when somebody follows a link to the site, and with nothing another site starts itself.
	//nolint:exhaustruct_v5,gosec // Secure is off only when the site itself is served over http on this computer.
	cookie := &http.Cookie{
		Name: k.name(name), Value: value, Path: "/", MaxAge: maxAge,
		Secure: k.secure, HttpOnly: true, SameSite: http.SameSiteLaxMode,
	}

	header := c.Writer.Header()
	earlier := header.Values(headerSetCookie)
	header.Del(headerSetCookie)

	for _, line := range earlier {
		if !strings.HasPrefix(line, cookie.Name+"=") {
			header.Add(headerSetCookie, line)
		}
	}

	header.Add(headerSetCookie, cookie.String())
}
