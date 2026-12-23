package httpapi

import (
	"errors"
	"net/http"

	"github.com/gin-gonic/gin"
	"github.com/go-playground/validator/v10"

	"github.com/SamPariat/course-flow/apps/api/internal/platform/logging"
)

// Codes a caller can act on. They are part of the API: the website chooses its wording by them.
const (
	codeInvalidInput = "INVALID_INPUT"
	codeNotFound     = "NOT_FOUND"
	codeTooLarge     = "TOO_LARGE"
	codeTooMany      = "TOO_MANY_REQUESTS"
	codeInternal     = "INTERNAL"
	codeUnavailable  = "UNAVAILABLE"
)

// Problem is the body of every refused request.
type Problem struct {
	Code      string         `json:"code"             example:"INVALID_INPUT"`
	Message   string         `json:"message"          example:"Some fields need another look."`
	RequestID string         `json:"requestId"        example:"01JFQ6V8Z3K9T2M4"`
	Fields    []FieldProblem `json:"fields,omitempty"`
}

// FieldProblem says which field was refused and by which rule.
type FieldProblem struct {
	Field string `json:"field" example:"entries[0].event"`
	Rule  string `json:"rule"  example:"required"`
}

func refuse(c *gin.Context, status int, code, message string, fields ...FieldProblem) {
	problem := Problem{Code: code, Message: message, RequestID: "", Fields: fields}

	if scope, found := logging.ScopeFrom(c.Request.Context()); found {
		scope.SetErrorCode(code)
		problem.RequestID = scope.RequestID()
	}

	c.AbortWithStatusJSON(status, problem)
}

// refuseInput answers a body that could not be read or did not pass its rules.
func refuseInput(c *gin.Context, err error) {
	if _, tooLarge := errors.AsType[*http.MaxBytesError](err); tooLarge {
		refuse(c, http.StatusRequestEntityTooLarge, codeTooLarge, "That is more than this address accepts.")

		return
	}

	failures, ok := errors.AsType[validator.ValidationErrors](err)
	if !ok {
		refuse(c, http.StatusBadRequest, codeInvalidInput, "The request could not be read.")

		return
	}

	fields := make([]FieldProblem, 0, len(failures))
	for _, failure := range failures {
		fields = append(fields, FieldProblem{Field: fieldPath(failure.Namespace()), Rule: failure.Tag()})
	}

	refuse(c, http.StatusUnprocessableEntity, codeInvalidInput, "Some fields need another look.", fields...)
}
