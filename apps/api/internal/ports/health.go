// Package ports holds the interfaces through which use cases reach the outside world.
package ports

import "context"

// HealthProbe reports whether something the API depends on is working.
type HealthProbe interface {
	// Name is how the dependency appears in the readiness answer.
	Name() string
	// Check returns an error when the dependency cannot be used.
	Check(ctx context.Context) error
}
