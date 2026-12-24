//go:build integration

// cspell:words tparallel paralleltest

package postgres_test

import (
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// affected runs one statement inside a savepoint and says how many rows it changed, none when it was refused.
func affected(t *testing.T, tx pgx.Tx, sql string, args ...any) int64 {
	t.Helper()

	savepoint, err := tx.Begin(t.Context())
	require.NoError(t, err)

	done, err := savepoint.Exec(t.Context(), sql, args...)
	if err != nil {
		require.NoError(t, savepoint.Rollback(t.Context()))

		return 0
	}

	require.NoError(t, savepoint.Commit(t.Context()))

	return done.RowsAffected()
}

// The API refuses a suspended person everything. The database is meant to say the same.
//
//nolint:tparallel // The subtests share one connection.
func TestASuspendedPersonChangesNothingInTheDatabase(t *testing.T) {
	t.Parallel()

	db := newWorld(t)
	db.owner(t, "owner@example.com")
	person := db.student(t, "person@example.com")
	id := person.ID.String()

	db.exec(t, "update courseflow.users set status = 'suspended' where id = $1", id)

	asStudent(t, db, person.ID, func(tx pgx.Tx) {
		assert.Zero(t, affected(t, tx, "update courseflow.users set status = 'active' where id = $1", id),
			"lifts their own suspension")
		assert.Zero(t, affected(t, tx, "update courseflow.users set display_name = 'x' where id = $1", id),
			"renames themselves")
	})

	//nolint:paralleltest // The subtests share one connection.
	for name, sql := range map[string]string{
		"deletes the account, and the suspension with it": "delete from courseflow.users where id = $1",
		"makes a device code": `insert into courseflow.device_links (id, user_id, code_hash, expires_at)
			values (gen_random_uuid(), $1, sha256('mine'), now() + interval '1 year')`,
	} {
		t.Run(name, func(t *testing.T) {
			asStudent(t, db, person.ID, func(tx pgx.Tx) {
				assert.Zero(t, affected(t, tx, sql, id))
			})
		})
	}
}

// Only the owner's actions, and uses of the owner code, are audited. A student has nothing to add.
func TestAStudentCannotWriteIntoTheAuditLog(t *testing.T) {
	t.Parallel()

	db := newWorld(t)
	db.owner(t, "owner@example.com")
	student := db.student(t, "person@example.com")

	asStudent(t, db, student.ID, func(tx pgx.Tx) {
		assert.Zero(t, affected(t, tx, `insert into courseflow.audit_log (actor_id, action, target)
			values ($1, 'owner.sign_in', $2)`, student.ID.String(), student.ID.String()))
	})
}

// The application role cannot change or empty the audit log, or switch off what protects it.
func TestTheApplicationRolesCannotTouchTheAuditLog(t *testing.T) {
	t.Parallel()

	db := newWorld(t)
	db.owner(t, "owner@example.com")
	db.exec(t, `insert into courseflow.audit_log (actor_id, action, target) values (gen_random_uuid(), 'x', 'y')`)

	for _, role := range []string{"courseflow_app", "courseflow_auth"} {
		tx, err := db.admin.Begin(t.Context())
		require.NoError(t, err)

		_, err = tx.Exec(t.Context(), "set local role "+role)
		require.NoError(t, err)

		for _, sql := range []string{
			"update courseflow.audit_log set action = 'z'",
			"delete from courseflow.audit_log",
			"truncate courseflow.audit_log",
			"alter table courseflow.audit_log disable trigger all",
			"alter table courseflow.audit_log disable row level security",
			"drop table courseflow.audit_log",
			"drop function courseflow.refuse_change() cascade",
			"create or replace function courseflow.is_owner() returns boolean language sql as 'select true'",
			"create table courseflow.mine (a int)",
			"create table public.mine (a int)",
			"set session_replication_role = replica",
			"insert into courseflow.users (id, email, display_name, role, status) " +
				"values (gen_random_uuid(), 'second@example.com', 'S', 'owner', 'active')",
		} {
			savepoint, err := tx.Begin(t.Context())
			require.NoError(t, err)

			_, err = savepoint.Exec(t.Context(), sql)
			require.Error(t, err, "%s may run %s", role, sql)
			require.NoError(t, savepoint.Rollback(t.Context()))
		}

		require.NoError(t, tx.Rollback(t.Context()))
	}
}
