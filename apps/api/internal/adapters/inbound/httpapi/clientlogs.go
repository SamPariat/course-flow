package httpapi

import (
	"log/slog"
	"net/http"

	"github.com/gin-gonic/gin"

	"github.com/SamPariat/course-flow/apps/api/internal/platform/logging"
)

const clientLogLimit = 32 << 10

// ClientLogBatch is what the browser's logger sends.
type ClientLogBatch struct {
	Release string           `json:"release" validate:"required,max=40,printascii"`
	Entries []ClientLogEntry `json:"entries" validate:"required,min=1,max=20,dive"`
}

// ClientLogEntry is one error in the browser. There is no free text on purpose: an error's message can quote what a
// student typed, so only its type and stack are sent.
type ClientLogEntry struct {
	Level     string `json:"level"               validate:"required,oneof=warn error"`
	Event     string `json:"event"               validate:"required,oneof=request_failed render_failed script_failed"`
	RequestID string `json:"requestId,omitempty" validate:"omitempty,max=64,printascii"`
	Operation string `json:"operation,omitempty" validate:"omitempty,max=80,alphanum"`
	Route     string `json:"route,omitempty"     validate:"omitempty,max=120,startswith=/,excludesall=?#"`
	Status    int    `json:"status,omitempty"    validate:"omitempty,min=100,max=599"`
	ErrorCode string `json:"errorCode,omitempty" validate:"omitempty,max=60,printascii"`
	ErrorType string `json:"errorType,omitempty" validate:"omitempty,max=60,alphanum"`
	Stack     string `json:"stack,omitempty"     validate:"omitempty,max=4000"`
}

type clientLogsHandler struct {
	input  *InputReader
	logger *slog.Logger
}

// receive writes the browser's errors into the API's own log, under the same field names.
//
//	@Summary	Report errors from the browser
//	@Tags		logs
//	@Accept		json
//	@Param		batch	body	ClientLogBatch	true	"Up to 20 errors"
//	@Success	204
//	@Failure	400	{object}	Problem
//	@Failure	413	{object}	Problem
//	@Failure	422	{object}	Problem
//	@Failure	429	{object}	Problem
//	@Router		/api/v1/client-logs [post]
func (h *clientLogsHandler) receive(c *gin.Context) {
	var batch ClientLogBatch
	if err := h.input.Read(c, clientLogLimit, &batch); err != nil {
		refuseInput(c, err)

		return
	}

	for index := range batch.Entries {
		entry := &batch.Entries[index]
		h.logger.LogAttrs(c.Request.Context(), entry.level(), "browser error", entry.attrs(batch.Release)...)
	}

	c.Status(http.StatusNoContent)
}

func (e *ClientLogEntry) level() slog.Level {
	if e.Level == "warn" {
		return slog.LevelWarn
	}

	return slog.LevelError
}

func (e *ClientLogEntry) attrs(release string) []slog.Attr {
	attrs := []slog.Attr{
		slog.String(logging.KeySource, "web"),
		slog.String("event", e.Event),
		slog.String("web_release", release),
	}

	optional := []struct{ key, value string }{
		{key: "failed_request_id", value: e.RequestID},
		{key: "failed_operation", value: e.Operation},
		{key: "page", value: e.Route},
		{key: "failed_error_code", value: e.ErrorCode},
		{key: "error_type", value: e.ErrorType},
		{key: logging.KeyStack, value: e.Stack},
	}
	for _, field := range optional {
		if field.value != "" {
			attrs = append(attrs, slog.String(field.key, field.value))
		}
	}

	if e.Status != 0 {
		attrs = append(attrs, slog.Int("failed_status", e.Status))
	}

	return attrs
}
