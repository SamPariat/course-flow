//go:build integration

package postgres_test

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"sync"
	"testing"
	"time"
	"uuid"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	container "github.com/testcontainers/testcontainers-go/modules/postgres"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/feature"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/platform/logging"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// Supabase migrates as a user who is not a superuser, and takes the two roles from there.
func TestAUserWhoIsNotASuperuserCanMigrateAndTakeTheRoles(t *testing.T) {
	t.Parallel()

	url := startDatabase(t, container.WithUsername("root"), container.WithDatabase("root"))
	db := openWorld(t, url, url)
	// A second database, so that the roles exist already but were made by somebody else.
	db.exec(t, "drop schema courseflow cascade")
	db.exec(t, "drop role courseflow_app")
	db.exec(t, "drop role courseflow_auth")
	db.exec(t, "create role hosted login password 'local-only' createrole nosuperuser")
	db.exec(t, "create database hosted owner hosted")

	config := db.admin.Config().Copy()
	hosted := logging.NewSecret("postgres://hosted:local-only@" + config.Host + ":" + portOf(config.Port) +
		"/hosted?sslmode=disable")

	limited := openWorld(t, hosted, hosted)
	owner := limited.owner(t, "owner@example.com")
	student := limited.student(t, "student@example.com")

	require.NoError(t, limited.as(t, owner, func(ctx context.Context, store ports.AppStore) error {
		people, total, err := store.ListPeople(ctx, ports.PeopleQuery{Limit: 10})
		assert.Len(t, people, 2)
		assert.Equal(t, 2, total)

		return err
	}))
	require.NoError(t, limited.as(t, student, func(ctx context.Context, store ports.AppStore) error {
		courses, err := store.ListCourses(ctx)
		assert.Len(t, courses, 11)

		return err
	}))
}

func TestTheSeededCoursesAreTheExportedCatalogue(t *testing.T) {
	t.Parallel()

	db := newWorld(t)
	file, err := os.ReadFile("../../../../../../data/catalog/courses.json")
	require.NoError(t, err)

	var exported []struct {
		ID         string `json:"id"`
		Name       string `json:"name"`
		Colour     string `json:"colour"`
		SubjectKey string `json:"subjectKey"`
	}

	require.NoError(t, json.Unmarshal(file, &exported))

	want := make([]access.Course, 0, len(exported))
	for _, course := range exported {
		want = append(want, access.Course{
			ID: course.ID, Name: course.Name, Colour: course.Colour, Visibility: access.VisibilityEveryone,
			SubjectID: course.SubjectKey,
		})
	}

	require.NoError(t, db.as(t, db.student(t, "s@example.com"), func(ctx context.Context, store ports.AppStore) error {
		courses, err := store.ListCourses(ctx)
		assert.Equal(t, want, courses)

		return err
	}))
}

// together runs work n times at once and returns how many answered nil and how many a conflict.
// outcomes counts how work that ran at once ended.
type outcomes struct{ succeeded, conflicts int }

func together(t *testing.T, people int, work func(index int) error) outcomes {
	t.Helper()

	var ended outcomes

	var group sync.WaitGroup

	start := make(chan struct{})
	results := make(chan error, people)

	for index := range people {
		group.Go(func() {
			<-start

			results <- work(index)
		})
	}

	close(start)
	group.Wait()
	close(results)

	for err := range results {
		switch {
		case err == nil:
			ended.succeeded++
		case errors.Is(err, ports.ErrConflict):
			ended.conflicts++
		default:
			t.Errorf("unexpected: %v", err)
		}
	}

	return ended
}

func TestTwentyPeopleTakeTheLastUseOfAnInvite(t *testing.T) {
	t.Parallel()

	db := newWorld(t)
	owner := db.owner(t, "owner@example.com")
	invite := db.invite(identity.InviteClass)
	require.NoError(t, db.as(t, owner, func(ctx context.Context, store ports.AppStore) error {
		return store.SaveInvite(ctx, invite, hashOf("class"))
	}))

	ended := together(t, 20, func(int) error {
		return db.auth.Run(t.Context(), func(ctx context.Context, store ports.AuthStore) error {
			return store.UseInvite(ctx, invite.ID, db.now)
		})
	})

	assert.Equal(t, 1, ended.succeeded)
	assert.Equal(t, 19, ended.conflicts)
}

func TestTwoOwnersCannotBothGo(t *testing.T) {
	t.Parallel()

	for name, leave := range map[string]func(ctx context.Context, store ports.AppStore, id uuid.UUID) error{
		"removed": func(ctx context.Context, store ports.AppStore, id uuid.UUID) error {
			return store.RemovePerson(ctx, id)
		},
		"suspended": func(ctx context.Context, store ports.AppStore, id uuid.UUID) error {
			return store.SetStatus(ctx, id, identity.StatusSuspended)
		},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()

			db := newWorld(t)

			for round := range 5 {
				db.exec(t, "truncate courseflow.users cascade")

				owners := []identity.Person{db.owner(t, "a@example.com"), db.owner(t, "b@example.com")}

				ended := together(t, 2, func(index int) error {
					return db.as(t, owners[index], func(ctx context.Context, store ports.AppStore) error {
						return leave(ctx, store, owners[index].ID)
					})
				})

				require.Equal(t, 1, ended.succeeded, "round %d", round)
				require.Equal(t, 1, ended.conflicts, "round %d", round)
			}
		})
	}
}

func TestOneOwnerIsRemovedWhileAnotherIsSuspended(t *testing.T) {
	t.Parallel()

	db := newWorld(t)

	for round := range 5 {
		db.exec(t, "truncate courseflow.users cascade")

		owners := []identity.Person{db.owner(t, "a@example.com"), db.owner(t, "b@example.com")}

		ended := together(t, 2, func(index int) error {
			return db.as(t, owners[index], func(ctx context.Context, store ports.AppStore) error {
				if index == 0 {
					return store.RemovePerson(ctx, owners[index].ID)
				}

				return store.SetStatus(ctx, owners[index].ID, identity.StatusSuspended)
			})
		})

		require.Equal(t, outcomes{succeeded: 1, conflicts: 1}, ended, "round %d", round)
	}
}

func TestAStudentCanRemoveTheirOwnAccount(t *testing.T) {
	t.Parallel()

	db := newWorld(t)
	db.owner(t, "owner@example.com")
	student := db.student(t, "student@example.com")

	require.NoError(t, db.as(t, student, func(ctx context.Context, store ports.AppStore) error {
		return store.RemovePerson(ctx, student.ID)
	}))
	assert.Equal(t, 1, db.count(t, "select count(*) from courseflow.users"))
}

func TestManyTriesAtOnceTakeNoMoreThanThereAre(t *testing.T) {
	t.Parallel()

	db := newWorld(t)
	db.exec(t, `insert into courseflow.wrong_codes (caller_hash, at)
		select sha256(n::text::bytea), $1 from generate_series(1, 200) n`, db.now.Add(-time.Hour))

	ended := together(t, 40, func(int) error {
		taken, _, err := db.attempts.Take(t.Context(), identity.OwnerCodeGuess, "192.0.2.1", db.now)
		if err == nil && !taken {
			return ports.ErrConflict
		}

		return err
	})

	assert.Equal(t, outcomes{succeeded: 5, conflicts: 35}, ended)
	assert.Equal(t, 5, db.count(t, "select count(*) from courseflow.wrong_codes"))
}

func TestFindingPeopleByIDShowsOnlyThoseTheViewerMaySee(t *testing.T) {
	t.Parallel()

	db := newWorld(t)
	owner := db.owner(t, "owner@example.com")
	student := db.student(t, "student@example.com")
	ids := []uuid.UUID{owner.ID, student.ID, uuid.New()}

	for _, check := range []struct {
		viewer identity.Person
		sees   []uuid.UUID
	}{
		{viewer: owner, sees: []uuid.UUID{owner.ID, student.ID}},
		{viewer: student, sees: []uuid.UUID{student.ID}},
	} {
		require.NoError(t, db.as(t, check.viewer, func(ctx context.Context, store ports.AppStore) error {
			people, err := store.FindPeople(ctx, ids)
			require.NoError(t, err)

			found := make([]uuid.UUID, 0, len(people))
			for index := range people {
				found = append(found, people[index].ID)
			}

			assert.ElementsMatch(t, check.sees, found)

			return nil
		}))
	}
}

func TestSigningInMakesOnlyTheFirstOwner(t *testing.T) {
	t.Parallel()

	db := newWorld(t)

	ended := together(t, 2, func(index int) error {
		person := db.newPerson(t, []string{"a@example.com", "b@example.com"}[index], identity.RoleOwner)

		return db.auth.Run(t.Context(), func(ctx context.Context, store ports.AuthStore) error {
			return store.CreatePerson(ctx, person, storedHash("first"))
		})
	})

	assert.Equal(t, 1, ended.succeeded)
	assert.Equal(t, 1, ended.conflicts)
}

func TestAccounts(t *testing.T) {
	t.Parallel()

	db := newWorld(t)
	owner := db.owner(t, "owner@example.com")
	person := db.newPerson(t, "student@example.com", identity.RoleStudent)

	person.EmailConfirmed = false

	require.NoError(t, db.run(t, func(ctx context.Context, store ports.AuthStore) error {
		require.NoError(t, store.CreatePerson(ctx, person, storedHash("theirs")))
		require.NoError(t, store.GiveCourses(ctx, person.ID, []string{"os_full", "cn_full"}))
		require.NoError(t, store.GiveCourses(ctx, person.ID, []string{"os_full"}))

		found, err := store.FindAccountByEmail(ctx, person.Email)
		require.NoError(t, err)
		assert.Equal(t, person.ID, found.ID)
		assert.False(t, found.EmailConfirmed)
		assert.ElementsMatch(t, []string{"os_full", "cn_full"}, found.CourseIDs)
		assert.Equal(t, db.now, found.JoinedAt)
		assert.Nil(t, found.LastSeenAt)

		require.NoError(t, store.ConfirmEmail(ctx, person.ID, "The owner's name for them"))

		found, err = store.FindAccount(ctx, person.ID)
		require.NoError(t, err)
		assert.True(t, found.EmailConfirmed)
		assert.Equal(t, "The owner's name for them", found.DisplayName)

		first, err := store.FindFirstOwner(ctx)
		require.NoError(t, err)
		assert.Equal(t, owner.ID, first.ID)

		return nil
	}))

	require.ErrorIs(t, db.run(t, func(ctx context.Context, store ports.AuthStore) error {
		same := db.newPerson(t, "student@example.com", identity.RoleStudent)

		return store.CreatePerson(ctx, same, storedHash("other"))
	}), ports.ErrConflict, "same address")
	require.ErrorIs(t, db.run(t, func(ctx context.Context, store ports.AuthStore) error {
		return store.ConfirmEmail(ctx, uuid.New(), "Nobody")
	}), ports.ErrNotFound)
	require.ErrorIs(t, db.run(t, func(ctx context.Context, store ports.AuthStore) error {
		return store.GiveCourses(ctx, person.ID, []string{"no_such_course"})
	}), ports.ErrNotFound)
}

func TestSessionsAndDeviceLinks(t *testing.T) {
	t.Parallel()

	db := newWorld(t)
	person := db.student(t, "student@example.com")
	db.exec(t, `insert into courseflow.course_members (user_id, course_id) values ($1, 'os_full')`, person.ID.String())
	db.exec(t, `insert into courseflow.course_editors (user_id, course_id, grades) values ($1, 'cn_full', true)`,
		person.ID.String())

	session := identity.Session{
		ID: uuid.New(), PersonID: person.ID, CreatedAt: db.now, LastUsedAt: db.now, ExpiresAt: db.now.Add(time.Hour),
	}
	link := identity.DeviceLink{ID: uuid.New(), PersonID: person.ID, ExpiresAt: db.now.Add(time.Minute)}

	require.NoError(t, db.run(t, func(ctx context.Context, store ports.AuthStore) error {
		return store.SaveSession(ctx, session, hashOf("cookie"))
	}))
	require.NoError(t, db.as(t, person, func(ctx context.Context, store ports.AppStore) error {
		return store.SaveDeviceLink(ctx, link, hashOf("code"))
	}))

	later := db.now.Add(30 * time.Minute)

	require.NoError(t, db.run(t, func(ctx context.Context, store ports.AuthStore) error {
		require.NoError(t, store.RenewSession(ctx, session.ID, later, later.Add(time.Hour)))

		found, viewer, err := store.FindSession(ctx, hashOf("cookie"), later)
		require.NoError(t, err)
		assert.Equal(t, later, found.LastUsedAt)
		assert.Equal(t, access.Viewer{
			ID: person.ID, SessionID: session.ID, Role: identity.RoleStudent, Courses: map[string]access.CourseGrant{
				"os_full": {Student: true},
				"cn_full": {Grades: true},
			},
		}, viewer)

		account, err := store.FindAccount(ctx, person.ID)
		require.NoError(t, err)
		require.NotNil(t, account.LastSeenAt)
		assert.Equal(t, later, *account.LastSeenAt)

		_, _, err = store.FindSession(ctx, hashOf("cookie"), later.Add(2*time.Hour))
		require.ErrorIs(t, err, ports.ErrNotFound, "ended")
		_, _, err = store.FindSession(ctx, hashOf("another"), later)
		require.ErrorIs(t, err, ports.ErrNotFound, "unknown")

		_, err = store.UseDeviceLink(ctx, hashOf("code"), db.now.Add(time.Hour))
		require.ErrorIs(t, err, ports.ErrNotFound, "too old")

		whose, err := store.UseDeviceLink(ctx, hashOf("code"), db.now)
		require.NoError(t, err)
		assert.Equal(t, person.ID, whose)

		_, err = store.UseDeviceLink(ctx, hashOf("code"), db.now)
		require.ErrorIs(t, err, ports.ErrNotFound, "spent")

		return nil
	}))

	db.exec(t, "update courseflow.users set status = 'suspended'")
	require.ErrorIs(t, db.run(t, func(ctx context.Context, store ports.AuthStore) error {
		_, _, err := store.FindSession(ctx, hashOf("cookie"), later)

		return err
	}), ports.ErrNotFound)
}

func TestSigningOutEverywhere(t *testing.T) {
	t.Parallel()

	db := newWorld(t)
	owner := db.owner(t, "owner@example.com")
	student, other := db.student(t, "student@example.com"), db.student(t, "other@example.com")

	for _, person := range []identity.Person{student, other} {
		session := identity.Session{
			ID:         uuid.New(),
			PersonID:   person.ID,
			CreatedAt:  db.now,
			LastUsedAt: db.now,
			ExpiresAt:  db.now.Add(time.Hour),
		}
		require.NoError(t, db.run(t, func(ctx context.Context, store ports.AuthStore) error {
			return store.SaveSession(ctx, session, hashOf(person.ID.String()))
		}))

		link := db.invite(identity.InviteSignIn)
		link.PersonID = &person.ID
		link.CreatedAt, link.ExpiresAt = time.Now(), time.Now().Add(time.Hour)

		require.NoError(t, db.as(t, owner, func(ctx context.Context, store ports.AppStore) error {
			return store.SaveInvite(ctx, link, hashOf("link"+person.ID.String()))
		}))
		require.NoError(t, db.as(t, person, func(ctx context.Context, store ports.AppStore) error {
			return store.SaveDeviceLink(
				ctx,
				identity.DeviceLink{
					ID:        uuid.New(),
					PersonID:  person.ID,
					ExpiresAt: db.now,
				},
				hashOf("d"+person.ID.String()),
			)
		}))
	}

	require.NoError(t, db.as(t, student, func(ctx context.Context, store ports.AppStore) error {
		return store.EndSessions(ctx, student.ID)
	}))
	assert.Equal(t, 1, db.count(t, liveSessions))
	assert.Equal(t, 1, db.count(t, "select count(*) from courseflow.device_links"))
	assert.Equal(t, 1, db.count(t, "select count(*) from courseflow.invites where revoked_at is null"))

	// A student naming somebody else changes nothing.
	require.NoError(t, db.as(t, student, func(ctx context.Context, store ports.AppStore) error {
		return store.EndSessions(ctx, other.ID)
	}))
	assert.Equal(t, 1, db.count(t, liveSessions))

	require.NoError(t, db.as(t, owner, func(ctx context.Context, store ports.AppStore) error {
		return store.EndSessions(ctx, other.ID)
	}))
	assert.Zero(t, db.count(t, liveSessions))
	assert.Zero(t, db.count(t, "select count(*) from courseflow.invites where revoked_at is null"))
}

func TestPeople(t *testing.T) {
	t.Parallel()

	db := newWorld(t)
	owner := db.owner(t, "owner@example.com")
	student := db.student(t, "student_1@example.com")
	db.student(t, "studentx1@example.com")

	name, zone, ends := "New name", "Europe/London", 0

	require.NoError(t, db.as(t, student, func(ctx context.Context, store ports.AppStore) error {
		require.NoError(t, store.UpdateProfile(ctx, student.ID,
			identity.Profile{DisplayName: &name, TimeZone: &zone, DayEndsHour: &ends}))
		require.NoError(t, store.UpdateProfile(ctx, student.ID, identity.Profile{}))

		found, err := store.FindPerson(ctx, student.ID)
		require.NoError(t, err)
		assert.Equal(t, []any{name, zone, ends}, []any{found.DisplayName, found.TimeZone, found.DayEndsHour})

		_, err = store.FindPerson(ctx, owner.ID)
		require.ErrorIs(t, err, ports.ErrNotFound, "another person is not there")
		require.ErrorIs(t, store.UpdateProfile(ctx, owner.ID, identity.Profile{DisplayName: &name}), ports.ErrNotFound)
		require.ErrorIs(t, store.RemovePerson(ctx, owner.ID), ports.ErrNotFound)

		return nil
	}))

	require.NoError(t, db.as(t, owner, func(ctx context.Context, store ports.AppStore) error {
		first, total, err := store.ListPeople(ctx, ports.PeopleQuery{Limit: 2})
		require.NoError(t, err)
		require.Len(t, first, 2)
		assert.Equal(t, 3, total)

		rest, _, err := store.ListPeople(ctx, ports.PeopleQuery{
			Limit: 2, After: &ports.PeopleCursor{JoinedAt: first[1].JoinedAt, ID: first[1].ID},
		})
		require.NoError(t, err)
		require.Len(t, rest, 1)
		assert.NotContains(t, []uuid.UUID{first[0].ID, first[1].ID}, rest[0].ID)

		found, total, err := store.ListPeople(ctx, ports.PeopleQuery{Search: "T_1@", Limit: 10})
		require.NoError(t, err)
		assert.Equal(t, 1, total, "an underscore is only an underscore")
		require.Len(t, found, 1)

		joined, err := store.JoinedEmails(ctx, []identity.Email{student.Email, address(t, "new@example.com")})
		require.NoError(t, err)
		assert.Equal(t, []identity.Email{student.Email}, joined)

		return store.SetStatus(ctx, student.ID, identity.StatusSuspended)
	}))
	require.ErrorIs(t, db.as(t, owner, func(ctx context.Context, store ports.AppStore) error {
		return store.SetStatus(ctx, owner.ID, identity.StatusSuspended)
	}), ports.ErrConflict)
	require.NoError(t, db.as(t, owner, func(ctx context.Context, store ports.AppStore) error {
		require.NoError(t, store.RemovePerson(ctx, student.ID))
		require.ErrorIs(t, store.RemovePerson(ctx, student.ID), ports.ErrNotFound)

		return store.AddAudit(ctx, ports.AuditEntry{Action: "person.removed", Target: student.ID.String()})
	}))
	assert.Equal(t, 1, db.count(t, "select count(*) from courseflow.audit_log"))
}

var errStopped = errors.New("stopped")

func TestFailedWorkIsUndone(t *testing.T) {
	t.Parallel()

	db := newWorld(t)
	person := db.newPerson(t, "student@example.com", identity.RoleStudent)
	require.ErrorIs(t, db.run(t, func(ctx context.Context, store ports.AuthStore) error {
		require.NoError(t, store.CreatePerson(ctx, person, storedHash("another")))

		return errStopped
	}), errStopped)
	assert.Zero(t, db.count(t, "select count(*) from courseflow.users"))
}

func TestInvites(t *testing.T) {
	t.Parallel()

	db := newWorld(t)
	owner := db.owner(t, "owner@example.com")

	first := db.invite(identity.InvitePersonal)
	first.Email, first.DisplayName, first.Label = address(t, "new@example.com"), "New", ""
	second := first
	second.ID, second.CreatedAt = uuid.New(), db.now.Add(time.Minute)

	link := db.invite(identity.InviteSignIn)
	link.PersonID = &owner.ID

	require.NoError(t, db.as(t, owner, func(ctx context.Context, store ports.AppStore) error {
		require.NoError(t, store.SaveInvite(ctx, first, hashOf("first")))
		require.NoError(t, store.SaveInvite(ctx, second, hashOf("second")))
		require.NoError(t, store.SaveInvite(ctx, link, hashOf("link")))

		invites, err := store.ListInvites(ctx, db.now.Add(time.Hour), 200)
		require.NoError(t, err)
		require.Len(t, invites, 2, "sign-in links are left out")
		assert.Equal(t, second.ID, invites[0].ID)
		assert.Nil(t, invites[0].RevokedAt)
		assert.Equal(t, []string{"os_full"}, invites[0].CourseIDs)
		assert.NotNil(t, invites[1].RevokedAt, "the older one was replaced")

		revoked, err := store.RevokeInvite(ctx, second.ID, db.now)
		require.NoError(t, err)
		require.NotNil(t, revoked.RevokedAt)
		assert.Equal(t, db.now, *revoked.RevokedAt)
		assert.Equal(t, second.Email, revoked.Email)

		_, err = store.RevokeInvite(ctx, uuid.New(), db.now)
		require.ErrorIs(t, err, ports.ErrNotFound)

		return nil
	}))

	require.NoError(t, db.run(t, func(ctx context.Context, store ports.AuthStore) error {
		found, err := store.FindInvite(ctx, hashOf("link"))
		require.NoError(t, err)
		assert.Equal(t, &owner.ID, found.PersonID)

		_, err = store.FindInvite(ctx, hashOf("nothing"))
		require.ErrorIs(t, err, ports.ErrNotFound)
		require.ErrorIs(t, store.UseInvite(ctx, second.ID, db.now), ports.ErrConflict, "revoked")
		require.ErrorIs(t, store.UseInvite(ctx, link.ID, db.now.Add(48*time.Hour)), ports.ErrConflict, "expired")

		return nil
	}))
}

func TestFlags(t *testing.T) {
	t.Parallel()

	db := newWorld(t)
	owner := db.owner(t, "owner@example.com")
	student, other := db.student(t, "student@example.com"), db.student(t, "other@example.com")

	findFlag := func(name feature.Name) (feature.Flag, error) {
		var flag feature.Flag

		err := db.run(t, func(ctx context.Context, store ports.AuthStore) error {
			found, err := store.FindFlag(ctx, name)
			flag = found

			return err
		})

		return flag, err
	}

	_, err := findFlag(feature.MockTests)
	require.ErrorIs(t, err, ports.ErrNotFound)

	require.NoError(t, db.as(t, owner, func(ctx context.Context, store ports.AppStore) error {
		require.NoError(t, store.SetFlag(ctx, feature.MockTests, true, db.now))
		require.NoError(t, store.SetFlagException(ctx, feature.MockTests, student.ID, false, db.now))
		require.NoError(t, store.SetFlagException(ctx, feature.MockTests, other.ID, false, db.now))
		require.NoError(t, store.SetFlag(ctx, feature.AIGrading, true, db.now))
		require.NoError(t, store.RemoveFlagException(ctx, feature.ExamRescue, student.ID, db.now))

		return nil
	}))

	for name, work := range map[string]func(ctx context.Context, store ports.AppStore) error{
		"for nobody": func(ctx context.Context, store ports.AppStore) error {
			return store.SetFlagException(ctx, feature.AIGrading, uuid.New(), true, db.now)
		},
		"before the flag has a row": func(ctx context.Context, store ports.AppStore) error {
			return store.SetFlagException(ctx, feature.ExamRescue, student.ID, true, db.now)
		},
	} {
		require.ErrorIs(t, db.as(t, owner, work), ports.ErrNotFound, name)
	}

	flag, err := findFlag(feature.AIGrading)
	require.NoError(t, err)
	assert.True(t, flag.Enabled)

	require.NoError(t, db.as(t, student, func(ctx context.Context, store ports.AppStore) error {
		flags, err := store.ListFlags(ctx)
		require.NoError(t, err)
		require.Len(t, flags, 2)
		assert.Equal(t, feature.Flag{
			Name:       feature.MockTests,
			Enabled:    true,
			Exceptions: map[uuid.UUID]bool{student.ID: false},
			UpdatedAt:  &db.now,
		}, flags[1], "only their own exception shows")

		return nil
	}))
	require.NoError(t, db.as(t, owner, func(ctx context.Context, store ports.AppStore) error {
		later := db.now.Add(time.Hour)
		require.NoError(t, store.RemoveFlagException(ctx, feature.MockTests, student.ID, later))

		flags, err := store.ListFlags(ctx)
		require.NoError(t, err)
		assert.Len(t, flags[1].Exceptions, 1)
		assert.Equal(t, &later, flags[1].UpdatedAt)

		return nil
	}))
}

func TestFiveTriesLastAQuarterOfAnHour(t *testing.T) {
	t.Parallel()

	db := newWorld(t)

	take := func(caller string, at time.Time) bool {
		taken, _, err := db.attempts.Take(t.Context(), identity.OwnerCodeGuess, caller, at)
		require.NoError(t, err)

		return taken
	}

	for range 5 {
		assert.True(t, take("192.0.2.1", db.now))
	}

	assert.False(t, take("192.0.2.1", db.now.Add(14*time.Minute)))
	assert.True(t, take("192.0.2.2", db.now))

	// The other kind has tries of its own, and giving one of those back returns none of these.
	_, _, err := db.attempts.Take(t.Context(), identity.DeviceCodeGuess, "192.0.2.1", db.now)
	require.NoError(t, err)
	require.NoError(t, db.attempts.GiveBack(t.Context(), identity.DeviceCodeGuess, "192.0.2.1"))
	assert.False(t, take("192.0.2.1", db.now))

	require.NoError(t, db.attempts.GiveBack(t.Context(), identity.OwnerCodeGuess, "192.0.2.1"))
	assert.True(t, take("192.0.2.1", db.now))
	assert.False(t, take("192.0.2.1", db.now))

	// A second more: a try counts from when it was taken, which is a moment after the time that was given.
	assert.True(t, take("192.0.2.1", db.now.Add(15*time.Minute+time.Second)))
	assert.Equal(t, 1, db.count(t, "select count(*) from courseflow.wrong_codes"), "old ones are dropped")
}

// Only what is closed is cut off: an open link that fell off the list could not be revoked.
func TestEveryOpenInviteIsListed(t *testing.T) {
	t.Parallel()

	db := newWorld(t)
	owner := db.owner(t, "owner@example.com")
	class := db.invite(identity.InviteClass)
	class.CreatedAt = db.now.Add(-time.Hour)

	require.NoError(t, db.as(t, owner, func(ctx context.Context, store ports.AppStore) error {
		return store.SaveInvite(ctx, class, hashOf("class"))
	}))
	db.exec(t, `insert into courseflow.invites
		(id, kind, token_hash, email, display_name, max_uses, uses, created_at, expires_at)
		select gen_random_uuid(), 'personal', sha256(convert_to(n::text, 'UTF8')), 'p' || n || '@example.com', '', 1,
			(n > 250)::int, now() + n * interval '1 second', now() + interval '1 day'
		from generate_series(1, 253) n`)

	require.NoError(t, db.as(t, owner, func(ctx context.Context, store ports.AppStore) error {
		listed, err := store.ListInvites(ctx, db.now, 2)
		require.NoError(t, err)
		require.Len(t, listed, 253, "251 open ones and the two newest of the three others")
		assert.Equal(t, class.ID, listed[250].ID, "the oldest of the open ones")
		assert.Equal(t, "p253@example.com", listed[251].Email.Reveal())
		assert.Equal(t, "p252@example.com", listed[252].Email.Reveal())

		_, err = store.RevokeInvite(ctx, class.ID, db.now)

		return err
	}))
}
