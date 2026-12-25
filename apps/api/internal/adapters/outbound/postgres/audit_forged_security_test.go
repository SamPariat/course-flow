//go:build integration

// cspell:words testifylint

package postgres_test

import (
	"context"
	"testing"
	"uuid"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// The audit log is only of use when nobody can write into it what they could not have done. An editor of one of the
// subject's courses changes no syllabus, so none of that subject's can be theirs to record.
func TestAnEditorCannotRecordAChangeThatTheyCannotMake(t *testing.T) {
	t.Parallel()

	room := newClassroom(t)
	add := func(person identity.Person, action, target string) error {
		return room.as(t, person, func(ctx context.Context, store ports.AppStore) error {
			return store.AddAudit(ctx, ports.AuditEntry{Action: action, Target: target})
		})
	}

	// "partial" holds the switch in os_full and cn_full, and in no other course.
	other := room.note["os_gate true"].String()

	for name, forged := range map[string]struct {
		person         identity.Person
		action, target string
	}{
		"an editor of one of the subject's courses": {room.partial, "syllabus.remove", "os"},
		"an editor of another subject":              {room.editor, "syllabus.remove", "cn"},
		"material of another course":                {room.partial, "material.delete", other},
		"material that there is not":                {room.partial, "material.delete", uuid.New().String()},
		"a target that is no material":              {room.partial, "material.delete", "os_full"},
		"a material as a syllabus":                  {room.editor, "syllabus.remove", other},
	} {
		assert.ErrorIs(t, add(forged.person, forged.action, forged.target), ports.ErrNotFound, name)
	}
}

// Every change that an editor can make still has its entry, also the taking away and bringing back of material.
func TestAnEditorRecordsEveryChangeThatTheyCanMake(t *testing.T) {
	t.Parallel()

	room := newClassroom(t)
	draft := room.note["os_full false"].String()
	gone := room.note["cn_full true"].String()
	room.exec(t, "update courseflow.material set deleted_at = now(), position = null where id = $1", gone)

	require.NoError(t, room.as(t, room.partial, func(ctx context.Context, store ports.AppStore) error {
		for _, action := range []string{
			"material.add", "material.update", "material.publish", "material.unpublish", "material.move",
			"material.delete", "material.restore",
		} {
			for _, target := range []string{draft, gone} {
				if err := store.AddAudit(ctx, ports.AuditEntry{Action: action, Target: target}); err != nil {
					return err
				}
			}
		}

		return nil
	}))
	require.NoError(t, room.as(t, room.editor, func(ctx context.Context, store ports.AppStore) error {
		return store.AddAudit(ctx, ports.AuditEntry{Action: "syllabus.remove", Target: "os"})
	}))
}
