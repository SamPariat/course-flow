//go:build integration

// cspell:words testpackage plpgsql errcode datname

package bootstrap //nolint:testpackage // It uses the harness, which is inside the package.

import (
	"context"
	"fmt"
	"net"
	"net/http"
	"net/url"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const changedPassword = "canary changed passphrase 9902"

// deed is one request that writes, prepared so that it would work.
type deed struct {
	name    string
	prepare func(t *testing.T, c *cast) func() answer
}

func deeds() []deed {
	post := func(t *testing.T, who *browser, path string, body map[string]any) func() answer {
		t.Helper()

		return func() answer { return who.post(t, path, body) }
	}

	return []deed{
		{"sign in", func(t *testing.T, c *cast) func() answer {
			t.Helper()

			student := c.student(t)

			return post(t, c.fresh(), "/session", map[string]any{"email": student.mail, "password": password})
		}},
		{"owner code", func(t *testing.T, c *cast) func() answer {
			t.Helper()

			return post(t, c.fresh(), "/owner/session", map[string]any{"code": ownerCode, "password": changedPassword})
		}},
		{"class link, new address", func(t *testing.T, c *cast) func() answer {
			t.Helper()

			return post(t, c.fresh(), "/invites/accept", joining(c.classToken(t, 5), c.mail()))
		}},
		{"class link, member", func(t *testing.T, c *cast) func() answer {
			t.Helper()

			student := c.student(t)

			return post(t, c.fresh(), "/invites/accept", joining(c.classToken(t, 5), student.mail))
		}},
		{"personal invite, new address", func(t *testing.T, c *cast) func() answer {
			t.Helper()

			c.owner = c.owner.elsewhere()

			return post(t, c.fresh(), "/invites/accept", acceptance(c.invitePerson(t, c.mail(), studentName)))
		}},
		{"personal invite, account", func(t *testing.T, c *cast) func() answer {
			t.Helper()

			student := c.student(t)
			c.owner = c.owner.elsewhere()
			body := acceptance(c.invitePerson(t, student.mail, studentName))
			body["password"] = changedPassword

			return post(t, c.fresh(), "/invites/accept", body)
		}},
		{"sign-in link", func(t *testing.T, c *cast) func() answer {
			t.Helper()

			body := acceptance(c.signInToken(t, c.student(t).id))
			body["password"] = changedPassword

			return post(t, c.fresh(), "/invites/accept", body)
		}},
		{"device code", func(t *testing.T, c *cast) func() answer {
			t.Helper()

			code := deviceCode(t, c.student(t).browser)

			return post(t, c.fresh(), "/device-links/redeem", map[string]any{"code": code})
		}},
		{"new device code", func(t *testing.T, c *cast) func() answer {
			t.Helper()

			student := c.student(t)
			deviceCode(t, student.browser)

			return post(t, student.browser.elsewhere(), "/device-links", map[string]any{})
		}},
		{"change password", func(t *testing.T, c *cast) func() answer {
			t.Helper()

			student := c.student(t)
			deviceCode(t, student.browser)
			who := student.browser.elsewhere()

			return func() answer { return who.changePassword(t, password, changedPassword) }
		}},
		{"delete account", func(t *testing.T, c *cast) func() answer {
			t.Helper()

			who := c.student(t).browser.elsewhere()

			return func() answer { return who.deleteAccount(t, password) }
		}},
	}
}

// everything is what the database holds about getting in, without the times of being here.
func (s *system) everything(t *testing.T) string {
	t.Helper()

	var found string

	require.NoError(t, s.admin.QueryRow(t.Context(), `select concat_ws(E'\n',
		(select string_agg(concat_ws(' ', id, email, display_name, status, email_confirmed), ',' order by id)
			from courseflow.users),
		(select string_agg(concat_ws(' ', user_id, hash), ',' order by user_id) from courseflow.passwords),
		(select string_agg(concat_ws(' ', id, uses, revoked_at), ',' order by id) from courseflow.invites),
		(select string_agg(id::text, ',' order by id) from courseflow.login_sessions),
		(select string_agg(id::text, ',' order by id) from courseflow.device_links),
		(select string_agg(concat_ws(' ', user_id, course_id), ',' order by user_id, course_id)
			from courseflow.course_members),
		(select count(*)::text from courseflow.audit_log))`).Scan(&found))

	return found
}

func (s *system) exec(t *testing.T, sql string) {
	t.Helper()

	_, err := s.admin.Exec(t.Context(), sql)
	require.NoError(t, err)
}

// fault is a way for a write to go wrong: the trigger that is put on the table, and what it runs.
type fault struct{ name, trigger string }

func faults() []fault {
	const row = " for each row execute function public."

	return []fault{
		{"at once", "create trigger broken before insert or update or delete on courseflow.%s" + row + "full_disk()"},
		{"at commit", "create constraint trigger broken after insert or update or delete on courseflow.%s" +
			" deferrable initially deferred" + row + "full_disk()"},
		{"connection lost", "create trigger broken before insert or update or delete on courseflow.%s" + row +
			"cut_off()"},
	}
}

// breakAt runs one request with one table broken. It says whether that stopped the request, which then has to have left
// nothing of itself and cost no try.
func (c *cast) breakAt(t *testing.T, one deed, table string, broken fault) bool {
	t.Helper()
	c.freshAllowances()

	request := one.prepare(t, c)
	c.exec(t, "delete from courseflow.wrong_codes")
	before := c.everything(t)

	c.exec(t, fmt.Sprintf(broken.trigger, table))

	got := request()

	c.exec(t, "drop trigger broken on courseflow."+table)

	// One that says it worked may have left out nothing but giving a try back.
	if got.status < http.StatusMultipleChoices {
		return false
	}

	what := table + " " + broken.name
	assert.Equal(t, http.StatusInternalServerError, got.status, "%s: %s", what, got.body)
	assert.Equal(t, before, c.everything(t), "%s left something behind", what)
	assert.Zero(t, c.tries(t), "%s kept a try", what)
	assert.Empty(t, got.header.Get("Set-Cookie"), "%s set a cookie", what)

	return true
}

// A full disk at each write of each request, at once or only at the commit, and the connection lost at each write.
func TestAWriteThatFailsAnywhereLeavesNothingHalfDone(t *testing.T) {
	t.Parallel()

	for _, one := range deeds() {
		t.Run(one.name, func(t *testing.T) {
			t.Parallel()

			story := newCast(t)
			story.exec(t, `create function public.full_disk() returns trigger language plpgsql as
				$$ begin raise exception 'full' using errcode = 'disk_full'; end $$`)
			story.exec(t, `create function public.cut_off() returns trigger language plpgsql security definer as
				$$ begin perform pg_terminate_backend(pg_backend_pid()); return coalesce(new, old); end $$`)

			assert.Positive(t, story.breakEverywhere(t, one), "no fault reached this request")
		})
	}
}

// breakEverywhere counts the faults that stopped the request.
func (c *cast) breakEverywhere(t *testing.T, one deed) int {
	t.Helper()

	failed := 0

	for _, broken := range faults() {
		for _, table := range []string{
			"users", "passwords", "invites", "login_sessions", "course_members", "device_links", "audit_log",
			"wrong_codes",
		} {
			if c.breakAt(t, one, table, broken) {
				failed++
			}
		}
	}

	return failed
}

// As a database does that has run out of room for good, or a failover that left the old server.
func TestAReadOnlyDatabaseChangesNothingAndComesBack(t *testing.T) {
	t.Parallel()

	story := newCast(t)
	requests := map[string]func() answer{}

	for _, one := range deeds() {
		requests[one.name] = one.prepare(t, story)
	}

	story.exec(t, "delete from courseflow.wrong_codes")
	before := story.everything(t)

	set := func(to string) {
		story.exec(t, `do $$ begin execute format('alter database %I set default_transaction_read_only = `+to+
			`', current_database()); end $$`)
		story.exec(t, `select pg_terminate_backend(pid, 5000) from pg_stat_activity
			where datname = current_database() and pid <> pg_backend_pid()`)
	}

	set("on")

	// The harness's own connection stays writable: it began before the setting.
	reconnected := story.connect(t)
	_, err := reconnected.Exec(t.Context(), "set default_transaction_read_only = off")
	require.NoError(t, err)

	story.admin = reconnected

	for name, request := range requests {
		got := request()
		assert.Equal(t, http.StatusInternalServerError, got.status, "%s: %s", name, got.body)
	}

	assert.Equal(t, before, story.everything(t))

	set("off")
	// A connection that was ended may be handed out once more before the pool notices.
	require.Eventually(t, func() bool { return story.ask(t.Context(), story.owner) == http.StatusOK },
		5*time.Second, 100*time.Millisecond)
}

// late holds everything the database says for a moment, as one far away does.
func late(t *testing.T, story *cast, by time.Duration) {
	t.Helper()

	address, err := url.Parse(story.database)
	require.NoError(t, err)

	var listen net.ListenConfig

	listener, err := listen.Listen(t.Context(), "tcp", "127.0.0.1:0")
	require.NoError(t, err)
	t.Cleanup(func() { assert.NoError(t, listener.Close()) })

	target, ctx := address.Host, context.WithoutCancel(t.Context())

	go func() {
		for {
			from, failed := listener.Accept()
			if failed != nil {
				return
			}

			var dial net.Dialer

			to, failed := dial.DialContext(ctx, "tcp", target)
			if failed != nil {
				_ = from.Close()

				continue
			}

			go pipe(to, from, func([]byte) {})
			go pipe(from, to, func([]byte) { time.Sleep(by) })
		}
	}()

	address.Host = listener.Addr().String()
	story.rewire(t, address.String(), cheap())
}

// Supabase from another region is tens of milliseconds away, and a request asks it many times.
func TestEveryRequestStillWorksWhenTheDatabaseIsSlow(t *testing.T) {
	t.Parallel()

	for _, one := range deeds() {
		t.Run(one.name, func(t *testing.T) {
			t.Parallel()

			story := newCast(t)
			request := one.prepare(t, story)
			story.exec(t, "delete from courseflow.wrong_codes")
			late(t, story, 50*time.Millisecond)

			begin := time.Now()
			got := request()

			t.Logf("%d after %s", got.status, time.Since(begin).Round(10*time.Millisecond))
			assert.Less(t, got.status, http.StatusMultipleChoices, got.body)
			assert.Zero(t, story.tries(t))
		})
	}
}
