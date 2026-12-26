// cspell:words gqlgen gqlparser vektah

package graphqlapi

import (
	"encoding/json"
	"testing"

	"github.com/99designs/gqlgen/complexity"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"github.com/vektah/gqlparser/v2"
	"github.com/vektah/gqlparser/v2/validator/rules"

	"github.com/SamPariat/course-flow/apps/api/internal/adapters/inbound/graphqlapi/generated"
)

// A screen that asked for more than the limits would only fail once it was built.
func TestEveryOperationOfTheWebsiteFitsTheLimits(t *testing.T) {
	t.Parallel()

	var saved map[string]string

	require.NoError(t, json.Unmarshal(savedOperations, &saved))
	require.NotEmpty(t, saved)

	schema := generated.NewExecutableSchema(generated.Config{Complexity: costs()})

	for _, document := range saved {
		parsed, errs := gqlparser.LoadQueryWithRules(schema.Schema(), document, rules.NewDefaultRules())
		require.Empty(t, errs, document)
		require.NotNil(t, parsed, document)
		require.Len(t, parsed.Operations, 1, document)

		operation := parsed.Operations[0]
		assert.LessOrEqual(t, complexity.Calculate(t.Context(), schema, operation, map[string]any{}), maxComplexity,
			operation.Name)
		assert.LessOrEqual(t, depthOf(operation.SelectionSet), maxDepth, operation.Name)
	}
}
