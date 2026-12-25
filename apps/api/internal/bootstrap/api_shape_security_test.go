//go:build integration && !devtools

// cspell:words testpackage

package bootstrap //nolint:testpackage // It needs the whole-API harness, which is in this package.

// What requests of the wrong shape get from the program as it is shipped: a devtools build takes queries of the
// caller's own, so this is not for it.

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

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
