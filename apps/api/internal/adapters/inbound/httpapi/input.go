package httpapi

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"reflect"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/go-playground/validator/v10"
)

var errTrailingData = errors.New("more than one JSON value")

// InputReader reads request bodies into structs and applies their `validate` tags.
type InputReader struct {
	validate *validator.Validate
}

// NewInputReader returns a reader that names fields the way the JSON does.
func NewInputReader() *InputReader {
	validate := validator.New(validator.WithRequiredStructEnabled())
	validate.RegisterTagNameFunc(jsonName)

	return &InputReader{validate: validate}
}

// Read fills target from the body. Unknown fields, a second JSON value and more than limit bytes are all refused.
func (r *InputReader) Read(c *gin.Context, limit int64, target any) error {
	decoder := json.NewDecoder(http.MaxBytesReader(c.Writer, c.Request.Body, limit))
	decoder.DisallowUnknownFields()

	if err := decoder.Decode(target); err != nil {
		return fmt.Errorf("decode body: %w", err)
	}

	if _, err := decoder.Token(); !errors.Is(err, io.EOF) {
		return errTrailingData
	}

	if err := r.validate.StructCtx(c.Request.Context(), target); err != nil {
		return fmt.Errorf("validate body: %w", err)
	}

	return nil
}

//nolint:gocritic // The validator fixes this signature.
func jsonName(field reflect.StructField) string {
	name, _, _ := strings.Cut(field.Tag.Get("json"), ",")
	if name == "-" {
		return ""
	}

	return name
}

// fieldPath drops the struct's own name from "ClientLogBatch.entries[0].event".
func fieldPath(namespace string) string {
	if _, path, found := strings.Cut(namespace, "."); found {
		return path
	}

	return namespace
}
