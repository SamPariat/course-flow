// cspell:words gqlgen gqlerror gqlparser vektah

// Package graphqlapi is the API's GraphQL adapter. The schema is contracts/graphql, and generated code follows it.
package graphqlapi

import (
	"context"
	_ "embed" // For the go:embed line.
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"

	"github.com/99designs/gqlgen/graphql/handler"
	"github.com/99designs/gqlgen/graphql/handler/extension"
	"github.com/99designs/gqlgen/graphql/handler/lru"
	"github.com/99designs/gqlgen/graphql/handler/transport"
	"github.com/vektah/gqlparser/v2/ast"

	"github.com/SamPariat/course-flow/apps/api/internal/adapters/inbound/graphqlapi/generated"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/feature"
)

// savedOperations is written by the website's generator: each operation's document under its SHA-256.
//
//go:embed operations.json
var savedOperations []byte

const (
	// The largest input is a syllabus text of 200,000 characters, which is 800,000 bytes when each takes four.
	maxBodyBytes     = 1 << 20
	maxDepth         = 8
	maxComplexity    = 300
	cachedOperations = 200
)

var errDependencies = errors.New("the GraphQL handler is missing a dependency")

// Features says whether a feature is on for the person asking.
type Features interface {
	IsOn(ctx context.Context, name feature.Name) (bool, error)
}

// Dependencies is everything the GraphQL adapter needs.
type Dependencies struct {
	Logger    *slog.Logger
	Resolvers generated.ResolverRoot
	Features  Features
}

// options is what differs between a build and another, or a test.
type options struct {
	operations    []byte
	freeQueries   bool
	introspection bool
	maxDepth      int
	maxComplexity int
}

// NewHandler returns the handler of POST /api/graphql. It expects the caller to be known already: signing in is checked
// before it is reached.
func NewHandler(deps Dependencies) (http.Handler, error) {
	return build(deps, options{
		operations:    savedOperations,
		freeQueries:   devtools,
		introspection: devtools,
		maxDepth:      maxDepth,
		maxComplexity: maxComplexity,
	})
}

func build(deps Dependencies, settings options) (http.Handler, error) {
	if deps.Logger == nil || deps.Resolvers == nil || deps.Features == nil {
		return nil, errDependencies
	}

	var saved map[string]string
	if err := json.Unmarshal(settings.operations, &saved); err != nil {
		return nil, fmt.Errorf("read the saved operations: %w", err)
	}

	directives := &directives{features: deps.Features}
	server := handler.New(generated.NewExecutableSchema(generated.Config{ //nolint:exhaustruct_v5 // Set below.
		Resolvers:  deps.Resolvers,
		Complexity: costs(),
		Directives: generated.DirectiveRoot{
			Constraint: directives.constraint,
			Feature:    directives.feature,
		},
	}))

	presenter := &presenter{logger: deps.Logger}
	server.SetErrorPresenter(presenter.present)
	server.SetRecoverFunc(presenter.recoverPanic)
	server.SetDisableSuggestion(true)
	server.SetQueryCache(lru.New[*ast.QueryDocument](cachedOperations))
	server.AddTransport(transport.POST{}) //nolint:exhaustruct_v5 // The defaults are right.
	server.Use(&operations{saved: saved, freeQueries: settings.freeQueries})
	server.Use(&depthLimit{most: settings.maxDepth})
	server.Use(extension.FixedComplexityLimit(settings.maxComplexity))
	server.AroundRootFields(make(turns, readingsAtOnce).take)

	if settings.introspection {
		server.Use(extension.Introspection{})
	}

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		r.Body = http.MaxBytesReader(w, r.Body, maxBodyBytes)
		server.ServeHTTP(&alwaysOK{ResponseWriter: w}, r.WithContext(withAnswers(r.Context())))
	}), nil
}

// alwaysOK answers 200 where gqlgen would answer 422: the codes in the body say what was wrong.
type alwaysOK struct{ http.ResponseWriter }

// WriteHeader implements http.ResponseWriter.
func (a *alwaysOK) WriteHeader(status int) {
	if status == http.StatusUnprocessableEntity {
		status = http.StatusOK
	}

	a.ResponseWriter.WriteHeader(status)
}
