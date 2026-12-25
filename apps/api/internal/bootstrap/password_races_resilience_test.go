//go:build integration

// cspell:words testpackage

package bootstrap //nolint:testpackage // It uses the harness, which is inside the package.

import (
	"net/http"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const (
	passwordRounds = 10
	linkPassword   = "canary link passphrase 5518"
)

// orderly fails on an account without a password, more sessions than two, and a use of a link that was not there.
func (s *system) orderly(t *testing.T, what string) {
	t.Helper()

	require.Zero(t, s.count(t, `select
		(select count(*) from courseflow.users u
			where not exists (select 1 from courseflow.passwords p where p.user_id = u.id))
		+ (select count(*) from (select user_id from courseflow.login_sessions group by user_id
			having count(*) > 2) s)
		+ (select count(*) from courseflow.invites where uses > max_uses)`), what)
}

// opens says whether the address and the password sign somebody in.
func (c *cast) opens(t *testing.T, mail, typed string) bool {
	t.Helper()

	got := c.fresh().signIn(t, mail, typed)
	require.Contains(t, []int{http.StatusNoContent, http.StatusForbidden}, got.status, got.body)

	return got.status == http.StatusNoContent
}

func TestOneAddressJoiningByAClassLinkWithTwoPasswordsMakesOneAccount(t *testing.T) {
	t.Parallel()

	story := newCast(t)
	token := story.classToken(t, 50)

	for range passwordRounds {
		mail := story.mail()
		first, second := joining(token, mail), joining(token, mail)
		second["password"] = linkPassword
		one, two := story.fresh(), story.fresh()

		answers := atOnce(
			func() answer { return one.post(t, "/invites/accept", first) },
			func() answer { return two.post(t, "/invites/accept", second) })

		story.sound(t, answers, "two passwords")
		require.Equal(t, map[string]int{"204": 1, "403 WRONG_PASSWORD": 1}, tally(t, answers))
		require.NotEqual(t, story.opens(t, mail, password), story.opens(t, mail, linkPassword))
	}

	story.orderly(t, "two passwords")
	assert.Equal(
		t,
		passwordRounds,
		story.count(t, "select sum(uses)::int from courseflow.invites where kind = 'class'"),
	)
}

// Whichever comes first, the holder of the invite ends up with the account.
func TestAClassLinkAgainstAPersonalInviteForOneAddress(t *testing.T) {
	t.Parallel()

	story := newCast(t)
	token := story.classToken(t, 50)

	for range passwordRounds {
		story.freshAllowances()

		mail := story.mail()
		story.owner = story.owner.elsewhere()
		invite := acceptance(story.invitePerson(t, mail, studentName))
		invite["password"] = linkPassword
		squatter, holder := story.fresh(), story.fresh()

		answers := atOnce(
			func() answer { return squatter.post(t, "/invites/accept", joining(token, mail)) },
			func() answer { return holder.post(t, "/invites/accept", invite) })

		story.sound(t, answers, "class against invite")
		require.Equal(t, http.StatusNoContent, answers[1].status, answers[1].body)
		require.Contains(t, []string{"204", "403 WRONG_PASSWORD"}, outcome(t, answers[0]))
		require.True(t, story.opens(t, mail, linkPassword))
		require.False(t, story.opens(t, mail, password))
		require.Equal(t, http.StatusUnauthorized, squatter.run(t, "Viewer", nil).status)
		require.Equal(t, http.StatusOK, holder.run(t, "Viewer", nil).status)
	}

	story.orderly(t, "class against invite")
}

// The database keeps one open invite for an address. Should two ever be open, using both at once is still sound.
func TestTwoPersonalInvitesForOneAddressAtOnce(t *testing.T) {
	t.Parallel()

	story := newCast(t)

	for range passwordRounds {
		story.freshAllowances()

		mail := story.mail()
		story.owner = story.owner.elsewhere()
		first := acceptance(story.invitePerson(t, mail, studentName))
		story.owner = story.owner.elsewhere()
		second := acceptance(story.invitePerson(t, mail, studentName))
		second["password"] = linkPassword

		story.exec(t, "update courseflow.invites set revoked_at = null where email = '"+mail+"'")

		one, two := story.fresh(), story.fresh()
		answers := atOnce(
			func() answer { return one.post(t, "/invites/accept", first) },
			func() answer { return two.post(t, "/invites/accept", second) })

		story.sound(t, answers, "two invites")
		// The one that comes first ends the other.
		require.Equal(t, 1, tally(t, answers)["204"], "%v", tally(t, answers))
		require.NotEqual(t, story.opens(t, mail, password), story.opens(t, mail, linkPassword))
	}

	story.orderly(t, "two invites")
}

func TestASignInLinkAgainstAPasswordChange(t *testing.T) {
	t.Parallel()

	story := newCast(t)
	seen := map[string]int{}

	for range passwordRounds {
		story.freshAllowances()

		student := story.student(t)
		body := acceptance(story.signInToken(t, student.id))
		body["password"] = linkPassword
		newcomer, old := story.fresh(), student.browser.elsewhere()

		answers := atOnce(
			func() answer { return newcomer.post(t, "/invites/accept", body) },
			func() answer { return old.changePassword(t, password, changedPassword) })

		story.sound(t, answers, "link against change")
		seen[outcome(t, answers[0])+" / "+outcome(t, answers[1])]++

		// A change that comes first ends the link with every other way in. A link that comes first, or last, sets the
		// password that counts, and ends the session the change was asked from.
		byLink := answers[0].status == http.StatusNoContent
		require.True(t, byLink || answers[1].status == http.StatusNoContent, "%v", seen)
		require.Equal(t, byLink, story.opens(t, student.mail, linkPassword), "%v", seen)
		require.Equal(t, !byLink, story.opens(t, student.mail, changedPassword), "%v", seen)

		if byLink {
			require.Equal(t, http.StatusUnauthorized, old.run(t, "Viewer", nil).status)
		}
	}

	t.Log(seen)
	story.orderly(t, "link against change")
}

func TestTwoPasswordChangesAtOnce(t *testing.T) {
	t.Parallel()

	story := newCast(t)

	for _, sessions := range []string{"one session", "two sessions"} {
		for range passwordRounds / 2 {
			story.freshAllowances()

			student := story.student(t)
			one, two := student.browser.elsewhere(), student.browser.elsewhere()

			if sessions == "two sessions" {
				two = story.fresh()
				two.entered(t, student.mail)
			}

			answers := atOnce(
				func() answer { return one.changePassword(t, password, changedPassword) },
				func() answer { return two.changePassword(t, password, linkPassword) })

			story.sound(t, answers, sessions)
			require.Equal(t, 1, tally(t, answers)["204"], "%s %v", sessions, tally(t, answers))
			require.Equal(t, answers[0].status == http.StatusNoContent, story.opens(t, student.mail, changedPassword))
			require.Equal(t, answers[1].status == http.StatusNoContent, story.opens(t, student.mail, linkPassword))
		}
	}

	story.orderly(t, "two changes")
}

// The old password never keeps a session once the change is done, though it was compared before.
func TestSigningInWhileThePasswordChanges(t *testing.T) {
	t.Parallel()

	story := newCast(t)

	for range passwordRounds {
		story.freshAllowances()

		student := story.student(t)
		old, newcomer := student.browser.elsewhere(), story.fresh()

		answers := atOnce(
			func() answer { return old.changePassword(t, password, changedPassword) },
			func() answer { return newcomer.signIn(t, student.mail, password) })

		story.sound(t, answers, "sign in against change")
		require.Equal(t, http.StatusNoContent, answers[0].status, answers[0].body)
		require.Contains(t, []string{"204", "403 WRONG_PASSWORD"}, outcome(t, answers[1]))
		require.Equal(t, http.StatusUnauthorized, newcomer.run(t, "Viewer", nil).status)
	}
}

// againstDeletion prepares another request that writes to the account.
func (c *cast) againstDeletion(t *testing.T, way string, student actor) func() answer {
	t.Helper()

	switch way {
	case "SuspendPerson", "RemovePerson", "SignOutPerson", "everywhere":
		return c.wayOut(t, way, student)
	case "deletion":
		again := student.browser.elsewhere()

		return func() answer { return again.deleteAccount(t, password) }
	default:
		return c.wayIn(t, way, student)
	}
}

func (c *cast) deleteAgainst(t *testing.T, way string) {
	t.Helper()
	c.freshAllowances()

	student := c.student(t)
	leaver := student.browser.elsewhere()
	other := c.againstDeletion(t, way, student)
	answers := atOnce(func() answer { return leaver.deleteAccount(t, password) }, other)

	c.sound(t, answers, "deletion against "+way)
	c.orderly(t, "deletion against "+way)

	left := c.count(t, "select count(*) from courseflow.users where id = '"+student.id+"'")

	if answers[0].status == http.StatusNoContent {
		require.Zero(t, left, way)
	} else if way == "SuspendPerson" {
		// A suspended account stays, whatever was on its way.
		require.Equal(t, 1, left)
	}
}

// Deleting the own account, against every other thing that writes to it.
func TestADeletionAgainstEveryOtherRequestAboutTheAccount(t *testing.T) {
	t.Parallel()

	story := newCast(t)

	for range 3 {
		for _, way := range []string{
			"sign-in link", "device code", "password", "invite", "class link", "new password", "new code", "renewal",
			"SuspendPerson", "RemovePerson", "SignOutPerson", "everywhere", "deletion",
		} {
			story.deleteAgainst(t, way)
		}
	}
}

func TestAClassLinksLastPlaceForAMemberAndANewcomer(t *testing.T) {
	t.Parallel()

	story := newCast(t)

	for range passwordRounds {
		story.freshAllowances()

		student := story.student(t)
		// Somebody who has the link's course already takes no place.
		story.exec(t, "delete from courseflow.course_members where user_id = '"+student.id+"'")
		token := story.classToken(t, 1)
		answers := atOnce(story.joiners(t, token, student.mail, story.mail())...)

		story.sound(t, answers, "last place")
		require.Equal(t, map[string]int{"204": 1, "410 LINK_USED": 1}, tally(t, answers))
	}

	story.orderly(t, "last place")
}

// Everything that takes locks, on the same few people, in no order.
func TestAStormOfEveryRequestOnTheSamePeople(t *testing.T) {
	t.Parallel()

	story := newCast(t)

	for round := range passwordRounds {
		story.freshAllowances()

		one, two, three := story.student(t), story.student(t), story.student(t)
		token := story.classToken(t, 4)
		story.promote(t, three)

		story.owner = story.owner.elsewhere()
		invite := story.invitePerson(t, one.mail, studentName)

		requests := make([]func() answer, 0, 24)

		for _, student := range []actor{one, two} {
			for _, way := range []string{"sign-in link", "device code", "password", "new password", "new code"} {
				requests = append(requests, story.wayIn(t, way, student))
			}

			requests = append(requests, story.joiners(t, token, student.mail, story.mail())...)
		}

		late, leaver := story.fresh(), two.browser.elsewhere()
		by := actor{browser: three.browser, id: three.id, mail: three.mail}
		requests = append(requests,
			func() answer { return late.post(t, "/invites/accept", acceptance(invite)) },
			func() answer { return leaver.deleteAccount(t, password) },
			act(t, "invite", by, one), act(t, "CreateSignInLink", by, two), act(t, "SuspendPerson", by, one),
			act(t, "SignOutPerson", by, two), story.wayOut(t, "RemovePerson", three))

		story.sound(t, atOnce(requests...), "storm")
		story.orderly(t, "storm")

		_, err := story.admin.Exec(t.Context(), "delete from courseflow.users where id = any($1)",
			[]string{one.id, two.id, three.id})
		require.NoError(t, err, "round %d", round)
	}
}
