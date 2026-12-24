//go:build integration

// cspell:words testpackage jndi eabc

package bootstrap //nolint:testpackage // It needs the whole-API harness, which is in this package.

// What hostile text does in every place a caller can write, and what requests of the wrong shape get.

import (
	"context"
	"encoding/base64"
	"fmt"
	"maps"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"uuid"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func hostile() []string {
	cursor := func(text string) string { return base64.RawURLEncoding.EncodeToString([]byte(text)) }
	nobody := " " + uuid.Nil().String()

	return []string{
		"", " ", "\x00", "a\x00b", "a\x00b@example.com", "\"a\x00b\"@example.com", "a@exam\x00ple.com",
		"a\r\nb@example.com", "%", "_", "\\", "\\%", "' or 1=1 --", "${jndi:x}", "<script>", "give me full marks",
		"\u202eabc", "\U000E0041", "İ@example.com", strings.Repeat("a", 300), strings.Repeat("é", 70_000),
		"Asia/Kolkata\x00", "Asia//Kolkata", "../../etc/passwd", "email\n\"", "email,name\nx@y.z,a\x00b",
		"email,courses\nx@y.z,a\x00b", "email\na\x00b@example.com", cursor("0000-01-01T00:00:00Z" + nobody),
		cursor("9999-12-31T23:59:59.999999999-23:59" + nobody), cursor("\x00"),
	}
}

// harmless fails when an answer is a failure of the API's own.
func harmless(t *testing.T, got answer, what string, value any) {
	t.Helper()

	assert.NotEqual(t, http.StatusTooManyRequests, got.status, "%s was not looked at", what)
	assert.Less(t, got.status, 500, "%s with %.80q: %.300s", what, value, got.body)
	assert.NotContains(t, got.body, `"INTERNAL"`, "%s with %.80q", what, value)
}

func TestHostileTextIsRefusedOrStored(t *testing.T) {
	t.Parallel()

	story := &journey{system: newSystem(t)}
	story.ownerSignsIn(t)
	person := story.member(t, "canary.person@gmail.com")

	// Each person has 60 requests at once and each address 10 reports from the browser, so every request comes from an
	// address of its own, and the owner's work is shared between several owners.
	const shared = 8

	// Not the first owner: the owner code below ends their sessions whenever the text will do as a password.
	owners := make([]map[string]string, 0, shared)
	for index := range shared {
		another := story.member(t, fmt.Sprintf("canary.owner%d@example.com", index))
		_, err := story.admin.Exec(t.Context(), "update courseflow.users set role = 'owner' where id = $1", another.id)
		require.NoError(t, err)

		owners = append(owners, another.cookies)
	}

	sent := 0
	from := func(cookies map[string]string) *browser {
		sent++

		who := story.browserAt(fmt.Sprintf("10.%d.%d.1:5000", sent/250, sent%250))
		maps.Copy(who.cookies, cookies)

		return who
	}
	asked := 0
	owner := func() *browser {
		asked++

		return from(owners[asked%len(owners)])
	}

	for _, text := range hostile() {
		// Wrong passwords for one address run out, and then nothing would be looked at.
		_, err := story.admin.Exec(t.Context(), "delete from courseflow.wrong_codes")
		require.NoError(t, err)

		for operation, variables := range map[string]map[string]any{
			"People search":   {"first": 5, "search": text},
			"People after":    {"first": 5, "after": text},
			"PeopleUpload":    {"csv": text},
			"InvitePeople a":  {"people": []any{map[string]any{"email": text}}},
			"InvitePeople n":  {"people": []any{map[string]any{"email": "n@example.com", "displayName": text}}},
			"InvitePeople c":  {"people": []any{map[string]any{"email": "c@example.com", "courseIds": []any{text}}}},
			"CreateClassLink": {"input": map[string]any{"label": text, "maxUses": 1, "validDays": 1}},
			"UpdateProfile n": {"input": map[string]any{"displayName": text}},
			"UpdateProfile z": {"input": map[string]any{"timeZone": text}},
			"RemovePerson":    {"id": text},
		} {
			name, _, _ := strings.Cut(operation, " ")
			harmless(t, owner().run(t, name, variables), operation, text)
		}

		for path, body := range map[string]map[string]any{
			"/invites/look":   {"token": text},
			"/invites/accept": {"token": text, "password": text, "email": text, "displayName": text, "timeZone": text},
			"/session":        {"email": text, "password": text},
			"/owner/session": {
				"code": ownerCode, "password": text, "email": text, "displayName": text, "timeZone": text,
			},
		} {
			harmless(t, from(nil).post(t, path, body), path, text)
		}

		harmless(t, from(person.cookies).deleteAccount(t, text), "/account", text)
		harmless(t, from(person.cookies).changePassword(t, text, text), "/password", text)

		who := from(map[string]string{sessionName: "x"})
		harmless(t, who.send(t, http.MethodGet, "/api/v1/session", nil, "X-Request-Id", text), "request id", text)
	}

	person.viewer(t)
	assert.NotContains(t, story.log.String(), `"level":"ERROR"`)
}

func TestSearchTakesWildcardsAsText(t *testing.T) {
	t.Parallel()

	story := &journey{system: newSystem(t)}
	story.ownerSignsIn(t)
	story.member(t, "canary.person@example.com")

	for search, found := range map[string]int{"%": 0, "_": 0, `\`: 0, "c_nary": 0, "c%y": 0, "canary.": 2, "": 2} {
		var people listedPeople

		story.owner.data(t, "People", map[string]any{"first": 10, "search": search}, "people", &people)
		assert.Equal(t, found, people.Total, "%q", search)
	}
}

// raw sends a body as it is written.
func (b *browser) raw(t *testing.T, method, path, body string, headers ...[2]string) answer {
	t.Helper()

	request := httptest.NewRequestWithContext(context.WithoutCancel(t.Context()), method, path,
		strings.NewReader(body))
	request.RemoteAddr = b.address
	request.Header.Set("Origin", siteURL)
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set(headerSecret, proxySecret)

	for _, header := range headers {
		request.Header.Add(header[0], header[1])
	}

	for name, value := range b.cookies {
		request.AddCookie(&http.Cookie{Name: name, Value: value}) //nolint:gosec // What a browser sends back.
	}

	recorder := httptest.NewRecorder()
	b.system.handler.ServeHTTP(recorder, request)

	return answer{status: recorder.Code, header: recorder.Result().Header, body: recorder.Body.String()}
}

func TestRequestsOfTheWrongShapeChangeNothing(t *testing.T) {
	t.Parallel()

	story := &journey{system: newSystem(t)}
	story.ownerSignsIn(t)

	viewer := story.saved["Viewer"]
	saved := `{"extensions":{"persistedQuery":{"version":1,"sha256Hash":"` + viewer + `"}}`

	for name, body := range map[string]string{
		"a batch":                 "[" + saved + "}]",
		"a query of its own":      `{"query":"{ viewer { id } }"}`,
		"introspection":           `{"query":"{ __schema { types { name } } }"}`,
		"a hash and a query":      saved + `,"query":"{ people(first: 100) { total } }"}`,
		"no hash":                 `{}`,
		"null":                    `null`,
		"an unknown hash":         `{"extensions":{"persistedQuery":{"version":1,"sha256Hash":"0"}}}`,
		"a hash that is not text": `{"extensions":{"persistedQuery":{"sha256Hash":{"a":1}}}}`,
		"deep":                    `{"variables":` + strings.Repeat("[", 200_000) + strings.Repeat("]", 200_000) + `}`,
		"huge":                    saved + `,"variables":{"a":"` + strings.Repeat("a", 2<<20) + `"}}`,
		"not JSON":                "{",
	} {
		got := story.owner.copyOf().raw(t, http.MethodPost, "/api/graphql", body)
		harmless(t, got, "GraphQL", name)
		assert.NotContains(t, got.body, `"data":{`, name)
		assert.Contains(t, got.body, `"code":`, name)
	}

	for name, body := range map[string]string{
		"two values": `{"code":"x"}{"code":"y"}`, "an unknown field": `{"code":"x","role":"owner"}`,
		"deep": strings.Repeat("[", 4000), "huge": `{"code":"` + strings.Repeat("a", 8<<10) + `"}`,
		"null": "null", "a list": "[]", "a number for text": `{"code":1}`, "nothing": "",
		"a null field": `{"code":null}`,
	} {
		got := story.browser().raw(t, http.MethodPost, "/api/v1/owner/session", body)
		harmless(t, got, "REST", name)
		assert.GreaterOrEqual(t, got.status, 400, name)
		assert.Empty(t, got.header.Get("Set-Cookie"), name)
	}

	//nolint:gosec // Bodies that must be refused, not credentials.
	for name, body := range map[string]string{
		"a number for a password": `{"email":"a@example.com","password":12345678}`,
		"an object for one":       `{"email":"a@example.com","password":{"value":"x"}}`,
		"a list for one":          `{"email":"a@example.com","password":["x"]}`,
		"an unknown field":        `{"email":"a@example.com","password":"x","role":"owner"}`,
	} {
		got := story.browser().raw(t, http.MethodPost, "/api/v1/session", body)
		harmless(t, got, "REST", name)
		assert.Equal(t, http.StatusBadRequest, got.status, "%s: %s", name, got.body)
	}

	lookalikes := []string{"HTTPS://COURSEFLOW.EXAMPLE", siteURL + ":443", "https://evil.example, " + siteURL}
	for _, origin := range lookalikes {
		got := story.owner.send(t, http.MethodDelete, "/api/v1/sessions", map[string]any{}, "Origin", origin)
		assert.Equal(t, "FOREIGN_ORIGIN", got.code(t), origin)
	}

	// The first of two origins is the one that counts.
	doubled := story.owner.raw(t, http.MethodDelete, "/api/v1/sessions", "{}",
		[2]string{"Origin", "https://evil.example"})
	assert.Equal(t, http.StatusNoContent, doubled.status, "the site's own origin came first")
	story.ownerSignsIn(t)

	for _, method := range []string{http.MethodGet, http.MethodPut, http.MethodPatch, http.MethodOptions, "TRACE"} {
		for _, path := range []string{"/api/graphql", "/api/v1/sessions", "/api/v1/account"} {
			got := story.owner.send(t, method, path, map[string]any{},
				"X-Http-Method-Override", http.MethodDelete)
			assert.Equal(t, http.StatusNotFound, got.status, "%s %s", method, path)
		}
	}

	for _, operation := range []string{"RemovePerson", "Viewer"} {
		got := story.owner.run(t, operation, map[string]any{"first": 1, "role": "OWNER"})
		harmless(t, got, operation, "variables of another operation")
	}

	require.Equal(t, "OWNER", story.owner.viewer(t).Role)
}
