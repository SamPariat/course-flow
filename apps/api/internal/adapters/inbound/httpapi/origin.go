package httpapi

import (
	"mime"
	"net/http"

	"github.com/gin-gonic/gin"

	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
)

// guardChanges stands in front of everything that changes something, so that another site cannot use somebody's
// cookie. A browser says which page a request comes from, and only sends JSON across sites when it was allowed to.
func guardChanges(origin string) gin.HandlerFunc {
	return func(c *gin.Context) {
		// An address nobody planned for is answered as such.
		if c.FullPath() == "" {
			return
		}

		switch c.Request.Method {
		case http.MethodGet, http.MethodHead, http.MethodOptions:
			return
		default:
		}

		if c.GetHeader("Origin") != origin {
			code := string(refusal.ErrForeignOrigin)
			refuse(c, http.StatusForbidden, code, code)

			return
		}

		media, _, err := mime.ParseMediaType(c.GetHeader("Content-Type"))
		if err != nil || media != "application/json" {
			refuse(c, http.StatusBadRequest, codeInvalidInput, "The body has to be application/json.")
		}
	}
}
