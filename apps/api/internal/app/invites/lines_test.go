// cspell:words Asha paralleltest

package invites_test

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/app/fakes"
	"github.com/SamPariat/course-flow/apps/api/internal/app/invites"
	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
)

// read says for each row its line and address, or that the line could not be read.
func read(t *testing.T, file string) map[int]string {
	t.Helper()

	rows, err := preview(fakes.NewWorld(), file)
	require.NoError(t, err)

	found := map[int]string{}

	for _, row := range rows {
		found[row.Line] = row.Email

		if len(row.Problems) == 1 && row.Problems[0] == invites.LineUnreadable {
			assert.Empty(t, row.Email, "line %d", row.Line)
			assert.Empty(t, row.DisplayName, "line %d", row.Line)
			assert.Empty(t, row.Courses, "line %d", row.Line)

			found[row.Line] = "unreadable"
		}
	}

	return found
}

func TestABadLineSpoilsOnlyItself(t *testing.T) {
	t.Parallel()

	for name, test := range map[string]struct {
		file string
		rows map[int]string
	}{
		"a quote that is not closed": {
			"email,name\na@example.com,A\nb@example.com,\"B\nc@example.com,C\nd@example.com,D\n",
			map[int]string{2: "a@example.com", 3: "unreadable", 4: "c@example.com", 5: "d@example.com"},
		},
		"text behind a closing quote": {
			"email,name\n\"a@example.com\"x,A\r\nb@example.com,B\r\n",
			map[int]string{2: "unreadable", 3: "b@example.com"},
		},
		"a cell over two lines": {
			"email,name\na@example.com,\"two\nlines\",\nb@example.com,B\n",
			map[int]string{2: "unreadable", 3: "unreadable", 4: "b@example.com"},
		},
		"a person inside a quoted cell": {
			"email,name,courses,notes\n" +
				"a@example.com,Asha,,\"replaces:\n" +
				"b@example.com,Old Person,maths\n" +
				"(left)\"\n" +
				"c@example.com,C\n",
			map[int]string{2: "unreadable", 3: "unreadable", 4: "unreadable", 5: "c@example.com"},
		},
		"quotes inside a cell over three lines": {
			"name,email,courses\n\"Asha\nsays \"\"hi\"\"\nRao\",a@example.com,maths\n",
			map[int]string{2: "unreadable", 3: "unreadable", 4: "unreadable"},
		},
		"a cell opened behind another fault": {
			"email,name,notes\na@example.com,\"x\"y,\"replaces:\nb@example.com,Old\n)\"\n",
			map[int]string{2: "unreadable", 3: "unreadable", 4: "unreadable"},
		},
		"a mark at the end of a name, with no quote open": {
			"email,name\na@example.com,Sam 5\"\n",
			map[int]string{2: "a@example.com"},
		},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()

			assert.Equal(t, test.rows, read(t, test.file))
		})
	}
}

func TestAStrayQuoteIsReadAsWritten(t *testing.T) {
	t.Parallel()

	rows, err := preview(
		fakes.NewWorld(),
		"email,name\na@example.com,Jo \"JJ\" Smith\nb@example.com,\"Rao \"\"R\"\"\"\n",
	)

	require.NoError(t, err)
	require.Len(t, rows, 2)
	assert.Equal(t, `Jo "JJ" Smith`, rows[0].DisplayName)
	assert.Equal(t, `Rao "R"`, rows[1].DisplayName)
}

func TestWhatStillRefusesTheWholeFile(t *testing.T) {
	t.Parallel()

	for name, test := range map[string]struct{ file, rule string }{
		"a heading that cannot be read": {"\"email\na@example.com\n", refusal.RuleFormat},
		"501 lines that cannot be read": {"email\n" + strings.Repeat("\"a\n", 501), refusal.RuleTooLong},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()

			_, err := preview(fakes.NewWorld(), test.file)

			assertFields(t, err, refusal.Field{Field: "csv", Rule: test.rule})
		})
	}
}

func TestEveryKindOfLineEndSeparatesPeople(t *testing.T) {
	t.Parallel()

	for name, file := range map[string]string{
		"a lone return among the others": "email,name\r\na@example.com,Ann\rb@example.com,Bob\r\n",
		"only returns":                   "email,name\ra@example.com,Ann\rb@example.com,Bob\r",
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()

			assert.Equal(t, map[int]string{2: "a@example.com", 3: "b@example.com"}, read(t, file))
		})
	}
}

// Copying the cell at every doubled quote cost seconds, and each copy is one allocation. Not parallel, because
// AllocsPerRun counts what everybody allocates.
func TestALongQuotedCellIsNotCopiedAtEveryQuote(t *testing.T) { //nolint:paralleltest // It counts allocations.
	file := "email,name\na@example.com,\"" + strings.Repeat(`""`, 99_000) + "\"\n"
	world := fakes.NewWorld()

	allocations := testing.AllocsPerRun(1, func() {
		rows, err := preview(world, file)

		require.NoError(t, err)
		require.Len(t, rows, 1)
	})

	assert.Less(t, allocations, 1000.0)
}
