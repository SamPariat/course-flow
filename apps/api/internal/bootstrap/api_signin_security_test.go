//go:build integration

// cspell:words testpackage googlemail ａｂｃｄ cаnary

package bootstrap //nolint:testpackage // It needs the whole-API harness, which is in this package.

// Ways in that must stay shut: tampered, swapped, old and look-alike credentials.

import (
	"net/http"
	"strconv"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
)

const sessionName = "__Host-courseflow"

// changed is the secret with one character different. The first is changed: the last holds bits that mean nothing.
func changed(secret string) string {
	other := "A"
	if strings.HasPrefix(secret, other) {
		other = "B"
	}

	return other + secret[1:]
}

func deviceCodeOf(t *testing.T, who *browser) string {
	t.Helper()

	var made struct {
		Code string `json:"code"`
	}

	got := who.post(t, "/device-links", map[string]any{})
	require.Equal(t, http.StatusCreated, got.status, got.body)
	got.decode(t, &made)

	return made.Code
}

func refusedAsLink(t *testing.T, who *browser, name, value string) {
	t.Helper()

	got := who.post(t, "/invites/accept", acceptance(value))
	assert.GreaterOrEqual(t, got.status, 400, "%s as a link: %s", name, got.body)
	assert.Less(t, got.status, 500, "%s as a link", name)
}

// refusedAsSession skips what a cookie cannot carry.
func refusedAsSession(t *testing.T, who *browser, value string) {
	t.Helper()

	if value == "" || strings.ContainsAny(value, " \x00") || len(value) >= 4000 {
		return
	}

	who.cookies[sessionName] = value
	who.signedOut(t)
	delete(who.cookies, sessionName)
}

func refusedAsCode(t *testing.T, who *browser, name, value string) {
	t.Helper()

	got := who.post(t, "/device-links/redeem", map[string]any{"code": value})
	assert.GreaterOrEqual(t, got.status, 400, "%s as a device code: %s", name, got.body)
	assert.Less(t, got.status, 500, "%s as a device code", name)
}

func TestNoCredentialStandsInForAnother(t *testing.T) {
	t.Parallel()

	story := &journey{system: newSystem(t)}
	story.ownerSignsIn(t)

	person := story.member(t, "canary.person@gmail.com")
	invite := story.invitePerson(t, "canary.open@gmail.com", "")

	var link struct {
		URL string `json:"url"`
	}

	story.owner.data(t, "CreateSignInLink", map[string]any{"personId": person.id}, "createSignInLink", &link)
	signInToken := story.linkToken(t, link.URL)
	code := deviceCodeOf(t, person.browser)
	session := person.cookies[sessionName]

	var hash string

	require.NoError(t, story.admin.QueryRow(t.Context(),
		"select hash from courseflow.passwords where user_id = $1", person.id).Scan(&hash))
	story.secret(hash)
	assert.Equal(t, "WRONG_PASSWORD", story.browser().signIn(t, person.mail, hash).code(t), "a hash is no password")

	offered := map[string]string{
		"invite": invite, "sign-in link": signInToken, "device code": code, "session": session,
		"password": password, "password hash": hash, "owner code": ownerCode,
		"invite, one character off": changed(invite), "sign-in link, one character off": changed(signInToken),
		"invite cut short": invite[:len(invite)-1], "invite with a space": invite + " ",
		"invite with a NUL": invite + "\x00", "invite, long": strings.Repeat(invite, 4),
		"invite, very long": strings.Repeat("a", 100_000), "nothing": "", "full width": "ａｂｃｄ",
	}

	at := 0
	// Every try comes from somebody else, so that no limit answers for the check.
	stranger := func() *browser {
		at++

		return story.browserAt("198.51.100." + string(rune('0'+at%10)) + ":" + "4000")
	}

	for name, value := range offered {
		who := stranger()
		guesser := story.browserAt("203.0.113." + string(rune('0'+at%10)) + ":1")

		if name != "invite" && name != "sign-in link" {
			refusedAsLink(t, who, name, value)
		}

		if name != "session" {
			refusedAsSession(t, who, value)
		}

		if name != "device code" {
			refusedAsCode(t, guesser, name, value)
		}

		assert.Empty(t, who.cookies[sessionName], name)
	}

	// None of that spent anything.
	for _, token := range []string{invite, signInToken} {
		got := story.browser().post(t, "/invites/look", map[string]any{"token": token})
		assert.Equal(t, http.StatusOK, got.status, got.body)
	}

	typed := " " + strings.ToLower(strings.ReplaceAll(code, "-", " - ")) + " "
	assert.Equal(t, http.StatusNoContent,
		story.browser().post(t, "/device-links/redeem", map[string]any{"code": typed}).status)
}

func TestOnlyTheSiteCookieOfARunningSessionCounts(t *testing.T) {
	t.Parallel()

	story := &journey{system: newSystem(t)}
	story.ownerSignsIn(t)

	person := story.member(t, "canary.person@gmail.com")
	own := person.cookies[sessionName]

	other := story.browser()
	for _, name := range []string{"courseflow", "__Secure-courseflow", "__host-courseflow", "session"} {
		other.cookies = map[string]string{name: own}
		other.signedOut(t)
	}

	// Somebody plants a cookie before the sign-in. The sign-in gives a new one, and the planted one opens nothing.
	planted := strings.Repeat("p", len(own))
	victim := story.browser()
	victim.cookies[sessionName] = planted
	code := deviceCodeOf(t, person.browser)
	require.Equal(t, http.StatusNoContent,
		victim.post(t, "/device-links/redeem", map[string]any{"code": code}).status)
	assert.NotEqual(t, planted, victim.cookies[sessionName])
	assert.NotEqual(t, own, victim.cookies[sessionName])

	other.cookies = map[string]string{sessionName: planted}
	other.signedOut(t)

	// A browser holds two cookies of the name: the first is the one read.
	doubled := story.browser().send(t, http.MethodGet, "/api/v1/session", nil,
		"Cookie", sessionName+"="+planted+"; "+sessionName+"="+own)
	assert.JSONEq(t, `{"signedIn":false}`, doubled.body)

	_, err := story.admin.Exec(t.Context(),
		"update courseflow.login_sessions set expires_at = now() - interval '1 second' where user_id = $1", person.id)
	require.NoError(t, err)
	person.signedOut(t)
}

func TestWhatHasRunOutLetsNobodyIn(t *testing.T) {
	t.Parallel()

	story := &journey{system: newSystem(t)}
	story.ownerSignsIn(t)

	person := story.member(t, "canary.person@gmail.com")
	invite := story.invitePerson(t, "canary.open@gmail.com", "")

	var link struct {
		URL string `json:"url"`
	}

	story.owner.data(t, "CreateSignInLink", map[string]any{"personId": person.id}, "createSignInLink", &link)
	signInToken := story.linkToken(t, link.URL)
	code := deviceCodeOf(t, person.browser)

	for _, table := range []string{"invites", "device_links"} {
		_, err := story.admin.Exec(t.Context(),
			"update courseflow."+table+" set expires_at = now() - interval '1 second'")
		require.NoError(t, err)
	}

	for _, token := range []string{invite, signInToken} {
		got := story.browser().post(t, "/invites/accept", acceptance(token))
		assert.Equal(t, "LINK_EXPIRED", got.code(t))
	}

	assert.Equal(t, "LINK_UNKNOWN",
		story.browser().post(t, "/device-links/redeem", map[string]any{"code": code}).code(t))
}

func TestALookAlikeAddressIsNotTheAccount(t *testing.T) {
	t.Parallel()

	story := &journey{system: newSystem(t)}
	story.ownerSignsIn(t)

	const mail = "canary.person@gmail.com"

	story.member(t, mail)

	for name, typed := range map[string]string{
		"dots": "canaryperson@gmail.com", "a plus": "canary.person+x@gmail.com",
		"googlemail":             "canary.person@googlemail.com",
		"somebody else's domain": "canary.person@gmail.com.evil.example",
	} {
		who := story.browser()
		got := who.signIn(t, typed, password)

		assert.Equal(t, "WRONG_PASSWORD", got.code(t), name)
		assert.Empty(t, who.cookies, name)
	}

	// An address holds printable ASCII only, so this one is no address at all.
	cyrillic := story.browser().signIn(t, "cаnary.person@gmail.com", password)
	assert.Equal(t, "INVALID_INPUT", cyrillic.code(t), cyrillic.body)
}

// Without a trusted proxy or the website's host, what a caller writes about their address does not make them somebody
// else.
func TestGuessesCannotBeSpreadByForgingAnAddress(t *testing.T) {
	t.Parallel()

	story := &journey{system: newSystem(t, "SITE_URL=http://localhost", "SITE_PROXY_SECRET=")}
	guesser := story.browser()

	tries := identity.DeviceCodeGuess.Tries()

	for number := range tries + 3 {
		address := "203.0.113." + strconv.Itoa(number)
		got := guesser.send(t, http.MethodPost, "/api/v1/device-links/redeem",
			map[string]any{"code": "WWWW-WWWW"},
			"Origin", "http://localhost", headerSecret, "",
			"X-Forwarded-For", address, "X-Vercel-Forwarded-For", address, "X-Real-IP", address,
			"Forwarded", "for="+address)

		want := "LINK_UNKNOWN"
		if number >= tries {
			want = "TOO_MANY_REQUESTS"
		}

		assert.Equal(t, want, got.code(t), "try %d", number+1)
	}
}
