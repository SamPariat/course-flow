package httpapi

import (
	"errors"
	"log/slog"

	"github.com/gin-gonic/gin"

	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
	"github.com/SamPariat/course-flow/apps/api/internal/app/signin"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/platform/logging"
	"github.com/SamPariat/course-flow/apps/api/internal/platform/requester"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// keyToken is where the token of the request's session cookie is kept, so the cookie is read once.
const keyToken = "session_token"

// sessionKeeper knows who is asking, and keeps their cookie.
type sessionKeeper struct {
	authenticate *signin.AuthenticateSession
	signOut      *signin.SignOut
	cookies      cookies
	failures     failures
}

// identify reads the cookie, puts the viewer in the request's context, and sends the cookie again when the session now
// ends later. Somebody without a session goes on as nobody. onFailure is for when it cannot be found out.
func (k *sessionKeeper) identify(onFailure func(c *gin.Context, err error)) gin.HandlerFunc {
	return func(c *gin.Context) {
		token := k.cookies.read(c, sessionCookie)
		if token.Reveal() == "" {
			return
		}

		c.Set(keyToken, token)

		found, err := k.authenticate.Execute(c.Request.Context(), signin.AuthenticateInput{Token: token})
		if err != nil {
			if !hasEnded(err) {
				onFailure(c, err)
			}

			return
		}

		if found.Renewed {
			k.cookies.set(c, sessionCookie, token, found.Session.ExpiresAt)
		}

		if scope, inRequest := logging.ScopeFrom(c.Request.Context()); inRequest {
			scope.SetUser(found.Viewer.ID.String())
		}

		c.Request = c.Request.WithContext(requester.With(c.Request.Context(), found.Viewer))
	}
}

// hasEnded is true when there is no running session: also one that ended while it was being renewed.
func hasEnded(err error) bool {
	code, refused := refusal.CodeOf(err)

	return (refused && code == refusal.ErrSignedOut) || errors.Is(err, ports.ErrNotFound)
}

// tokenOf returns what identify read, or nothing.
func tokenOf(c *gin.Context) identity.Secret {
	if value, found := c.Get(keyToken); found {
		if token, ok := value.(identity.Secret); ok {
			return token
		}
	}

	return identity.NewSecret("")
}

// viewer returns who is signed in, and answers SIGNED_OUT when nobody is.
func (k *sessionKeeper) viewer(c *gin.Context) (access.Viewer, bool) {
	viewer, found := requester.From(c.Request.Context())
	if !found {
		k.failures.answer(c, refusal.ErrSignedOut)
	}

	return viewer, found
}

// start gives the browser a new session. An older one it had ends, so a sign-in leaves one session and one cookie.
// The person's own was ended by the sign-in itself. Somebody else's is ended here, in a transaction of its own.
func (k *sessionKeeper) start(c *gin.Context, signedIn *signin.SignedIn) {
	if older := tokenOf(c); older.Reveal() != "" {
		err := k.signOut.Execute(c.Request.Context(), signin.SignOutInput{Token: older})
		if err != nil && !logging.CallerLeft(c.Request.Context(), err) {
			// The new session is there, and the older cookie is about to be replaced.
			k.failures.logger.LogAttrs(c.Request.Context(), slog.LevelError, "older session not ended",
				slog.Any(logging.KeyError, err))
		}
	}

	k.cookies.set(c, sessionCookie, signedIn.Token, signedIn.Session.ExpiresAt)
}
