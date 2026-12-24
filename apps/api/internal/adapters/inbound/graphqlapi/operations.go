// cspell:words gqlgen gqlerror gqlparser vektah

package graphqlapi

import (
	"context"

	"github.com/99designs/gqlgen/graphql"
	"github.com/vektah/gqlparser/v2/ast"
	"github.com/vektah/gqlparser/v2/gqlerror"

	"github.com/SamPariat/course-flow/apps/api/internal/adapters/inbound/graphqlapi/fault"
)

// refused is a refusal made before any field runs.
func refused(code string) *gqlerror.Error {
	return &gqlerror.Error{Err: coded(code), Message: code} //nolint:exhaustruct_v5 // The presenter adds more.
}

// operations runs only what the website was built with, so nobody can ask the database for something of their own.
type operations struct {
	saved       map[string]string
	freeQueries bool
}

// ExtensionName implements graphql.HandlerExtension.
func (*operations) ExtensionName() string { return "SavedOperations" }

// Validate implements graphql.HandlerExtension.
func (*operations) Validate(graphql.ExecutableSchema) error { return nil }

// MutateOperationParameters implements graphql.OperationParameterMutator.
func (o *operations) MutateOperationParameters(_ context.Context, params *graphql.RawParams) *gqlerror.Error {
	if params.Query != "" {
		if o.freeQueries {
			return nil
		}

		return refused(fault.CodeInvalidInput)
	}

	document, found := o.saved[hashIn(params.Extensions)]
	if !found {
		return refused(fault.CodeNotFound)
	}

	params.Query = document

	return nil
}

// hashIn reads which saved operation is asked for, or nothing.
func hashIn(extensions map[string]any) string {
	persisted, isObject := extensions["persistedQuery"].(map[string]any)
	if !isObject {
		return ""
	}

	hash, isText := persisted["sha256Hash"].(string)
	if !isText {
		return ""
	}

	return hash
}

// depthLimit refuses an operation that nests further than any screen needs.
type depthLimit struct{ most int }

// ExtensionName implements graphql.HandlerExtension.
func (*depthLimit) ExtensionName() string { return "DepthLimit" }

// Validate implements graphql.HandlerExtension.
func (*depthLimit) Validate(graphql.ExecutableSchema) error { return nil }

// MutateOperationContext implements graphql.OperationContextMutator.
func (d *depthLimit) MutateOperationContext(_ context.Context, operation *graphql.OperationContext) *gqlerror.Error {
	if depthOf(operation.Operation.SelectionSet) > d.most {
		return refused(fault.CodeInvalidInput)
	}

	return nil
}

// depthOf counts fields inside fields. Introspection nests deeply by nature, and is only on for developers.
// Fragments cannot go round in a circle here: validation has refused that already.
func depthOf(selections ast.SelectionSet) int {
	deepest := 0

	for _, selection := range selections {
		depth := 0

		switch chosen := selection.(type) {
		case *ast.Field:
			if chosen.Name != "__schema" && chosen.Name != "__type" {
				depth = 1 + depthOf(chosen.SelectionSet)
			}
		case *ast.InlineFragment:
			depth = depthOf(chosen.SelectionSet)
		case *ast.FragmentSpread:
			depth = depthOf(chosen.Definition.SelectionSet)
		default: // There are no other kinds of selection.
		}

		deepest = max(deepest, depth)
	}

	return deepest
}
