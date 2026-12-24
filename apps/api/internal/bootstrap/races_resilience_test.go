//go:build integration

// cspell:words hashtextextended testpackage

package bootstrap //nolint:testpackage // It uses the harness, which is inside the package.

import (
	"fmt"
	"maps"
	"net/http"
	"strconv"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const (
	rounds = 15
	rush   = 8
)

func TestOneSecretUsedManyTimesAtOnce(t *testing.T) {
	t.Parallel()

	story := newCast(t)
	seen := map[string]map[string]int{}
	note := func(what string, answers []answer) {
		if seen[what] == nil {
			seen[what] = map[string]int{}
		}

		for key, n := range tally(t, answers) {
			seen[what][key] += n
		}

		story.sound(t, answers, what)
	}

	for range rounds {
		student := story.student(t)

		signIn := story.signInToken(t, student.id)
		answers := atOnce(rushed(func(int) answer {
			return story.fresh().post(t, "/invites/accept", acceptance(signIn))
		})...)
		note("sign-in link", answers)
		assert.Equal(t, 1, tally(t, answers)["204"])

		// The link ended their other sessions.
		student.browser = story.fresh()
		student.browser.entered(t, student.mail)
		code := deviceCode(t, student.browser)
		answers = atOnce(rushed(func(int) answer {
			return story.fresh().post(t, "/device-links/redeem", map[string]any{"code": code})
		})...)
		note("device code", answers)
		assert.Equal(t, 1, tally(t, answers)["204"])

		mail := story.mail()
		story.owner = story.owner.elsewhere()
		invite := story.invitePerson(t, mail, studentName)
		answers = atOnce(rushed(func(int) answer {
			return story.fresh().post(t, "/invites/accept", acceptance(invite))
		})...)
		note("personal invite", answers)
		assert.Equal(t, 1, tally(t, answers)["204"])
		assert.Equal(t, 1, story.count(t,
			"select count(*) from courseflow.users where email = '"+mail+"'"))
		assert.Equal(t, 1, story.count(t, `select count(*) from courseflow.login_sessions s
			join courseflow.users u on u.id = s.user_id where u.email = '`+mail+"'"))
	}

	t.Log(seen)
}

// joiners are browsers on a class link's page, each as the person of its address.
func (c *cast) joiners(t *testing.T, token string, mails ...string) []func() answer {
	t.Helper()

	requests := make([]func() answer, 0, len(mails))

	for _, mail := range mails {
		who := c.fresh()

		requests = append(requests, func() answer { return who.post(t, "/invites/accept", joining(token, mail)) })
	}

	return requests
}

func TestTheLastUseOfAClassLinkAtOnce(t *testing.T) {
	t.Parallel()

	story := newCast(t)

	for round := range rounds {
		token := story.classToken(t, 1)
		answers := atOnce(story.joiners(t, token,
			story.mail(), story.mail(), story.mail(), story.mail(), story.mail(), story.mail())...)

		story.sound(t, answers, "last use")
		require.Equal(t, map[string]int{"204": 1, "410 LINK_USED": 5}, tally(t, answers), "round %d", round)
	}

	assert.Zero(t, story.count(t, "select count(*) from courseflow.invites where uses <> max_uses"))
	assert.Equal(t, rounds+1, story.count(t, "select count(*) from courseflow.users"))
}

func TestTheTwoLastOwnersLeaveAtOnce(t *testing.T) {
	t.Parallel()

	story := newCast(t)

	for round := range rounds {
		other := story.student(t)
		story.promote(t, other)

		story.owner = story.owner.elsewhere()
		first := story.owner.viewer(t)
		mine, theirs := story.owner.elsewhere(), other.browser.elsewhere()

		// Every other round they made each other ways in, live or spent.
		if round%2 == 0 {
			story.signInToken(t, other.id)
			got := theirs.run(t, "CreateSignInLink", map[string]any{"personId": first.ID})
			require.NotContains(t, got.body, `"errors"`)
		}

		answers := atOnce(
			func() answer { return mine.deleteAccount(t, password) },
			func() answer { return theirs.deleteAccount(t, password) },
		)
		story.sound(t, answers, "leave")
		require.Equal(t, map[string]int{"204": 1, "409 CONFLICT": 1}, tally(t, answers), "round %d", round)
		require.Equal(t, 1, story.count(t, "select count(*) from courseflow.users where role = 'owner'"))

		if answers[0].status == http.StatusNoContent {
			story.owner = other.browser
		}
	}
}

// act is one owner doing something to another, from a browser of their own.
func act(t *testing.T, what string, by, on actor) func() answer {
	t.Helper()

	who := by.browser.elsewhere()

	return func() answer {
		switch what {
		case "CreateSignInLink":
			return who.run(t, what, map[string]any{"personId": on.id})
		case "invite":
			return who.run(t, "InvitePeople", map[string]any{"people": []any{map[string]any{"email": on.mail}}})
		case "everywhere":
			return signOutEverywhere(t, who)
		default:
			return who.run(t, what, map[string]any{"id": on.id})
		}
	}
}

// restage puts the stage back: the one owner who is left signs in with the first address.
func (c *cast) restage(t *testing.T) actor {
	t.Helper()

	for _, sql := range []string{
		"update courseflow.users set status = 'active' where role = 'owner'",
		`delete from courseflow.users where role = 'owner' and email <> '` + firstMail + `'
			and exists (select 1 from courseflow.users where email = '` + firstMail + `')`,
		"update courseflow.users set email = '" + firstMail + `' where role = 'owner'
			and not exists (select 1 from courseflow.users where email = '` + firstMail + "')",
	} {
		_, err := c.admin.Exec(t.Context(), sql)
		require.NoError(t, err)
	}

	c.ownerSignsIn(t)

	return actor{browser: c.owner, id: c.owner.viewer(t).ID, mail: firstMail}
}

func TestOwnersActAgainstEachOtherAtOnce(t *testing.T) {
	t.Parallel()

	story := newCast(t)
	first := actor{browser: story.owner, id: story.owner.viewer(t).ID, mail: firstMail}
	seen := map[string]int{}

	actions := []string{"RemovePerson", "SuspendPerson", "SignOutPerson", "CreateSignInLink", "invite", "everywhere"}
	round := 0

	for _, one := range actions {
		for _, two := range actions {
			// Finding 1 has its own test below.
			if one+two == "RemovePersonSuspendPerson" || two+one == "RemovePersonSuspendPerson" {
				continue
			}

			round++
			other := story.student(t)
			story.promote(t, other)
			story.signInToken(t, other.id)
			// A spent link that names both, which removal still has to touch.
			got := other.browser.elsewhere().run(t, "CreateSignInLink", map[string]any{"personId": first.id})
			require.NotContains(t, got.body, `"errors"`)

			answers := atOnce(act(t, one, first, other), act(t, two, other, first))
			story.sound(t, answers, one+" against "+two)

			for key, n := range tally(t, answers) {
				seen[key] += n
			}

			require.Positive(t, story.count(t,
				"select count(*) from courseflow.users where role = 'owner' and status = 'active'"), one+" "+two)

			first = story.restage(t)
		}
	}

	t.Log(round, seen)
}

// wayIn prepares one way into a student's account, and returns the step that walks it.
func (c *cast) wayIn(t *testing.T, way string, student actor) func() answer {
	t.Helper()

	newcomer := c.fresh()
	post := func(path string, body map[string]any) func() answer {
		return func() answer { return newcomer.post(t, path, body) }
	}

	switch way {
	case "sign-in link":
		return post("/invites/accept", acceptance(c.signInToken(t, student.id)))
	case "device code":
		return post("/device-links/redeem", map[string]any{"code": deviceCode(t, student.browser)})
	case "password":
		return post("/session", map[string]any{"email": student.mail, "password": password})
	case "invite":
		c.owner = c.owner.elsewhere()

		return post("/invites/accept", acceptance(c.invitePerson(t, student.mail, studentName)))
	case "class link":
		return post("/invites/accept", joining(c.classToken(t, 5), student.mail))
	case "new password":
		newcomer = student.browser.elsewhere()

		return func() answer { return newcomer.changePassword(t, password, password+" again") }
	case "new code":
		newcomer = student.browser.elsewhere()

		return post("/device-links", map[string]any{})
	default: // A session that is old enough to be renewed.
		_, err := c.admin.Exec(t.Context(), `update courseflow.login_sessions
			set last_used_at = last_used_at - interval '2 hours' where user_id = $1`, student.id)
		require.NoError(t, err)

		newcomer = student.browser.elsewhere()

		return func() answer { return newcomer.send(t, http.MethodGet, "/api/v1/session", nil) }
	}
}

func (c *cast) wayOut(t *testing.T, out string, student actor) func() answer {
	t.Helper()

	c.owner = c.owner.elsewhere()
	shut, self := c.owner.elsewhere(), student.browser.elsewhere()

	return func() answer {
		if out == "everywhere" {
			return signOutEverywhere(t, self)
		}

		return shut.run(t, out, map[string]any{"id": student.id})
	}
}

// meet lets one way in and one way out go at once, and looks at what is left.
func (c *cast) meet(t *testing.T, way, out string) {
	t.Helper()

	c.freshAllowances()

	name := way + " against " + out
	student := c.student(t)
	answers := atOnce(c.wayIn(t, way, student), c.wayOut(t, out, student))

	c.sound(t, answers, name)

	// The password and a class link still work for somebody who was only signed out, and a removed person's address can
	// join again.
	if (way == "password" || way == "class link") && out != "SuspendPerson" {
		return
	}

	left := c.count(t, fmt.Sprintf(`select
		(select count(*) from courseflow.login_sessions where user_id = '%[1]s')
		+ (select count(*) from courseflow.device_links where user_id = '%[1]s')
		+ (select count(*) from courseflow.invites where revoked_at is null and uses < max_uses
			and (person_id = '%[1]s' or (kind = 'personal' and email = '%[2]s')))`, student.id, student.mail))
	require.Zero(t, left, "%s left a way in open: %v", name, tally(t, answers))
}

// Each way in, against each way of being shut out. Whichever wins, nothing is left open afterwards.
func TestEveryWayInAgainstEveryWayOut(t *testing.T) {
	t.Parallel()

	story := newCast(t)
	ways := []string{
		"sign-in link", "device code", "password", "invite", "class link", "new password", "new code", "renewal",
	}

	for range 3 {
		for _, way := range ways {
			for _, out := range []string{"SuspendPerson", "RemovePerson", "SignOutPerson", "everywhere"} {
				story.meet(t, way, out)
			}
		}
	}
}

// Two uploads that name the same people in opposite orders, while a third owner is removed.
func TestBulkInvitesOverlapWithEverythingElse(t *testing.T) {
	t.Parallel()

	story := newCast(t)

	for round := range rounds {
		leaver, second := story.student(t), story.student(t)
		story.promote(t, leaver)
		story.promote(t, second)

		people := make([]any, 0, 40)
		for index := range cap(people) {
			people = append(people, map[string]any{"email": fmt.Sprintf("canary.r%d.%02d@example.com", round, index)})
		}

		backwards := make([]any, len(people))
		for index := range people {
			backwards[len(people)-1-index] = people[index]
		}

		// The leaver did not make these invites: when they did, see finding 14 below.
		story.owner = story.owner.elsewhere()
		got := story.owner.run(t, "InvitePeople", map[string]any{"people": backwards})
		require.NotContains(t, got.body, `"errors"`)

		story.owner = story.owner.elsewhere()
		one, two, three := story.owner.elsewhere(), second.browser.elsewhere(), story.owner.elsewhere()
		answers := atOnce(
			func() answer { return one.run(t, "InvitePeople", map[string]any{"people": people}) },
			func() answer { return two.run(t, "InvitePeople", map[string]any{"people": backwards[:20]}) },
			func() answer { return three.run(t, "RemovePerson", map[string]any{"id": leaver.id}) },
		)
		story.sound(t, answers, fmt.Sprintf("round %d", round))
		assert.Zero(t, story.count(t, `select count(*) from (select email from courseflow.invites
			where kind = 'personal' and revoked_at is null and uses < max_uses group by email having count(*) > 1) d`))

		_, err := story.admin.Exec(t.Context(), "delete from courseflow.users where id = $1", second.id)
		require.NoError(t, err)
	}
}

func TestFlagsAndExceptionsAtOnce(t *testing.T) {
	t.Parallel()

	story := newCast(t)
	other := story.student(t)
	story.promote(t, other)

	for round := range rounds {
		story.freshAllowances()

		student := story.student(t)
		flag := map[string]any{"name": "OPEN_CLASS_LINKS"}
		with := func(more map[string]any) map[string]any {
			all := map[string]any{"name": flag["name"]}
			maps.Copy(all, more)

			return all
		}

		var requests []func() answer

		for index := range 4 {
			one, two := story.owner.elsewhere(), other.browser.elsewhere()

			requests = append(requests,
				func() answer {
					return one.run(t, "SetFeatureFlag", with(map[string]any{"enabled": index%2 == 0}))
				},
				func() answer {
					return two.run(t, "SetFeatureFlagException",
						with(map[string]any{"personId": student.id, "enabled": index%2 == 0}))
				},
				func() answer {
					return one.elsewhere().run(t, "RemoveFeatureFlagException",
						with(map[string]any{"personId": student.id}))
				})
		}

		remover := story.owner.elsewhere()

		requests = append(requests, func() answer {
			return remover.run(t, "RemovePerson", map[string]any{"id": student.id})
		})

		answers := atOnce(requests...)
		story.sound(t, answers, fmt.Sprintf("round %d", round))
		require.Zero(t, story.count(t, `select count(*) from courseflow.flag_overrides o
			where not exists (select 1 from courseflow.users u where u.id = o.user_id)`))
	}
}

// A lecture hall: everybody is behind the university's one address and types their own right code.
func TestRightCodesFromOneAddressAreNotAllRefused(t *testing.T) {
	t.Parallel()

	story := newCast(t)

	codes := make([]string, 0, 20)

	for range cap(codes) {
		student := story.student(t)
		codes = append(codes, deviceCode(t, student.browser))
	}

	requests := make([]func() answer, 0, len(codes))
	for _, code := range codes {
		requests = append(requests, func() answer {
			return story.browserAt("203.0.113.7:4000").post(t, "/device-links/redeem", map[string]any{"code": code})
		})
	}

	answers := atOnce(requests...)

	for _, got := range answers {
		if got.status == http.StatusTooManyRequests {
			wait, err := strconv.Atoi(got.header.Get("Retry-After"))
			require.NoError(t, err)
			require.LessOrEqual(t, wait, 5, "nobody typed a wrong code: %v", tally(t, answers))
		}
	}
}

// Two owners who have made each other a sign-in link, one suspending while the other removes. The order is forced by
// holding the lock that keeps an owner, which both need.
func TestSuspendingAndRemovingEachOtherDoesNotDeadlock(t *testing.T) {
	t.Parallel()

	story := newCast(t)
	first := story.owner.viewer(t)
	other := story.student(t)
	story.promote(t, other)
	story.signInToken(t, other.id)

	got := other.browser.elsewhere().run(t, "CreateSignInLink", map[string]any{"personId": first.ID})
	require.NotContains(t, got.body, `"errors"`)

	one, two := story.owner.elsewhere(), other.browser.elsewhere()
	answers := story.lineUpBehind(t, "select pg_advisory_xact_lock(hashtextextended('courseflow.owners', 0))",
		func() answer { return two.run(t, "SuspendPerson", map[string]any{"id": first.ID}) },
		func() answer { return one.run(t, "RemovePerson", map[string]any{"id": other.id}) })

	story.sound(t, answers, "suspend and remove")
}

// A double click on the button of an invite: the second should hear that the link is used.
func TestTheSecondAcceptOfAnInviteAtOnceIsLinkUsed(t *testing.T) {
	t.Parallel()

	story := newCast(t)

	for range 5 {
		story.owner = story.owner.elsewhere()
		token := story.invitePerson(t, story.mail(), studentName)
		answers := atOnce(rushed(func(int) answer {
			return story.fresh().post(t, "/invites/accept", acceptance(token))
		})...)

		require.Equal(t, map[string]int{"204": 1, "410 LINK_USED": rush - 1}, tally(t, answers))
	}
}

// The same new student sends the class link's page from a phone and a laptop at once.
func TestOnePersonJoiningByAClassLinkTwiceAtOnceGetsInBothTimes(t *testing.T) {
	t.Parallel()

	story := newCast(t)
	token := story.classToken(t, 50)

	for range 5 {
		mail := story.mail()
		answers := atOnce(story.joiners(t, token, mail, mail, mail)...)

		require.Equal(t, map[string]int{"204": 3}, tally(t, answers))
	}
}

func TestTwoFirstOwnersAtOnceMakeOneOwner(t *testing.T) {
	t.Parallel()

	system := newSystem(t)
	nobody := system.connect(t)
	// The database keeps the last owner, so it is told to look away while the stage is cleared.
	_, err := nobody.Exec(t.Context(), "set session_replication_role = replica")
	require.NoError(t, err)

	for round := range rounds {
		_, err = nobody.Exec(t.Context(), "delete from courseflow.users")
		require.NoError(t, err)

		answers := atOnce(rushed(func(index int) answer {
			return system.fresh().post(t, "/owner/session", map[string]any{
				"code": ownerCode, "password": password, "email": fmt.Sprintf("canary.%d.%d@gmail.com", round, index),
				"displayName": ownerName, "timeZone": "UTC",
			})
		})...)
		system.sound(t, answers, "first owners")
		require.Equal(t, map[string]int{"204": rush}, tally(t, answers))
		require.Equal(t, 1, system.count(t, "select count(*) from courseflow.users"))
	}
}

// An owner who had invited people is removed while another owner uploads the same addresses again. The upload takes
// the invites in the order of their addresses, the removal in the order they were made. The order of events is forced
// by holding the invite in the middle.
func TestUploadingAgainWhileWhoInvitedIsRemovedDoesNotDeadlock(t *testing.T) {
	t.Parallel()

	story := newCast(t)
	leaver := story.student(t)
	story.promote(t, leaver)

	person := func(mail string) map[string]any { return map[string]any{"email": mail} }
	invite := func(who *browser, mail string) {
		got := who.elsewhere().run(t, "InvitePeople", map[string]any{"people": []any{person(mail)}})
		require.NotContains(t, got.body, `"errors"`)
	}

	// The last address first.
	invite(leaver.browser, "canary.z@example.com")
	invite(story.owner, "canary.m@example.com")
	invite(leaver.browser, "canary.a@example.com")

	uploader, remover := story.owner.elsewhere(), story.owner.elsewhere()
	answers := story.lineUpBehind(t,
		"select 1 from courseflow.invites where email = 'canary.m@example.com' for no key update",
		func() answer {
			return uploader.run(t, "InvitePeople", map[string]any{"people": []any{
				person("canary.a@example.com"), person("canary.m@example.com"), person("canary.z@example.com"),
			}})
		},
		func() answer { return remover.run(t, "RemovePerson", map[string]any{"id": leaver.id}) })

	story.sound(t, answers, "upload and remove")
}
