package invites_test

import (
	"context"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/app/fakes"
	"github.com/SamPariat/course-flow/apps/api/internal/app/invites"
	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
)

func preview(world *fakes.World, csv string) ([]invites.UploadRow, error) {
	return invites.NewPreviewPeopleUpload(world.Database, world.Authorizer).Execute(context.Background(),
		invites.PreviewPeopleUploadInput{Viewer: fakes.Viewer(&world.Owner), CSV: csv})
}

func TestPreviewReadsWhatSpreadsheetsWrite(t *testing.T) {
	t.Parallel()

	for name, file := range map[string]string{
		"plain":              "email,name,courses\nmaya@example.com,\"Rao, Maya\",maths se\n",
		"a byte-order mark":  "\xef\xbb\xbf" + "email,name,courses\nmaya@example.com,\"Rao, Maya\",maths se\n",
		"CRLF":               "email,name,courses\r\nmaya@example.com,\"Rao, Maya\",maths se\r\n",
		"semicolons":         "Email;Name;Courses\r\nmaya@example.com;\"Rao, Maya\";maths se\r\n;;\r\n",
		"another order":      " COURSES , Name ,EMAIL,note\nmaths  se,\"Rao, Maya\",Maya@Example.com,hello\n",
		"blank lines behind": "email,name,courses\nmaya@example.com,\"Rao, Maya\",maths se\n\n,,\n",
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()

			world := fakes.NewWorld()

			rows, err := preview(world, file)

			require.NoError(t, err)
			require.Len(t, rows, 1)
			assert.Equal(t, 2, rows[0].Line)
			assert.Equal(t, "maya@example.com", rows[0].Email)
			assert.Equal(t, "Rao, Maya", rows[0].DisplayName)
			assert.Equal(t, world.Database.State.Courses, rows[0].Courses)
			assert.Empty(t, rows[0].Problems)
			assert.Empty(t, world.Database.State.Invites, "nothing is saved")
		})
	}
}

func TestPreviewNamesEveryProblem(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()
	file := "email,name,courses\n" +
		",Nobody,\n" +
		"wrong,,art maths\n" +
		"maya@example.com,\"two, in one cell\",\n" +
		"MAYA@example.com,,\n" +
		"tara@example.com," + strings.Repeat("a", 41) + ",\n"

	rows, err := preview(world, file)

	require.NoError(t, err)
	require.Len(t, rows, 5)

	assert.Equal(t, []invites.UploadProblem{invites.EmailMissing}, rows[0].Problems)
	assert.Equal(t, []invites.UploadProblem{invites.EmailWrong, invites.CourseUnknown}, rows[1].Problems)
	require.Len(t, rows[1].Courses, 1)
	assert.Equal(t, "maths", rows[1].Courses[0].ID)
	assert.Empty(t, rows[3].Courses)
	assert.Equal(t, []invites.UploadProblem{invites.EmailTwice}, rows[3].Problems)
	assert.Equal(t, []invites.UploadProblem{invites.AlreadyJoined, invites.NameTooLong}, rows[4].Problems)
}

func TestPreviewRefusesWhatIsNotAList(t *testing.T) {
	t.Parallel()

	for name, test := range map[string]struct {
		file string
		rule string
	}{
		"nothing":           {"", refusal.RuleRequired},
		"no address column": {"name\nMaya\n", refusal.RuleFormat},
		"too many lines":    {"email\n" + strings.Repeat("a@example.com\n", 501), refusal.RuleTooLong},
		"too much text":     {"email\n" + strings.Repeat("a", 200_000), refusal.RuleTooLong},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()

			_, err := preview(fakes.NewWorld(), test.file)

			assertFields(t, err, refusal.Field{Field: "csv", Rule: test.rule})
		})
	}

	rows, err := preview(fakes.NewWorld(), "email\n"+strings.Repeat("a@example.com\n", 500))
	require.NoError(t, err)
	assert.Len(t, rows, 500)
}

func TestPreviewIsForTheOwner(t *testing.T) {
	t.Parallel()

	world := fakes.NewWorld()

	_, err := invites.NewPreviewPeopleUpload(world.Database, world.Authorizer).Execute(t.Context(),
		invites.PreviewPeopleUploadInput{Viewer: fakes.Viewer(&world.Student), CSV: "email\n"})

	assertRefused(t, err, refusal.ErrNotAllowed)
	assert.Zero(t, world.Database.Transactions)
}
