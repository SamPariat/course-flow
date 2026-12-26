// cspell:words COCSC CACSC CDCSC

package received_test

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/adapters/outbound/received"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/syllabus"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

var _ ports.ReceivedSyllabi = (*received.Library)(nil)

func library(t *testing.T) *received.Library {
	t.Helper()

	made, err := received.New()
	require.NoError(t, err)

	return made
}

func TestEverySubjectOfTheOldAppHasItsDocument(t *testing.T) {
	t.Parallel()

	made := library(t)

	for subject, id := range map[string]string{
		"se": "se-plan", "daa": "daa-img", "os": "os-pdf", "adc": "adc-chat", "cn": "cn-img",
	} {
		documents := made.OfSubject(subject)
		require.Len(t, documents, 1, subject)
		assert.Equal(t, id, documents[0].ID)
		assert.Equal(t, subject, documents[0].SubjectID)
		assert.Equal(t, syllabus.KindReceived, documents[0].Source.Kind)
		assert.NotEmpty(t, documents[0].Source.Label)
		assert.NotEmpty(t, documents[0].Source.RawText)
		assert.NotEmpty(t, documents[0].Method)
		assert.NotEmpty(t, documents[0].ReceivedOn)
		assert.NotEmpty(t, documents[0].Units)
	}
}

// documentOf is the one document of a subject.
func documentOf(t *testing.T, made *received.Library, subject string) syllabus.Received {
	t.Helper()

	found := made.OfSubject(subject)
	require.NotEmpty(t, found, subject)

	return found[0]
}

func TestADocumentKeepsWhatTheOldAppHad(t *testing.T) {
	t.Parallel()

	document := documentOf(t, library(t), "se")
	assert.Equal(t, "SE_1_Books_1_Syllabus_Plan.pdf", document.Source.FileName)
	assert.Equal(t, syllabus.FormatPDF, document.Format)
	assert.Equal(t, "se-plan-u1", document.Units[0].ID)
	assert.Equal(t, "Unit 1", document.Units[0].Label)
	assert.Equal(t, "se-plan-u1-t1", document.Units[0].Topics[0].ID)
	assert.Equal(t, "1.1", document.Units[0].Topics[0].Number)
	assert.NotEmpty(t, document.Units[0].Topics[0].Subtopics)

	assert.Equal(t, "COCSC301/ CACSC301/ CDCSC301", documentOf(t, library(t), "os").Source.Code)

	notes := 0

	for _, subject := range []string{"se", "daa", "os", "adc", "cn"} {
		for _, unit := range documentOf(t, library(t), subject).Units {
			for _, topic := range unit.Topics {
				for _, flag := range topic.Flags {
					assert.Equal(t, syllabus.FlagNote, flag.Code)
					assert.NotEmpty(t, flag.Text)

					notes++
				}
			}
		}
	}

	assert.Equal(t, 5, notes)
}

func TestASubjectWithoutADocumentHasNone(t *testing.T) {
	t.Parallel()

	assert.Empty(t, library(t).OfSubject("maths"))
}

func TestWhatOneCallerChangesTheNextDoesNotSee(t *testing.T) {
	t.Parallel()

	made := library(t)
	first := documentOf(t, made, "se")
	first.Units[0].Topics[0].Title = "changed"
	first.Units[0].ID = "changed"

	second := documentOf(t, made, "se")
	assert.NotEqual(t, "changed", second.Units[0].ID)
	assert.NotEqual(t, "changed", second.Units[0].Topics[0].Title)
}
