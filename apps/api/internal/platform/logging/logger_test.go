package logging_test

import (
	"bytes"
	"encoding/json"
	"fmt"
	"log/slog"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/platform/logging"
)

func newLogger(out *bytes.Buffer) *slog.Logger {
	return logging.New(out, logging.Options{Service: "api", Release: "abc123", Level: slog.LevelInfo})
}

func readLine(t *testing.T, out *bytes.Buffer) map[string]any {
	t.Helper()

	var line map[string]any
	require.NoError(t, json.Unmarshal(out.Bytes(), &line))

	return line
}

func TestEveryLineIsOneJSONObject(t *testing.T) {
	t.Parallel()

	var out bytes.Buffer
	newLogger(&out).LogAttrs(t.Context(), slog.LevelInfo, "two\nlines", slog.String("route", "/a\"b"))

	assert.Equal(t, 1, bytes.Count(out.Bytes(), []byte("\n")), "a line break in a message must not break the line")

	line := readLine(t, &out)
	assert.Equal(t, "api", line["service"])
	assert.Equal(t, "abc123", line["release"])
	assert.Regexp(t, `^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$`, line["time"])
}

func TestLinesCarryTheRequestBehindThem(t *testing.T) {
	t.Parallel()

	var out bytes.Buffer

	ctx, scope := logging.WithScope(t.Context(), "request-1")
	scope.SetUser("user-1")
	scope.SetOperation("TickLecture")
	newLogger(&out).LogAttrs(ctx, slog.LevelInfo, "request")

	line := readLine(t, &out)
	assert.Equal(t, "request-1", line[logging.KeyRequestID])
	assert.Equal(t, "user-1", line[logging.KeyUserID])
	assert.Equal(t, "TickLecture", line[logging.KeyOperation])
}

func TestSummaryAddsUpDatabaseTime(t *testing.T) {
	t.Parallel()

	_, scope := logging.WithScope(t.Context(), "request-1")
	scope.AddDatabaseTime(1500 * time.Microsecond)
	scope.AddDatabaseTime(time.Millisecond)
	scope.SetErrorCode("NOT_FOUND")

	assert.Equal(t, []slog.Attr{
		slog.Float64(logging.KeyDBMS, 2.5),
		slog.String(logging.KeyErrorCode, "NOT_FOUND"),
	}, scope.Summary())
}

func TestSecretsHideThemselves(t *testing.T) {
	t.Parallel()

	const value = "sb_secret_canary"

	secret := logging.NewSecret(value)

	asJSON, err := json.Marshal(map[string]any{"key": secret})
	require.NoError(t, err)

	var out bytes.Buffer
	newLogger(&out).LogAttrs(t.Context(), slog.LevelInfo, "test", slog.Any("secret", secret))

	for name, text := range map[string]string{
		"logged":  out.String(),
		"json":    string(asJSON),
		"%+v":     fmt.Sprintf("%+v", struct{ Key logging.Secret }{secret}),
		"%#v":     fmt.Sprintf("%#v", secret),
		"%s":      secret.String(),
		"wrapped": fmt.Errorf("failed with %v", secret).Error(), //nolint:err113 // The text is what is being tested.
	} {
		assert.NotContains(t, text, value, name)
	}

	assert.Equal(t, value, secret.Reveal())
}
