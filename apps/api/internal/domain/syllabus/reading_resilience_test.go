//go:build !race

// Without the race detector, which makes regular expressions allocate twenty times as much.

// cspell:words paralleltest

package syllabus_test

// Reading the worst texts that are accepted: each takes a moment and tens of megabytes at most, as only two are read at
// once on a server of 512.

import (
	"runtime"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/syllabus"
)

// The most characters a text may have.
const longestText = 200_000

func filled(piece string) string {
	return strings.Repeat(piece, longestText/len([]rune(piece)))
}

//nolint:paralleltest // It measures what is allocated.
func TestTheWorstTextsAreReadQuickly(t *testing.T) {
	const (
		slowest = 2 * time.Second
		// All that was allocated, much of which is free again before the end.
		most = 256 << 20
	)

	texts := map[string]string{
		"one line without an end":      filled("a"),
		"one paragraph of short items": filled("a, "),
		"dashes":                       filled("a - "),
		"full stops":                   filled("a. "),
		"open brackets":                filled("("),
		"empty lines":                  filled("\n"),
		"spaces":                       "Unit 1\n" + filled(" "),
		"a unit on every line":         filled("Unit 1\n"),
		"a topic on every line":        "Unit 1\n" + filled("- a\n"),
		"numbers":                      filled("1.1.1.1 "),
		"nested JSON":                  filled("["),
		"letters outside ASCII":        filled("é: ü; "),
	}

	for name, text := range texts {
		var before, after runtime.MemStats

		runtime.ReadMemStats(&before)

		started := time.Now()

		syllabus.Read(text, syllabus.ModeAuto)

		took := time.Since(started)

		runtime.ReadMemStats(&after)

		allocated := after.TotalAlloc - before.TotalAlloc
		t.Logf("%s: %v, %d MB", name, took, allocated>>20)
		assert.Less(t, took, slowest, name)
		assert.Less(t, allocated, uint64(most), name)
	}
}
