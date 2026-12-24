package httpapi

import (
	"errors"
	"log/slog"
	"math"
	"net/http"
	"strconv"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
	"github.com/SamPariat/course-flow/apps/api/internal/platform/logging"
)

const headerRetryAfter = "Retry-After"

// statusOf is the HTTP status of each refusal. The code in the body is what the website reads.
func statusOf(code refusal.Error) int {
	switch code {
	case refusal.ErrSignedOut:
		return http.StatusUnauthorized
	case refusal.ErrNotAllowed, refusal.ErrForeignOrigin, refusal.ErrSuspended, refusal.ErrFeatureOff,
		refusal.ErrWrongPassword:
		return http.StatusForbidden
	case refusal.ErrNotFound, refusal.ErrLinkUnknown:
		return http.StatusNotFound
	case refusal.ErrLinkUsed, refusal.ErrLinkExpired:
		return http.StatusGone
	case refusal.ErrConflict, refusal.ErrOwnerDetailsNeeded:
		return http.StatusConflict
	case refusal.ErrInvalidInput:
		return http.StatusBadRequest
	case refusal.ErrTooManyRequests:
		return http.StatusTooManyRequests
	default:
		return http.StatusInternalServerError
	}
}

func retryAfter(c *gin.Context, wait time.Duration) {
	c.Header(headerRetryAfter, strconv.Itoa(int(math.Ceil(wait.Seconds()))))
}

// failures answers what a use case would not do.
type failures struct{ logger *slog.Logger }

// answer writes the Problem for an error. What is not a refusal is our own fault: INTERNAL, with the cause in the log.
func (f failures) answer(c *gin.Context, err error) {
	if logging.CallerLeft(c.Request.Context(), err) {
		c.AbortWithStatus(logging.StatusCallerLeft)

		return
	}

	code, refused := refusal.CodeOf(err)
	if !refused {
		f.crashed(c, err)
		refuse(c, http.StatusInternalServerError, codeInternal, "Something went wrong on our side.")

		return
	}

	f.logCause(c, err)

	status := statusOf(code)

	var fields []FieldProblem

	if input, ok := errors.AsType[refusal.InputError](err); ok {
		status = http.StatusUnprocessableEntity

		for _, field := range input.Fields {
			fields = append(fields, FieldProblem{Field: field.Field, Rule: field.Rule})
		}
	}

	if wait, ok := errors.AsType[refusal.WaitError](err); ok {
		retryAfter(c, wait.RetryAfter)
	}

	refuse(c, status, string(code), string(code), fields...)
}

// logCause keeps why a permission could not be checked, which the caller is not told.
func (f failures) logCause(c *gin.Context, err error) {
	because, ok := errors.AsType[refusal.BecauseError](err)
	if !ok {
		return
	}

	// The other causes are what a store said, which the code already says.
	if because.Refused == refusal.ErrNotAllowed {
		f.logger.LogAttrs(c.Request.Context(), slog.LevelWarn, "refused",
			slog.Any(logging.KeyError, because.Cause))
	}
}

// crashed writes down an error that is our own fault. Ours say what was being done and never with what.
func (f failures) crashed(c *gin.Context, err error) {
	f.logger.LogAttrs(c.Request.Context(), slog.LevelError, "request failed", slog.Any(logging.KeyError, err))
}
