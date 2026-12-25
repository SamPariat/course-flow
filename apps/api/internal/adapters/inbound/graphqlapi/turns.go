// cspell:words gqlgen

package graphqlapi

import (
	"context"

	"github.com/99designs/gqlgen/graphql"

	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
)

// Reading a syllabus text of 200,000 characters takes tens of megabytes for a moment. The server has 512, so only a
// few are read at once, and the others wait their turn.
const readingsAtOnce = 2

type turns chan struct{}

// take runs a field that reads a syllabus text when there is room for it.
func (t turns) take(ctx context.Context, next graphql.RootResolver) graphql.Marshaler {
	switch graphql.GetRootFieldContext(ctx).Field.Name {
	case "previewSyllabus", "importSyllabus":
	default:
		return next(ctx)
	}

	select {
	case t <- struct{}{}:
		defer func() { <-t }()

		return next(ctx)
	case <-ctx.Done():
		graphql.AddError(ctx, refusal.ErrTooManyRequests)

		return graphql.Null
	}
}
