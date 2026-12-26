//go:build integration

// cspell:words acldefault aclexplode attgenerated attisdropped attname attnum attrelid paralleltest proacl proconfig
// cspell:words pronamespace proowner prosecdef regclass regnamespace relkind relnamespace relrowsecurity tparallel

package postgres_test

import (
	"context"
	"fmt"
	"strings"
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// seed puts at least one row of the victim's in every table. A new table makes the tests below fail until it has one
// here, so nobody can forget its policy.
func seed(t *testing.T, db *world, attacker, victim uuid.UUID) []string {
	t.Helper()

	invite := uuid.New()
	attackerID, victimID, inviteID := attacker.String(), victim.String(), invite.String()

	db.exec(t, `update courseflow.catalog_courses set visibility = 'assigned' where id = 'striver'`)
	db.exec(
		t,
		`insert into courseflow.course_members (user_id, course_id) values ($1, 'striver'), ($2, 'os_full')`,
		victimID,
		attackerID,
	)
	db.exec(
		t,
		`insert into courseflow.course_editors (user_id, course_id, material) values ($1, 'striver', true)`,
		victimID,
	)
	db.exec(t, `insert into courseflow.invites
		(id, kind, token_hash, email, display_name, person_id, max_uses, expires_at, created_by)
		values ($1, 'sign_in', sha256('victim-token'), 'victim@example.com', 'Victim', $2, 1,
			now() + interval '1 day', $2)`,
		inviteID, victimID)
	db.exec(t, `insert into courseflow.invite_courses values ($1, 'striver')`, inviteID)
	db.exec(t, `insert into courseflow.invites (id, kind, token_hash, email, display_name, max_uses, expires_at)
		values (gen_random_uuid(), 'personal', sha256('victim-invite'), 'victim@example.com', 'Victim', 1,
			now() + interval '1 day')`)
	db.exec(t, `insert into courseflow.login_sessions (user_id, token_hash, expires_at)
		values ($1, sha256('victim-session'), now() + interval '1 day')`, victimID)
	db.exec(t, `insert into courseflow.device_links (user_id, code_hash, expires_at)
		values ($1, sha256('victim-code'), now() + interval '1 day')`, victimID)
	db.exec(t, `update courseflow.passwords set hash = '$argon2id$victim-hash' where user_id = $1`, victimID)
	db.exec(t, `insert into courseflow.wrong_codes (caller_hash, at) values (sha256('victim-caller'), now())`)
	db.exec(t, `insert into courseflow.feature_flags (name, enabled, updated_at) values ('mock_tests', true, now())`)
	db.exec(t, `insert into courseflow.flag_overrides values ('mock_tests', $1, false)`, victimID)
	db.exec(
		t,
		`insert into courseflow.audit_log (actor_id, action, target) values ($1, 'victim.did', $2)`,
		victimID,
		victimID,
	)

	seedCourses(t, db, victimID)

	// What gives the victim away wherever it shows up. The hash stands for the rows that name nobody.
	return []string{victimID, inviteID, "victim", "striver", fmt.Sprintf("%x", hashOf("victim-caller"))}
}

// seedCourses puts a subject that only the victim has, with a syllabus, material and progress.
func seedCourses(t *testing.T, db *world, victim string) {
	t.Helper()

	db.exec(t, `insert into courseflow.subjects (id, name, short, slot) values ('victim_subject', 'victim', 'VIC', 5)`)
	db.exec(t, `insert into courseflow.catalog_courses (id, position, name, colour, visibility, subject_id)
		values ('victim_course', 12, 'victim', '#123456', 'assigned', 'victim_subject')`)
	db.exec(t, `insert into courseflow.course_members (user_id, course_id) values ($1, 'victim_course')`, victim)
	db.exec(t, `insert into courseflow.syllabuses (subject_id, version, kind, raw_text, imported_at, updated_at)
		values ('victim_subject', 1, 'pasted', 'victim', now(), now())`)
	db.exec(
		t,
		`insert into courseflow.units (subject_id, id, position, label) values ('victim_subject', 'u', 1, 'victim')`,
	)
	db.exec(t, `insert into courseflow.topics (subject_id, id, unit_id, position, title)
		values ('victim_subject', 't', 'u', 1, 'victim')`)
	db.exec(t, `insert into courseflow.subtopics (subject_id, id, topic_id, position, title)
		values ('victim_subject', 's', 't', 1, 'victim')`)
	db.exec(t, `insert into courseflow.syllabus_merges (subject_id, version, before, into_topics)
		values ('victim_subject', 1, '{"victim": 1}', '{}')`)
	db.exec(t, `insert into courseflow.material
		(course_id, kind, title, markdown, published, version, position, updated_at)
		values ('victim_course', 'note', 'victim', 'victim', true, 1, 1, now())`)
	db.exec(t, `insert into courseflow.material_progress (user_id, material_id, status, updated_at)
		select $1, id, 'completed', now() from courseflow.material where title = 'victim'`, victim)
}

// sharedByAll is for tables everybody signed in reads as a whole, where a row of nobody in particular may hold a
// marker.
func sharedByAll(table string) bool { return table == "goose_db_version" || table == "feature_flags" }

func tables(t *testing.T, db *world) []string {
	t.Helper()

	rows, err := db.admin.Query(t.Context(),
		"select tablename from pg_tables where schemaname = 'courseflow' order by tablename")
	require.NoError(t, err)

	found, err := pgx.CollectRows(rows, pgx.RowTo[string])
	require.NoError(t, err)
	require.NotEmpty(t, found)

	return found
}

// asStudent runs work in a transaction that is rolled back, as courseflow_app for one person.
func asStudent(t *testing.T, db *world, person uuid.UUID, work func(tx pgx.Tx)) {
	t.Helper()

	tx, err := db.admin.Begin(t.Context())
	require.NoError(t, err)

	defer func() { require.NoError(t, tx.Rollback(t.Context())) }()

	_, err = tx.Exec(t.Context(), "set local role courseflow_app")
	require.NoError(t, err)
	_, err = tx.Exec(t.Context(), "select set_config('app.user_id', $1, true)", person.String())
	require.NoError(t, err)

	work(tx)
}

// attempt runs one statement inside a savepoint. It reports false when PostgreSQL refused it for lack of a privilege.
func attempt(ctx context.Context, t *testing.T, tx pgx.Tx, sql string) bool {
	t.Helper()

	savepoint, err := tx.Begin(ctx)
	require.NoError(t, err)

	if _, err := savepoint.Exec(ctx, sql); err != nil {
		require.NoError(t, savepoint.Rollback(ctx))
		require.Contains(t, err.Error(), "42501", "only a refusal is expected: %s", sql)

		return false
	}

	require.NoError(t, savepoint.Commit(ctx))

	return true
}

func columnsWith(t *testing.T, db *world, table, privilege string) []string {
	t.Helper()

	rows, err := db.admin.Query(t.Context(), `
		select attname from pg_attribute
		where attrelid = ('courseflow.' || $1)::regclass and attnum > 0 and not attisdropped and attgenerated = ''
			and has_column_privilege('courseflow_app', attrelid, attnum, $2)
		order by attnum`, table, privilege)
	require.NoError(t, err)

	found, err := pgx.CollectRows(rows, pgx.RowTo[string])
	require.NoError(t, err)

	return found
}

const marked = "select count(*) from (select %s from courseflow.%s) r where to_jsonb(r)::text like any ($1)"

func patterns(markers []string) []string {
	found := make([]string, 0, len(markers))
	for _, marker := range markers {
		found = append(found, "%"+marker+"%")
	}

	return found
}

//nolint:tparallel // The subtests share one connection.
func TestAStudentCannotReadOrChangeAnotherPersonsRows(t *testing.T) {
	t.Parallel()

	db := newWorld(t)
	db.owner(t, "owner@example.com")
	attacker, victim := db.student(t, "attacker@example.com"), db.student(t, "victim@example.com")
	like := patterns(seed(t, db, attacker.ID, victim.ID))

	//nolint:paralleltest // The subtests share one connection.
	for _, table := range tables(t, db) {
		victims := db.count(t, fmt.Sprintf(marked, "*", table), like)
		if !sharedByAll(table) {
			require.Positive(t, victims, "seed() needs a row of the victim's in %s", table)
		}

		t.Run(table, func(t *testing.T) {
			asStudent(t, db, attacker.ID, func(tx pgx.Tx) {
				cannotRead(t, db, tx, table, like)
				cannotWrite(t, db, tx, table, like, victims)
			})
		})
	}
}

func cannotRead(t *testing.T, db *world, tx pgx.Tx, table string, like []string) {
	t.Helper()

	readable := columnsWith(t, db, table, "select")
	if len(readable) == 0 || sharedByAll(table) {
		return
	}

	var seen int

	require.NoError(t, tx.QueryRow(t.Context(),
		fmt.Sprintf(marked, strings.Join(readable, ", "), table), like).Scan(&seen))
	assert.Zero(t, seen, "reads another person's rows")
}

func cannotWrite(t *testing.T, db *world, tx pgx.Tx, table string, like []string, victims int) {
	t.Helper()

	if writable := columnsWith(t, db, table, "update"); len(writable) > 0 {
		attempt(t.Context(), t, tx, fmt.Sprintf("update courseflow.%s set %s = %s", table, writable[0], writable[0]))
	}

	assert.Zero(t, untouched(t, tx, table, like), "changes another person's rows")

	attempt(t.Context(), t, tx, "delete from courseflow."+table)
	assert.Equal(t, victims, remaining(t, tx, table, like), "removes another person's rows")
}

// untouched counts the victim's rows that this transaction has written to.
func untouched(t *testing.T, tx pgx.Tx, table string, like []string) int {
	t.Helper()

	const written = "select count(*) from courseflow.%s r " +
		"where to_jsonb(r)::text like any ($1) and r.xmin = pg_current_xact_id()::xid"

	return look(t, tx, fmt.Sprintf(written, table), like)
}

func remaining(t *testing.T, tx pgx.Tx, table string, like []string) int {
	t.Helper()

	return look(t, tx, fmt.Sprintf(marked, "*", table), like)
}

// look asks as the unlimited user, and then goes back to being the student.
func look(t *testing.T, tx pgx.Tx, sql string, like []string) int {
	t.Helper()

	var found int

	_, err := tx.Exec(t.Context(), "reset role")
	require.NoError(t, err)
	require.NoError(t, tx.QueryRow(t.Context(), sql, like).Scan(&found))
	_, err = tx.Exec(t.Context(), "set local role courseflow_app")
	require.NoError(t, err)

	return found
}

//nolint:tparallel // The subtests share one connection.
func TestAStudentCannotMakeRowsForOthersOrGainPower(t *testing.T) {
	t.Parallel()

	db := newWorld(t)
	db.owner(t, "owner@example.com")
	attacker, victim := db.student(t, "attacker@example.com"), db.student(t, "victim@example.com")
	seed(t, db, attacker.ID, victim.ID)

	attackerID, victimID := attacker.ID.String(), victim.ID.String()

	refusals := map[string]string{
		"a device code for somebody else": `insert into courseflow.device_links (id, user_id, code_hash, expires_at)
			values (gen_random_uuid(), '` + victimID + `', sha256('mine'), now())`,
		"an audit entry in another name": `insert into courseflow.audit_log (actor_id, action, target)
			values ('` + victimID + `', 'x', 'y')`,
		"an invite": `insert into courseflow.invites (id, kind, token_hash, person_id, max_uses, expires_at)
			values (gen_random_uuid(), 'sign_in', sha256('mine'), '` + victimID + `', 1, now())`,
		"an exception to a flag": `insert into courseflow.flag_overrides
			values ('mock_tests', '` + attackerID + `', true)`,
		"a flag": `insert into courseflow.feature_flags values ('ai_grading', true, now())`,
		"a course": `insert into courseflow.course_members (user_id, course_id)
			values ('` + attackerID + `', 'striver')`,
		"a role":           `update courseflow.users set role = 'owner' where id = '` + attackerID + `'`,
		"a token hash":     `select token_hash from courseflow.login_sessions`,
		"an invite's hash": `select token_hash from courseflow.invites`,
		"a code's hash":    `select code_hash from courseflow.device_links`,
		"a password hash":  `select hash from courseflow.passwords`,
		"their own hash":   `select hash, updated_at from courseflow.passwords where user_id = '` + attackerID + `'`,
		"a password for somebody else": `update courseflow.passwords set hash = '$argon2id$mine'
			where user_id = '` + victimID + `'`,
		"a new password": `insert into courseflow.passwords (user_id, hash, updated_at)
			values ('` + attackerID + `', '$argon2id$mine', now())
			on conflict (user_id) do update set hash = excluded.hash`,
		"the end of a password": `delete from courseflow.passwords`,
		"a confirmed address": `update courseflow.users set email_confirmed = true
			where id = '` + attackerID + `'`,
		"the audit log": `select * from courseflow.audit_log`,
	}
	//nolint:paralleltest // The subtests share one connection.
	for name, sql := range refusals {
		t.Run(name, func(t *testing.T) {
			asStudent(t, db, attacker.ID, func(tx pgx.Tx) {
				assert.False(t, attempt(t.Context(), t, tx, sql))
			})
		})
	}
}

func TestEveryTableAndFunctionIsLockedDown(t *testing.T) {
	t.Parallel()

	db := newWorld(t)

	assert.Zero(t, db.count(t, `select count(*) from pg_class
		where relnamespace = 'courseflow'::regnamespace and relkind in ('r', 'p') and not relrowsecurity`),
		"every table has row level security")
	assert.Zero(t, db.count(t, `select count(*) from pg_proc p
		where p.pronamespace = 'courseflow'::regnamespace and p.prosecdef
			and not coalesce(array_to_string(p.proconfig, ',') like '%search_path=%', false)`),
		"a security definer function fixes its search_path")
	assert.Zero(t, db.count(t, `select count(*)
		from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) g
		where p.pronamespace = 'courseflow'::regnamespace and g.grantee = 0`),
		"the public may run nothing")
}

func TestTheAuditLogCanOnlyBeAddedTo(t *testing.T) {
	t.Parallel()

	db := newWorld(t)
	db.exec(t, `insert into courseflow.audit_log (actor_id, action, target) values (gen_random_uuid(), 'x', 'y')`)

	for _, sql := range []string{
		"update courseflow.audit_log set action = 'z'",
		"delete from courseflow.audit_log",
		"truncate courseflow.audit_log",
	} {
		_, err := db.admin.Exec(t.Context(), sql)
		assert.Error(t, err, sql)
	}
}
