package graphqlapi

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/SamPariat/course-flow/apps/api/internal/adapters/inbound/graphqlapi/generated"
	"github.com/SamPariat/course-flow/apps/api/internal/adapters/inbound/graphqlapi/model"
	"github.com/SamPariat/course-flow/apps/api/internal/adapters/inbound/graphqlapi/resolvers"
	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/feature"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/platform/requester"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

var (
	errUnexpectedFlag = errors.New("unexpected flag")
	errCanary         = errors.New("canary-words")
)

type flags struct{ on bool }

func (f flags) IsOn(_ context.Context, name feature.Name) (bool, error) {
	if name != feature.OpenClassLinks {
		return false, errUnexpectedFlag
	}

	return f.on, nil
}

// answering replaces a few stubs, to see what reaches a resolver and what comes of its errors.
type answering struct {
	resolvers.Resolver

	failWith error
}

func (a *answering) Query() generated.QueryResolver {
	return query{QueryResolver: a.Resolver.Query(), failWith: a.failWith}
}

type query struct {
	generated.QueryResolver

	failWith error
}

func (q query) Courses(context.Context) ([]*model.Course, error) {
	if q.failWith != nil {
		return nil, q.failWith
	}

	panic("canary-panic")
}

type served struct {
	status int
	body   string
	Errors []shownError `json:"errors"`
}

type shownError struct {
	Message    string         `json:"message"`
	Extensions map[string]any `json:"extensions"`
}

func (s served) code(t *testing.T) string {
	t.Helper()
	require.Len(t, s.Errors, 1, s.body)

	code, isText := s.Errors[0].Extensions["code"].(string)
	require.True(t, isText, s.body)

	return code
}

type fixture struct {
	handler http.Handler
	logs    *bytes.Buffer
}

func newFixture(t *testing.T, resolve generated.ResolverRoot, change func(*options)) fixture {
	t.Helper()

	logs := new(bytes.Buffer)
	settings := options{operations: []byte(`{}`), freeQueries: true, maxDepth: 8, maxComplexity: 300}

	if change != nil {
		change(&settings)
	}

	made, err := build(Dependencies{
		Logger: slog.New(slog.NewJSONHandler(logs, nil)), Resolvers: resolve, Features: flags{on: true},
	}, settings)
	require.NoError(t, err)

	return fixture{handler: made, logs: logs}
}

func (f fixture) post(t *testing.T, body any) served {
	t.Helper()

	encoded, ok := body.(string)
	if !ok {
		data, err := json.Marshal(body)
		require.NoError(t, err)

		encoded = string(data)
	}

	// The session check has run by the time the handler is reached.
	ctx := requester.With(t.Context(), access.Viewer{ID: uuid.New(), Role: identity.RoleStudent, Courses: nil})
	request := httptest.NewRequestWithContext(ctx, http.MethodPost, "/api/graphql", strings.NewReader(encoded))
	request.Header.Set("Content-Type", "application/json")

	recorder := httptest.NewRecorder()
	f.handler.ServeHTTP(recorder, request)

	answer := served{status: recorder.Code, body: recorder.Body.String()}
	require.NoError(t, json.Unmarshal(recorder.Body.Bytes(), &answer), answer.body)

	return answer
}

func (f fixture) ask(t *testing.T, query string, variables map[string]any) served {
	t.Helper()

	return f.post(t, map[string]any{"query": query, "variables": variables})
}

// A resolver without its use cases crashes, which is answered like any other fault of ours.
func TestEveryFieldWithoutItsUseCaseAnswersInternal(t *testing.T) {
	t.Parallel()

	api := newFixture(t, &resolvers.Resolver{}, nil)

	for _, operation := range []string{
		`{ viewer { id } }`,
		`{ courses { id } }`,
		`{ featureFlags { name } }`,
		`{ invites { id } }`,
		`{ people { total } }`,
		`{ previewPeopleUpload(csv: "email") { line } }`,
		`mutation { updateProfile(input: {}) { id } }`,
		`mutation { setFeatureFlag(name: MOCK_TESTS, enabled: true) { name } }`,
		`mutation { setFeatureFlagException(name: MOCK_TESTS, personId: "` + someID + `", enabled: true) { name } }`,
		`mutation { removeFeatureFlagException(name: MOCK_TESTS, personId: "` + someID + `") { name } }`,
		`mutation { invitePeople(people: []) { url } }`,
		`mutation { createClassLink(input: {label: "a", maxUses: 1, validDays: 1}) { url } }`,
		`mutation { revokeInvite(id: "` + someID + `") { id } }`,
		`mutation { createSignInLink(personId: "` + someID + `") { url } }`,
		`mutation { suspendPerson(id: "` + someID + `") { id } }`,
		`mutation { restorePerson(id: "` + someID + `") { id } }`,
		`mutation { signOutPerson(id: "` + someID + `") { id } }`,
		`mutation { removePerson(id: "` + someID + `") }`,
	} {
		answer := api.ask(t, operation, nil)
		assert.Equal(t, "INTERNAL", answer.code(t), operation)
		assert.Equal(t, http.StatusOK, answer.status, operation)
	}
}

const someID = "0193e0a1-7c1e-7000-8000-000000000000"

func TestConstraints(t *testing.T) {
	t.Parallel()

	api := newFixture(t, &resolvers.Resolver{}, nil)
	invite := `mutation($p: [InvitePersonInput!]!) { invitePeople(people: $p) { url } }`
	link := `mutation($i: CreateClassLinkInput!) { createClassLink(input: $i) { url } }`
	profile := `mutation($i: UpdateProfileInput!) { updateProfile(input: $i) { id } }`

	for name, test := range map[string]struct {
		query     string
		variables map[string]any
		field     string
		rule      string
	}{
		"an address": {
			query: invite,
			variables: map[string]any{"p": []any{
				map[string]any{"email": "a@example.com"}, map[string]any{"email": "canary-address"},
			}},
			field: "people[1].email", rule: "email",
		},
		"an empty name": {
			query:     invite,
			variables: map[string]any{"p": []any{map[string]any{"email": "a@example.com", "displayName": ""}}},
			field:     "people[0].displayName", rule: "min",
		},
		"too many uses": {
			query:     link,
			variables: map[string]any{"i": map[string]any{"label": "a", "maxUses": 501, "validDays": 1}},
			field:     "input.maxUses", rule: "max",
		},
		"too few days": {
			query:     link,
			variables: map[string]any{"i": map[string]any{"label": "a", "maxUses": 1, "validDays": 0}},
			field:     "input.validDays", rule: "min",
		},
		"a long label, written in the query": {
			query: `mutation { createClassLink(input: {label: "` + strings.Repeat("é", 81) +
				`", maxUses: 1, validDays: 1}) { url } }`,
			field: "input.label", rule: "max",
		},
		"a time zone": {
			query: profile, variables: map[string]any{"i": map[string]any{"timeZone": "Local"}},
			field: "input.timeZone", rule: "timezone",
		},
		"an argument": {query: `{ people(first: 101) { total } }`, field: "first", rule: "max"},
		"an argument under another name": {
			query: `{ everyone: people(search: "` + strings.Repeat("a", 101) + `") { total } }`,
			field: "search", rule: "max",
		},
	} {
		answer := api.ask(t, test.query, test.variables)
		assert.Equal(t, "INVALID_INPUT", answer.code(t), name)
		assert.Equal(t, []any{map[string]any{"field": test.field, "rule": test.rule}},
			answer.Errors[0].Extensions["fields"], name)
		assert.NotContains(t, answer.body, "canary", name)
	}

	// At the limits everything passes, and reaches the stub.
	answer := api.ask(t, link, map[string]any{"i": map[string]any{
		"label": strings.Repeat("é", 80), "maxUses": 500, "validDays": 90,
	}})
	assert.Equal(t, "INTERNAL", answer.code(t))
}

func TestFeatureDirective(t *testing.T) {
	t.Parallel()

	made, err := build(Dependencies{
		Logger: slog.New(slog.DiscardHandler), Resolvers: &resolvers.Resolver{}, Features: flags{on: false},
	}, options{operations: []byte(`{}`), freeQueries: true, maxDepth: 8, maxComplexity: 300})
	require.NoError(t, err)

	answer := fixture{handler: made}.ask(t,
		`mutation { createClassLink(input: {label: "a", maxUses: 1, validDays: 1}) { url } }`, nil)
	assert.Equal(t, "FEATURE_OFF", answer.code(t))
}

func TestOnlyACodeReachesTheCaller(t *testing.T) {
	t.Parallel()

	for code, failure := range map[string]error{
		"SIGNED_OUT":        refusal.ErrSignedOut,
		"NOT_ALLOWED":       refusal.BecauseError{Refused: refusal.ErrNotAllowed, Cause: errCanary},
		"WRONG_PASSWORD":    errors.Join(errCanary, refusal.ErrWrongPassword),
		"TOO_MANY_REQUESTS": refusal.WaitError{RetryAfter: time.Minute},
		"NOT_FOUND":         errors.Join(errCanary, ports.ErrNotFound),
		"CONFLICT":          errors.Join(errCanary, ports.ErrConflict),
		"INTERNAL":          errCanary,
	} {
		api := newFixture(t, &answering{failWith: failure}, nil)
		answer := api.ask(t, `{ courses { id } }`, nil)

		assert.Equal(t, code, answer.code(t))
		assert.Equal(t, code, answer.Errors[0].Message)
		assert.NotContains(t, answer.body, "canary")
		assert.Equal(t, code == "INTERNAL" || code == "NOT_ALLOWED",
			strings.Contains(api.logs.String(), "canary-words"), "logged when ours, or unexpected")
	}

	wrong := newFixture(t, &answering{failWith: refusal.InputError{
		Fields: []refusal.Field{{Field: "people[3].email", Rule: refusal.RuleEmail}},
	}}, nil).ask(t, `{ courses { id } }`, nil)
	assert.Equal(t, "INVALID_INPUT", wrong.code(t))
	assert.Equal(t, []any{map[string]any{"field": "people[3].email", "rule": "email"}},
		wrong.Errors[0].Extensions["fields"])

	api := newFixture(t, &answering{}, nil)
	answer := api.ask(t, `{ courses { id } }`, nil)
	assert.Equal(t, "INTERNAL", answer.code(t))
	assert.Contains(t, api.logs.String(), `"panic"`)
	assert.NotContains(t, api.logs.String()+answer.body, "canary-panic")
}

func TestRequestsThatCannotBeRead(t *testing.T) {
	t.Parallel()

	api := newFixture(t, &resolvers.Resolver{}, nil)

	for name, body := range map[string]any{
		"not JSON":       `{"query": canary`,
		"not GraphQL":    map[string]any{"query": "canary {"},
		"no such field":  map[string]any{"query": "{ canary }"},
		"a wrong scalar": map[string]any{"query": `mutation { revokeInvite(id: "canary") { id } }`},
		"a wrong variable": map[string]any{
			"query": `{ people(first: 1) { total } courses { id } } query b($n: Int!) { people(first: $n) { total } }`,
		},
		"too large": map[string]any{"query": "{ courses { id } } #" + strings.Repeat("a", maxBodyBytes)},
	} {
		answer := api.post(t, body)
		assert.Equal(t, "INVALID_INPUT", answer.code(t), name)
		assert.NotContains(t, answer.body+api.logs.String(), "canary", name)
	}
}

func TestOnlySavedOperationsRun(t *testing.T) {
	t.Parallel()

	api := newFixture(t, &resolvers.Resolver{}, func(o *options) {
		o.freeQueries = false
		o.operations = []byte(`{"abc": "{ courses { id } }"}`)
	})
	saved := func(hash string) map[string]any {
		return map[string]any{"extensions": map[string]any{
			"persistedQuery": map[string]any{"version": 1, "sha256Hash": hash},
		}}
	}

	assert.Equal(t, "INTERNAL", api.post(t, saved("abc")).code(t), "it ran, and reached the stub")
	assert.Equal(t, "NOT_FOUND", api.post(t, saved("other")).code(t))
	assert.Equal(t, "NOT_FOUND", api.post(t, map[string]any{}).code(t))
	assert.Equal(t, "INVALID_INPUT", api.ask(t, `{ courses { id } }`, nil).code(t))

	both := saved("abc")
	both["query"] = `{ viewer { id } }`
	assert.Equal(t, "INVALID_INPUT", api.post(t, both).code(t))
}

func TestIntrospectionIsForDevelopersOnly(t *testing.T) {
	t.Parallel()

	const question = `{ __schema { types { name } } }`

	off := newFixture(t, &resolvers.Resolver{}, nil).ask(t, question, nil)
	assert.NotContains(t, off.body, "FeatureFlag")
	assert.NotEmpty(t, off.Errors)

	on := newFixture(t, &resolvers.Resolver{}, func(o *options) { o.introspection = true }).ask(t, question, nil)
	assert.Contains(t, on.body, "FeatureFlag")
	assert.Empty(t, on.Errors)
}

func TestLimitsOnSizeAndDepth(t *testing.T) {
	t.Parallel()

	shallow := newFixture(t, &resolvers.Resolver{}, func(o *options) { o.maxDepth = 3 })
	assert.Equal(t, "INTERNAL", shallow.ask(t, `{ viewer { can { openAdmin } } }`, nil).code(t))

	for _, query := range []string{
		`{ featureFlags { exceptions { person { id } } } }`,
		`{ featureFlags { ... on FeatureFlag { exceptions { ...who } } } }
		fragment who on FeatureFlagException { person { id } }`,
	} {
		assert.Equal(t, "INVALID_INPUT", shallow.ask(t, query, nil).code(t), query)
	}

	small := newFixture(t, &resolvers.Resolver{}, func(o *options) { o.maxComplexity = 3 })
	assert.Equal(t, "INVALID_INPUT", small.ask(t, `{ a: courses { id } b: courses { id } }`, nil).code(t))
}

func TestTheBuiltHandler(t *testing.T) {
	t.Parallel()

	made, err := NewHandler(Dependencies{
		Logger: slog.New(slog.DiscardHandler), Resolvers: &resolvers.Resolver{}, Features: flags{on: true},
	})
	require.NoError(t, err, "the embedded operations can be read")

	answer := fixture{handler: made}.ask(t, `{ courses { id } }`, nil)
	assert.Equal(t, devtools, answer.code(t) == "INTERNAL")

	_, err = NewHandler(Dependencies{})
	require.Error(t, err)
}
