//go:build integration

// cspell:words datname rolname nosuperuser

package postgres_test

// The migrations of courses over a database of the first milestone with people in it: as the database is hosted, by
// two programs at once, and cut in the middle.

import (
	"context"
	"net/url"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/platform/logging"
)

// The last migration of the first milestone, and the one that makes the tables of courses.
const (
	accounts = 2
	courses  = 3
)

const lived = `
	insert into courseflow.users (id, email, display_name, role, email_confirmed) values
		('00000000-0000-4000-8000-000000000001', 'owner@example.com', 'canary', 'owner', true),
		('00000000-0000-4000-8000-000000000002', 'editor@example.com', 'canary', 'student', true),
		('00000000-0000-4000-8000-000000000003', 'student@example.com', 'canary', 'student', false);
	insert into courseflow.course_members (user_id, course_id)
		select '00000000-0000-4000-8000-000000000003', id from courseflow.catalog_courses;
	insert into courseflow.course_editors (user_id, course_id, material)
		values ('00000000-0000-4000-8000-000000000002', 'os_full', true);
	insert into courseflow.invites (id, kind, token_hash, label, max_uses, expires_at, created_by) values
		('00000000-0000-4000-8000-000000000004', 'class', sha256('a'), 'Batch', 100, now() + interval '1 day',
		'00000000-0000-4000-8000-000000000001');
	insert into courseflow.invite_courses values ('00000000-0000-4000-8000-000000000004', 'os_full');`

// fromMilestoneOne is a database of the first milestone with people, courses, editors and a link in it, and its address
// for the program.
func fromMilestoneOne(t *testing.T) (logging.Secret, *pgx.Conn) {
	t.Helper()

	address := shared.Empty(t)
	admin := direct(t, address)
	liveIn(t, address, admin)

	return address, admin
}

// liveIn takes the database as far as the first milestone, and puts people in it.
func liveIn(t *testing.T, program logging.Secret, admin *pgx.Conn) {
	t.Helper()

	_, err := direct(t, program).Exec(t.Context(), "create schema if not exists courseflow")
	require.NoError(t, err)
	_, err = gooseOn(t, program).UpTo(t.Context(), accounts)
	require.NoError(t, err)
	_, err = admin.Exec(t.Context(), lived)
	require.NoError(t, err)
}

// ownedByHosted gives the database to somebody who is not a superuser, as at Supabase, and returns their address.
func ownedByHosted(t *testing.T, admin *pgx.Conn, address logging.Secret) logging.Secret {
	t.Helper()

	// The server has the two roles from the start: it migrates its template.
	hostedRole.Do(func() {
		_, err := admin.Exec(context.Background(), `create role hosted login password 'local-only' nosuperuser;
			grant courseflow_app, courseflow_auth to hosted with admin option, inherit false, set true`)
		require.NoError(t, err)
	})

	parsed, err := url.Parse(address.Reveal())
	require.NoError(t, err)

	name := pgx.Identifier{strings.TrimPrefix(parsed.Path, "/")}.Sanitize()
	_, err = admin.Exec(t.Context(), "alter database "+name+" owner to hosted")
	require.NoError(t, err)

	parsed.User = url.UserPassword("hosted", "local-only")

	return logging.NewSecret(parsed.String())
}

// whole checks that everything of before is there, and everything new.
func whole(t *testing.T, admin *pgx.Conn) {
	t.Helper()

	var found [8]int

	require.NoError(t, admin.QueryRow(t.Context(), `select
		(select count(*) from courseflow.users),
		(select count(*) from courseflow.course_members),
		(select count(*) from courseflow.course_editors),
		(select count(*) from courseflow.invite_courses),
		(select count(*) from courseflow.catalog_courses where subject_id is not null),
		(select count(*) from courseflow.subjects),
		(select count(*) from courseflow.syllabuses),
		(select max(version_id) from courseflow.goose_db_version)`).Scan(&found[0], &found[1], &found[2], &found[3],
		&found[4], &found[5], &found[6], &found[7]))
	assert.Equal(t, [8]int{3, 11, 1, 1, 11, 5, 5, 4}, found)
}

func TestAHostedDatabaseWithPeopleInItGetsItsCourses(t *testing.T) {
	t.Parallel()

	address := hosted.Empty(t)
	admin := direct(t, address)
	program := ownedByHosted(t, admin, address)
	liveIn(t, program, admin)

	require.NoError(t, migrator(t, program).Up(t.Context()))
	whole(t, admin)
}

func TestTwoProgramsMigrateADatabaseWithPeopleAtOnce(t *testing.T) {
	t.Parallel()

	program, admin := fromMilestoneOne(t)
	first, second := migrator(t, program), migrator(t, program)

	var group sync.WaitGroup

	failed := make(chan error, 2)

	for _, one := range []func() error{
		func() error { return first.Up(t.Context()) },
		func() error { return second.Up(t.Context()) },
	} {
		group.Go(func() { failed <- one() })
	}

	group.Wait()
	require.NoError(t, <-failed)
	require.NoError(t, <-failed)
	whole(t, admin)
}

type history struct{ version, tables int }

// ran is the newest migration that ran, and how many tables there are.
func ran(t *testing.T, admin *pgx.Conn) history {
	t.Helper()

	var found history

	require.NoError(t, admin.QueryRow(t.Context(), `select (select max(version_id) from courseflow.goose_db_version),
		(select count(*) from pg_tables where schemaname = 'courseflow')`).Scan(&found.version, &found.tables))

	return found
}

// stuck starts the migrations while the lock is held, and stops them with the way given.
func stuck(t *testing.T, program logging.Secret, admin *pgx.Conn, lock string, stop func(context.CancelFunc)) {
	t.Helper()

	holding, err := direct(t, program).Begin(t.Context())
	require.NoError(t, err)
	_, err = holding.Exec(t.Context(), lock)
	require.NoError(t, err)

	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()

	failed := make(chan error, 1)
	one := migrator(t, program)

	go func() { failed <- one.Up(ctx) }()

	require.Eventually(t, func() bool {
		var found int

		err := admin.QueryRow(context.Background(), `select count(*) from pg_stat_activity
			where datname = current_database() and wait_event_type = 'Lock'`).Scan(&found)

		return err == nil && found == 1
	}, 10*time.Second, 10*time.Millisecond, "the migration does not wait")

	stop(cancel)
	require.Error(t, <-failed)
	require.NoError(t, holding.Rollback(t.Context()))
}

func TestAnInterruptedMigrationOfCoursesLeavesNothingAndRunsAgain(t *testing.T) {
	t.Parallel()

	cuts := map[string]func(admin *pgx.Conn) func(context.CancelFunc){
		"the program is stopped": func(*pgx.Conn) func(context.CancelFunc) {
			return func(cancel context.CancelFunc) { cancel() }
		},
		"the database drops it": func(admin *pgx.Conn) func(context.CancelFunc) {
			return func(context.CancelFunc) {
				_, err := admin.Exec(context.Background(), `select pg_terminate_backend(pid) from pg_stat_activity
					where datname = current_database() and wait_event_type = 'Lock'`)
				assert.NoError(t, err)
			}
		},
		// Somebody holds the catalogue for longer than the two seconds the migration waits.
		"the catalogue stays taken": func(*pgx.Conn) func(context.CancelFunc) {
			return func(context.CancelFunc) {}
		},
	}

	for name, cut := range cuts {
		t.Run(name, func(t *testing.T) {
			t.Parallel()

			program, admin := fromMilestoneOne(t)
			before := ran(t, admin)
			require.Equal(t, accounts, before.version)

			stuck(t, program, admin, "lock table courseflow.catalog_courses", cut(admin))

			assert.Equal(t, before, ran(t, admin))

			require.NoError(t, migrator(t, program).Up(t.Context()))
			whole(t, admin)
		})
	}
}

func TestAnInterruptedLoadingOfSyllabusesLeavesNoneAndRunsAgain(t *testing.T) {
	t.Parallel()

	program, admin := fromMilestoneOne(t)
	_, err := gooseOn(t, program).UpTo(t.Context(), courses)
	require.NoError(t, err)

	// The units of the first can be read but not written, so it stops between the head and the units.
	stuck(t, program, admin, "lock table courseflow.units in exclusive mode",
		func(cancel context.CancelFunc) { cancel() })

	var loaded int

	require.NoError(t, admin.QueryRow(t.Context(), "select count(*) from courseflow.syllabuses").Scan(&loaded))
	assert.Zero(t, loaded)
	require.NoError(t, migrator(t, program).Up(t.Context()))
	whole(t, admin)
}

func TestLoadingAgainLeavesASyllabusThatWasChangedOrRemoved(t *testing.T) {
	t.Parallel()

	program, admin := fromMilestoneOne(t)
	require.NoError(t, migrator(t, program).Up(t.Context()))

	_, err := admin.Exec(t.Context(), `update courseflow.syllabuses set version = 4, label = 'mine'
			where subject_id = 'os';
		update courseflow.topics set title = 'mine' where subject_id = 'os' and id = 'os-pdf-u1-t1';
		update courseflow.syllabuses set version = 2, removed_at = now() where subject_id = 'cn';
		update courseflow.topics set removed_at = now() where subject_id = 'cn'`)
	require.NoError(t, err)

	// The loading has no way down, so this runs it again over what is there.
	_, err = gooseOn(t, program).DownTo(t.Context(), courses)
	require.NoError(t, err)
	require.NoError(t, migrator(t, program).Up(t.Context()))

	var kept bool

	require.NoError(t, admin.QueryRow(t.Context(), `select
		(select version = 4 and label = 'mine' from courseflow.syllabuses where subject_id = 'os')
		and (select title = 'mine' from courseflow.topics where subject_id = 'os' and id = 'os-pdf-u1-t1')
		and (select version = 2 and removed_at is not null from courseflow.syllabuses where subject_id = 'cn')
		and not exists (select 1 from courseflow.topics where subject_id = 'cn' and removed_at is null)`).Scan(&kept))
	assert.True(t, kept)
}
