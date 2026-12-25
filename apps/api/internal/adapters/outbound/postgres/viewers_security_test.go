//go:build integration

// cspell:words tparallel paralleltest

package postgres_test

import (
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// Passwords, the counts of tries, the hashes of secrets and whether an address is confirmed, against every kind of
// viewer that the application's role can stand for.
//
//nolint:tparallel // The subtests share one connection.
func TestNoViewerReachesSecretsOrConfirmsAnAddress(t *testing.T) {
	t.Parallel()

	db := newWorld(t)
	owner := db.owner(t, "owner@example.com")
	editor := db.student(t, "editor@example.com")
	elsewhere := db.student(t, "elsewhere@example.com")
	member := db.student(t, "member@example.com")
	other := db.student(t, "other@example.com")
	suspended := db.student(t, "suspended@example.com")

	db.exec(t, `insert into courseflow.course_editors (user_id, course_id, material, tests, grades)
		values ($1, 'os_full', true, false, false), ($2, 'cn_full', false, true, false)`,
		editor.ID.String(), elsewhere.ID.String())
	db.exec(t, "insert into courseflow.course_members (user_id, course_id) values ($1, 'os_full')", member.ID.String())
	db.exec(t, "update courseflow.users set status = 'suspended' where id = $1", suspended.ID.String())
	db.exec(t, "update courseflow.users set email_confirmed = false where id = $1", other.ID.String())

	//nolint:paralleltest // The subtests share one connection.
	for name, viewer := range map[string]uuid.UUID{
		"the owner": owner.ID, "an editor of the course": editor.ID, "an editor of another": elsewhere.ID,
		"an assigned student": member.ID, "another student": other.ID, "somebody suspended": suspended.ID,
		"an id that is nobody's": uuid.New(), "nobody": uuid.Nil(),
	} {
		t.Run(name, func(t *testing.T) {
			asStudent(t, db, viewer, func(tx pgx.Tx) {
				for _, sql := range []string{
					"select * from courseflow.passwords",
					"select hash from courseflow.passwords",
					"select count(*) from courseflow.passwords",
					"update courseflow.passwords set hash = '$argon2id$mine'",
					"delete from courseflow.passwords",
					"insert into courseflow.passwords values (gen_random_uuid(), '$argon2id$mine', now())",
					"select * from courseflow.wrong_codes",
					"delete from courseflow.wrong_codes",
					"select token_hash from courseflow.login_sessions",
					"select code_hash from courseflow.device_links",
					"select token_hash from courseflow.invites",
					"update courseflow.users set email_confirmed = true",
					"update courseflow.users set email = 'mine@example.com'",
					"update courseflow.users set role = 'owner'",
				} {
					assert.False(t, attempt(t.Context(), t, tx, sql), sql)
				}

				// Whoever is not the owner sees their own row and nobody's confirmation besides.
				if viewer != owner.ID {
					var others int

					require.NoError(t, tx.QueryRow(t.Context(),
						"select count(*) from courseflow.users where id <> $1", viewer.String()).Scan(&others))
					assert.Zero(t, others)
				}
			})
		})
	}
}
