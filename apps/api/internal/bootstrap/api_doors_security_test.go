//go:build integration

// cspell:words testpackage PROPFIND canaryuser canarypass canarydb

package bootstrap //nolint:testpackage // It needs the whole-API harness, which is in this package.

// What an attacker may try at the doors: the website's host, other origins, somebody else's address, more guesses
// than the limits say, and what answers, audit rows and the settings command give away.

import (
	"bytes"
	"fmt"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// probe asks a class link about an address with a password that is too short and a time zone there is none of, so
// that nothing can come of it: no account, no use of the link, no session.
func probe(t *testing.T, story *cast, token, mail string) string {
	t.Helper()

	body := joining(token, mail)
	body["password"] = "x"
	body["timeZone"] = "nowhere/none"

	got := story.fresh().post(t, "/invites/accept", body)

	var problem struct {
		Code   string `json:"code"`
		Fields []any  `json:"fields"`
	}

	got.decode(t, &problem)

	return outcome(t, got) + " " + strings.Join(fieldsOf(problem.Fields), ",")
}

func fieldsOf(fields []any) []string {
	named := make([]string, 0, len(fields))

	for _, one := range fields {
		if field, ok := one.(map[string]any); ok {
			named = append(named, fmt.Sprint(field["field"], ":", field["rule"]))
		}
	}

	return named
}

// Joining tells whether an address has an account, which cannot be helped without e-mail. It must not be free: this
// way costs no use of the link and no try, so that no limit on passwords ever ends it, and the owner sees nothing.
func TestAClassLinkCannotBeAskedAboutAddressesForFree(t *testing.T) {
	t.Parallel()

	story := newCast(t)
	person := story.student(t)
	token := story.classToken(t, 1)

	known := probe(t, story, token, person.mail)
	unknown := probe(t, story, token, "canary.nobody@example.com")

	// Either alike, or each question uses something up that runs out.
	if known != unknown {
		assert.Positive(t, story.count(t, "select count(*) from courseflow.wrong_codes"),
			"told apart for free: known %q, unknown %q", known, unknown)
	}
}

type route struct{ method, path string }

func changingRoutes() []route {
	return []route{
		{http.MethodPost, "/api/v1/client-logs"},
		{http.MethodPost, "/api/v1/session"},
		{http.MethodDelete, "/api/v1/session"},
		{http.MethodPut, "/api/v1/password"},
		{http.MethodDelete, "/api/v1/sessions"},
		{http.MethodDelete, "/api/v1/account"},
		{http.MethodPost, "/api/v1/invites/look"},
		{http.MethodPost, "/api/v1/invites/accept"},
		{http.MethodPost, "/api/v1/device-links"},
		{http.MethodPost, "/api/v1/device-links/redeem"},
		{http.MethodPost, "/api/v1/owner/session"},
		{http.MethodPost, "/api/graphql"},
	}
}

// state is what a request could have changed.
func state(t *testing.T, story *cast) []int {
	t.Helper()

	tables := []string{
		"users", "passwords", "invites", "login_sessions", "device_links", "wrong_codes", "audit_log",
	}

	found := make([]int, 0, len(tables))
	for _, table := range tables {
		found = append(found, story.count(t, "select count(*) from courseflow."+table))
	}

	return found
}

func TestEveryChangingRouteRefusesOtherOriginsAndBodiesThatAreNotJSON(t *testing.T) {
	t.Parallel()

	story := newCast(t)
	before := state(t, story)

	for _, one := range changingRoutes() {
		for _, origin := range []string{
			"", "null", "https://evil.example", siteURL + "/", siteURL + ".evil.example", siteURL + ":443",
			"http://courseflow.example", "https://COURSEFLOW.example",
		} {
			got := story.owner.elsewhere().send(t, one.method, one.path, map[string]any{}, "Origin", origin)
			assert.Equal(t, "403 FOREIGN_ORIGIN", outcome(t, got), "%s %s from %q", one.method, one.path, origin)
		}

		for _, media := range []string{
			"", "text/plain", "application/x-www-form-urlencoded", "multipart/form-data; boundary=x",
			"application/json-patch+json", "text/plain; application/json",
		} {
			got := story.owner.elsewhere().send(t, one.method, one.path, map[string]any{}, "Content-Type", media)
			assert.Equal(t, "400 INVALID_INPUT", outcome(t, got), "%s %s as %q", one.method, one.path, media)
		}
	}

	assert.Equal(t, before, state(t, story))
	assert.Equal(t, "OWNER", story.owner.viewer(t).Role)
}

// raw sends exactly these headers and no others.
func raw(t *testing.T, story *cast, method, path string, headers http.Header) int {
	t.Helper()

	request := httptest.NewRequestWithContext(t.Context(), method, "/", strings.NewReader("{}"))
	request.URL.Path = path
	request.RemoteAddr = story.fresh().address
	request.Header = headers.Clone()
	request.Header.Set("Origin", siteURL)
	request.Header.Set("Content-Type", "application/json")

	for name, value := range story.owner.cookies {
		request.AddCookie(&http.Cookie{Name: name, Value: value}) //nolint:gosec // What a browser sends back.
	}

	recorder := httptest.NewRecorder()
	story.handler.ServeHTTP(recorder, request)

	return recorder.Code
}

func TestNothingButHealthAnswersWithoutTheHostsSecret(t *testing.T) {
	t.Parallel()

	story := newCast(t)
	before := state(t, story)

	routes := append(changingRoutes(),
		route{http.MethodGet, "/api/v1/session"}, route{http.MethodGet, "/api/v1/status"},
		route{http.MethodGet, "/api/graphql"}, route{http.MethodGet, "/"}, route{http.MethodGet, "/swagger/index.html"},
	)
	for _, path := range []string{
		"/api/v1/session/", "//api/v1/session", "/api//v1/session", "/api/v1/../v1/session", "/API/V1/SESSION",
		"/healthz/", "//healthz", "/healthz/../api/v1/session", "/readyz/..", "/HEALTHZ", "/nothing",
	} {
		routes = append(routes, route{http.MethodGet, path}, route{http.MethodPost, path})
	}

	for _, method := range []string{
		http.MethodHead, http.MethodOptions, http.MethodTrace, http.MethodConnect, "PROPFIND",
	} {
		routes = append(routes, route{method, "/api/v1/session"}, route{method, "/api/graphql"})
	}

	upper := strings.ToUpper(proxySecret)

	for name, offered := range map[string][]string{
		"none": nil, "empty": {""}, "a variable's name": {"$SITE_PROXY_SECRET"}, "in capitals": {upper},
		"cut short": {proxySecret[:len(proxySecret)-1]}, "longer": {proxySecret + "x"},
		"twice in one line": {proxySecret + ", " + proxySecret}, "a wrong one first": {"wrong", proxySecret},
	} {
		headers := http.Header{}
		for _, value := range offered {
			headers.Add(headerSecret, value)
		}

		for _, one := range routes {
			assert.Equal(t, http.StatusForbidden, raw(t, story, one.method, one.path, headers),
				"%s: %s %s", name, one.method, one.path)
		}
	}

	// The paths that need no secret answer health and nothing else.
	for _, path := range []string{"/healthz", "/readyz"} {
		for _, method := range []string{http.MethodPost, http.MethodPut, http.MethodDelete, http.MethodOptions} {
			assert.Equal(t, http.StatusNotFound, raw(t, story, method, path, http.Header{}), "%s %s", method, path)
		}
	}

	assert.Equal(t, before, state(t, story))
}

// A link signs in the person it was made for, whatever address is sent along with it.
func TestALinkCannotBePointedAtSomebodyElse(t *testing.T) {
	t.Parallel()

	story := newCast(t)
	victim, attacker := story.student(t), story.student(t)

	const wanted = "canary attackers passphrase"

	story.secret(wanted)

	story.owner = story.owner.elsewhere()

	for name, token := range map[string]string{
		"a personal invite": story.invitePerson(t, "canary.third@example.com", ""),
		"a sign-in link":    story.signInToken(t, attacker.id),
	} {
		body := joining(token, victim.mail)
		body["password"] = wanted
		who := story.fresh()
		got := who.post(t, "/invites/accept", body)
		require.Equal(t, http.StatusNoContent, got.status, "%s: %s", name, got.body)
		assert.NotEqual(t, victim.id, who.viewer(t).ID, name)
	}

	assert.Equal(t, "WRONG_PASSWORD", story.fresh().signIn(t, victim.mail, wanted).code(t))
	assert.Equal(t, victim.id, victim.browser.viewer(t).ID)
}

// Ten wrong passwords for one address from one caller, however they are offered and spelled, also all at once.
func TestMixedGuessesAtOnceShareOneCount(t *testing.T) {
	t.Parallel()

	story := newCast(t)
	person := story.student(t)
	token := story.classToken(t, 5)
	attacker := story.fresh()
	spellings := []string{
		person.mail, strings.ToUpper(person.mail), " " + person.mail + " ", "\t" + strings.ToTitle(person.mail) + "\n",
	}

	// A stolen session, used from the attacker's own address.
	stolen := person.browser.copyOf()
	stolen.address = attacker.address

	const wrongOne = "canary wrong passphrase"

	const sent = 40

	requests := make([]func() answer, 0, sent)

	for index := range sent {
		mail := spellings[index/4%len(spellings)]

		requests = append(requests, func() answer {
			who := story.browserAt(attacker.address)

			switch index % 4 {
			case 0:
				return who.signIn(t, mail, wrongOne)
			case 1:
				body := joining(token, mail)
				body["password"] = wrongOne

				return who.post(t, "/invites/accept", body)
			case 2:
				return stolen.changePassword(t, wrongOne, "canary thief passphrase")
			default:
				return stolen.deleteAccount(t, wrongOne)
			}
		})
	}

	found := tally(t, atOnce(requests...))
	assert.Equal(t, map[string]int{"403 WRONG_PASSWORD": 10, "429 TOO_MANY_REQUESTS": 30}, found)
}

// One network is one caller, however its addresses are written.
func TestOneNetworkWritesItsAddressManyWaysAndHasTenTries(t *testing.T) {
	t.Parallel()

	story := newCast(t)
	person := story.student(t)

	from := func(address, typed string) string {
		return outcome(t, story.browserAt("10.200.0.2:443").send(t, http.MethodPost, "/api/v1/session",
			map[string]any{"email": person.mail, "password": typed}, "X-Forwarded-For", address))
	}

	for written, others := range map[string][]string{
		"2001:db8:1:2::1": {
			"2001:0DB8:0001:0002:0000:0000:0000:0002", "2001:db8:1:2:ffff:ffff:ffff:ffff",
			"2001:db8:1:2::3%eth0", " 2001:db8:1:2::4 ", "2001:db8:1:2::192.0.2.1",
		},
		"203.0.113.9": {"::ffff:203.0.113.9", "::FFFF:cb00:7109", "203.0.113.9, 198.51.100.1"},
	} {
		// Another address of the person each time round, so that only this caller's tries count.
		person = story.student(t)

		spellings := append([]string{written}, others...)

		for index := range 10 {
			require.Equal(t, "403 WRONG_PASSWORD",
				from(spellings[index%len(spellings)], "canary wrong passphrase"), "try %d from %s", index+1, written)
		}

		for _, address := range spellings {
			assert.Equal(t, "429 TOO_MANY_REQUESTS", from(address, password), address)
		}
	}

	assert.Equal(t, "204", from("2001:db8:1:3::1", password), "the next network")
}

func TestAuditRowsAndRefusalsNameNobody(t *testing.T) {
	t.Parallel()

	story := newCast(t)
	person := story.student(t)
	token := story.classToken(t, 5)
	story.signInToken(t, person.id)

	for _, operation := range []string{"SignOutPerson", "SuspendPerson", "RestorePerson", "RemovePerson"} {
		story.owner = story.owner.elsewhere()
		got := story.owner.run(t, operation, map[string]any{"id": person.id})
		require.NotContains(t, got.body, `"errors"`, operation)
	}

	var rows string

	require.NoError(t, story.admin.QueryRow(t.Context(),
		"select string_agg(to_jsonb(a)::text, ' ') from courseflow.audit_log a").Scan(&rows))
	require.Contains(t, rows, "person.remove")
	assert.NotContains(t, rows, "@")
	assert.NotContains(t, rows, "argon2id")
	assert.NotContains(t, strings.ToLower(rows), "canary")
	assert.NotContains(t, rows, token)

	// A refusal repeats nothing of what was sent.
	const echoed = "canary echoed passphrase"

	for _, body := range []map[string]any{
		{"email": "canary.echo@example.com", "password": echoed},
		{"email": "canary echo", "password": echoed},
		{"email": "canary.echo@example.com", "password": echoed, "canaryField": 1},
		{"email": []string{"canary.echo@example.com"}, "password": 7},
	} {
		got := story.fresh().post(t, "/session", body)
		assert.GreaterOrEqual(t, got.status, 400)
		assert.NotContains(t, got.body, "canary")
	}
}

func TestTheSettingsCommandPrintsNoValue(t *testing.T) {
	t.Parallel()

	existing := shared.Database(t).Reveal()
	site := []string{"SITE_URL=https://canary-site.example", "SITE_PROXY_SECRET=" + proxySecret}

	for name, more := range map[string][]string{
		"all is right": {"DATABASE_URL=" + existing, "OWNER_SETUP_CODE=" + ownerCode},
		"a wrong password": {
			"DATABASE_URL=postgres://canaryuser:canarypass@" + hostOf(t, existing) + "/canarydb?sslmode=disable",
		},
		"a host that is not found": {
			"DATABASE_URL=postgres://canaryuser:canarypass@canary-host.invalid/canarydb",
		},
		"a certificate that is not there": {
			"DATABASE_URL=postgres://canaryuser:canarypass@127.0.0.1:1/db?sslrootcert=/canary/file&sslmode=verify-ca",
		},
		"a secret that was not filled in": {"DATABASE_URL=" + existing, "SITE_PROXY_SECRET=$canaryName"},
		"a short secret":                  {"DATABASE_URL=" + existing, "SITE_PROXY_SECRET=canary-short"},
		"numbers that are none":           {"DATABASE_URL=" + existing, "PORT=canary", "LOG_LEVEL=canary"},
		"an origin that is none": {
			"DATABASE_URL=" + existing, "SITE_URL=https://canary:canary@x.example/canary",
		},
		"a proxy that is none": {"DATABASE_URL=" + existing, "TRUSTED_PROXIES=canary"},
	} {
		var out bytes.Buffer

		NewCLI(&out, slices.Concat(site, more)).Run(t.Context(), []string{"settings"})

		assert.NotContains(t, strings.ToLower(out.String()), "canary", name)
		assert.NotContains(t, out.String(), ownerCode, name)
		assert.NotContains(t, out.String(), existing, name)
	}
}

// hostOf is the host and port of the tests' own database.
func hostOf(t *testing.T, address string) string {
	t.Helper()

	_, after, found := strings.Cut(address, "@")
	require.True(t, found)

	host, _, _ := strings.Cut(after, "/")

	return host
}
