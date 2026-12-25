// cspell:words gqlgen

package graphqlapi

import (
	"context"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"

	"github.com/SamPariat/course-flow/apps/api/internal/adapters/inbound/graphqlapi/generated"
	"github.com/SamPariat/course-flow/apps/api/internal/adapters/inbound/graphqlapi/model"
	"github.com/SamPariat/course-flow/apps/api/internal/adapters/inbound/graphqlapi/resolvers"
)

// counted is a preview that takes a while, and notes how many run at once.
type counted struct {
	resolvers.Resolver

	running, most, done *atomic.Int32
}

//nolint:gocritic // gqlgen asks for the value.
func (c counted) Query() generated.QueryResolver {
	return countedQuery{QueryResolver: c.Resolver.Query(), counted: c}
}

type countedQuery struct {
	generated.QueryResolver

	counted counted
}

//nolint:gocritic // gqlgen asks for the value.
func (q countedQuery) PreviewSyllabus(
	context.Context, string, string, model.SyllabusMode,
) (*model.SyllabusDraft, error) {
	now := q.counted.running.Add(1)
	for {
		most := q.counted.most.Load()
		if now <= most || q.counted.most.CompareAndSwap(most, now) {
			break
		}
	}

	time.Sleep(20 * time.Millisecond)
	q.counted.running.Add(-1)
	q.counted.done.Add(1)

	return &model.SyllabusDraft{Mode: model.SyllabusModeLines}, nil
}

// Reading a long text takes memory, and the server has little: only a few are read at once, and the others wait.
func TestOnlyAFewSyllabusTextsAreReadAtOnce(t *testing.T) {
	t.Parallel()

	stub := counted{running: new(atomic.Int32), most: new(atomic.Int32), done: new(atomic.Int32)}
	served := newFixture(t, &stub, nil)

	var all sync.WaitGroup
	for range 12 {
		all.Go(func() {
			got := served.ask(t, `{ previewSyllabus(subjectId: "os", text: "a") { mode } }`, nil)
			assert.Empty(t, got.Errors, got.body)
		})
	}

	all.Wait()
	assert.Equal(t, int32(12), stub.done.Load())
	assert.LessOrEqual(t, stub.most.Load(), int32(readingsAtOnce))
}
