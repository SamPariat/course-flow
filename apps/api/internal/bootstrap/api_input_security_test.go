//go:build integration

// cspell:words testpackage jndi eabc

package bootstrap //nolint:testpackage // It needs the whole-API harness, which is in this package.

// What hostile text does in every place a caller can write, and what requests of the wrong shape get.

import (
	"encoding/base64"
	"fmt"
	"maps"
	"net/http"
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
