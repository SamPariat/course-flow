package graphqlapi

import (
	"context"
	"fmt"
	"sync"

	"github.com/SamPariat/course-flow/apps/api/internal/app/features"
	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/feature"
	"github.com/SamPariat/course-flow/apps/api/internal/platform/requester"
)

type answersKey struct{}

// answers remembers what was asked about features during one request.
type answers struct {
	mu    sync.Mutex
	known map[feature.Name]bool
}

func withAnswers(ctx context.Context) context.Context {
	return context.WithValue(ctx, answersKey{}, &answers{mu: sync.Mutex{}, known: map[feature.Name]bool{}})
}

// FlagFeatures implements Features with the IsFeatureOn use case, which it asks once for each feature of a request.
type FlagFeatures struct {
	isOn *features.IsFeatureOn
}

// NewFeatures returns the features of the person asking.
func NewFeatures(isOn *features.IsFeatureOn) *FlagFeatures {
	return &FlagFeatures{isOn: isOn}
}

// IsOn implements Features.
func (f *FlagFeatures) IsOn(ctx context.Context, name feature.Name) (bool, error) {
	viewer, found := requester.From(ctx)
	if !found {
		return false, refusal.ErrSignedOut
	}

	remembered, keeps := ctx.Value(answersKey{}).(*answers)
	if keeps {
		remembered.mu.Lock()
		defer remembered.mu.Unlock()

		if on, asked := remembered.known[name]; asked {
			return on, nil
		}
	}

	on, err := f.isOn.Execute(ctx, features.IsFeatureOnInput{Viewer: viewer, Name: name})
	if err != nil {
		return false, fmt.Errorf("ask about the feature: %w", err)
	}

	if keeps {
		remembered.known[name] = on
	}

	return on, nil
}
