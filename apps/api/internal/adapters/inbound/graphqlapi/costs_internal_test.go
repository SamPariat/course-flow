package graphqlapi

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/adapters/inbound/graphqlapi/fault"
	"github.com/SamPariat/course-flow/apps/api/internal/adapters/inbound/graphqlapi/resolvers"
)

// The limits as the handler has them. An operation within them reaches a resolver, which here has no use cases and so
// answers anything but INVALID_INPUT.
func limited(t *testing.T) fixture {
	t.Helper()

	return newFixture(t, &resolvers.Resolver{}, func(settings *options) {
		settings.maxDepth, settings.maxComplexity = maxDepth, maxComplexity
	})
}

func refusedForItsShape(t *testing.T, got served) bool {
	t.Helper()

	for _, shown := range got.Errors {
		if shown.Extensions["code"] == fault.CodeInvalidInput {
			return true
		}
	}

	return false
}

const (
	fullSubject = `subject { id name short slot can { editSyllabus }
		courses { id name colour visibility can { manage editMaterial } } }`
	fullSyllabus = `{ version kind label fileName code rawText readings importedAt updatedAt editedAfterImport ` +
		fullSubject + `
		units { id label title hours flags { code text }
			topics { id number title group name addedByHand flags { code text }
				subtopics { id title flags { code text } } } }
		repeats { keep { id title name subtopics { id title } } extra { id title name subtopics { id title } } } }`
	fullDraft = `{ mode problem splitFromParagraphs skipped { text reason }
		units { label title hours flags { code text }
			topics { number title group flags { code text } subtopics { title flags { code text } } } } }`
	preview   = `previewSyllabus(subjectId: "os", text: $text) `
	importing = `importSyllabus(input: {subjectId: "os", baseVersion: 0, text: "a"}) `
)

func TestWhatTheScreensAskForFitsTheLimits(t *testing.T) {
	t.Parallel()

	course := `course { id name colour visibility can { manage editMaterial } ` + fullSubject + ` }`
	text := map[string]any{"text": "Unit 1"}

	for name, query := range map[string]string{
		"a whole syllabus": `{ syllabus(subjectId: "os") ` + fullSyllabus + ` }`,
		"a change": `mutation { changeSyllabus(subjectId: "os", baseVersion: 1, change: {deleteUnit: "u"}) ` +
			fullSyllabus + ` }`,
		"an import": `mutation { ` + importing + fullSyllabus + ` }`,
		"a preview": `query($text: String!) { ` + preview + fullDraft + ` }`,
		"material": `{ courseMaterial(courseId: "os_full") { id kind title url markdown published version
			updatedAt deletedAt ` + course + ` } }`,
		"library": `{ library { id kind title url updatedAt status ` + course + ` } }`,
		"courses": `{ courses { id name colour visibility can { manage editMaterial } ` + fullSubject + ` } }`,
		"subjects": `{ subjects { id name short slot can { editSyllabus }
			courses { id name colour visibility can { manage editMaterial } } } }`,
		"the people": `{ people { nodes { id displayName email courses { id name colour ` + fullSubject + ` } }
			total endCursor } }`,
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()

			got := limited(t).ask(t, query, text)
			assert.False(t, refusedForItsShape(t, got), "%s", got.body)
		})
	}
}

func TestAnExpensiveOperationIsRefused(t *testing.T) {
	t.Parallel()

	nested := func(times int) string {
		return "id " + strings.Repeat("subject { courses { ", times) + "id " + strings.Repeat("} } ", times)
	}
	aliased := func(times int, field string) string {
		all := new(strings.Builder)
		for index := range times {
			_, err := all.WriteString(" a" + strings.Repeat("x", index) + ": " + field)
			require.NoError(t, err)
		}

		return all.String()
	}
	text := map[string]any{"text": "Unit 1"}

	for name, query := range map[string]string{
		"courses of subjects of courses, three deep": `{ courses { ` + nested(3) + ` } }`,
		"the same under a mutation": `mutation { takeCourse(courseId: "os_full",
			personId: "00000000-0000-0000-0000-000000000000") { ` + nested(3) + ` } }`,
		"deeper than any screen":     `{ courses { ` + nested(4) + ` } }`,
		"many times the same list":   `{ ` + aliased(30, "subjects { courses { id } }") + ` }`,
		"two previews in one":        `query($text: String!) { ` + aliased(2, preview+"{ units { title } }") + ` }`,
		"two imports in one request": `mutation { ` + aliased(2, importing+`{ version }`) + ` }`,
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()

			got := limited(t).ask(t, query, text)
			assert.True(t, refusedForItsShape(t, got), "%s", got.body)
		})
	}
}

// A browser sends a character as itself, so the longest text of four-byte characters is 800,000 bytes.
func TestTheLongestSyllabusTextIsRead(t *testing.T) {
	t.Parallel()

	for _, one := range []string{"𝔸", "अ", "\n"} {
		longest := map[string]any{"text": strings.Repeat(one, 200_000)}
		query := `query($text: String!) { ` + preview + `{ units { title } } }`
		got := limited(t).ask(t, query, longest)
		assert.False(t, refusedForItsShape(t, got), "%.200s", got.body)

		longest["text"] = strings.Repeat(one, 200_001)
		assert.True(t, refusedForItsShape(t, limited(t).ask(t, query, longest)))
	}
}
