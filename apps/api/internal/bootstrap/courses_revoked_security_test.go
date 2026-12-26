//go:build integration && devtools

// cspell:words testpackage hashtextextended

package bootstrap //nolint:testpackage // It needs the whole-API harness, which is in this package.

// An editor whose right is taken away while their change waits for its turn. Nothing is changed, and the answer is a
// refusal, not a failure of the API's own.

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestAChangeThatWaitedWhileTheSwitchWasTakenAwayIsRefused(t *testing.T) {
	t.Parallel()

	// The lock that the change waits for, and what the owner does before it is let go.
	const (
		material = "select pg_advisory_xact_lock(hashtextextended('courseflow.material:os_full', 0));"
		syllabus = "select pg_advisory_xact_lock(hashtextextended('courseflow.syllabus:os', 0));"
		revoke   = "update courseflow.course_editors set material = false where course_id = 'os_full'"
	)

	for name, one := range map[string]struct{ lock, document string }{
		"addMaterial": {material, `mutation { addMaterial(input: {courseId: "os_full", kind: NOTE, title: "late",
			markdown: "m"}) { id } }`},
		"updateMaterial": {material, `mutation($id: UUID!) { updateMaterial(input: {id: $id, baseVersion: 1,
			title: "late"}) { id } }`},
		"setMaterialPublished": {material, `mutation($id: UUID!) { setMaterialPublished(id: $id, published: false)
			{ id } }`},
		"deleteMaterial": {material, `mutation($id: UUID!) { deleteMaterial(id: $id) { id } }`},
		"changeSyllabus": {syllabus, `mutation { changeSyllabus(subjectId: "os", baseVersion: VERSION,
			change: {addUnit: {label: "late"}}) { version } }`},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()

			story := newOwner(t)
			editor := story.member(t, "canary.editor@example.com")

			for _, course := range []string{"os_full", "os_gate", "os_yt"} {
				story.owner.must(t, setEditor, map[string]any{"c": course, "p": editor.id, "m": true},
					"setCourseEditor", new(any))
			}

			var note struct{ ID string }

			story.owner.must(t, `mutation { addMaterial(input: {courseId: "os_full", kind: NOTE, title: "a",
				markdown: "b"}) { id } }`, nil, "addMaterial", &note)
			story.owner.must(t, `mutation($id: UUID!) { setMaterialPublished(id: $id, published: true) { id } }`,
				map[string]any{"id": note.ID}, "setMaterialPublished", new(any))

			state := func() string {
				var found string

				require.NoError(t, story.admin.QueryRow(t.Context(), `select concat_ws(' ',
					(select string_agg(concat_ws(':', title, published, deleted_at is null), ',')
					from courseflow.material),
					(select version from courseflow.syllabuses where subject_id = 'os'))`).Scan(&found))

				return found
			}
			before := state()
			document := strings.Replace(one.document, "VERSION", story.versionOfOS(t), 1)

			got := story.lineUpBehind(t, one.lock+revoke, func() answer {
				return editor.query(t, document, map[string]any{"id": note.ID})
			})[0]

			assert.Contains(t, []string{"NOT_FOUND", "NOT_ALLOWED"}, got.code(t), got.body)
			assert.Equal(t, before, state())
		})
	}
}
