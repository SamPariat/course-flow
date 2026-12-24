// cspell:words gqlgen gqlerror gqlparser vektah

package graphqlapi

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"runtime/debug"

	"github.com/99designs/gqlgen/graphql"
	"github.com/vektah/gqlparser/v2/gqlerror"

	"github.com/SamPariat/course-flow/apps/api/internal/adapters/inbound/graphqlapi/fault"
	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
	"github.com/SamPariat/course-flow/apps/api/internal/platform/logging"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// presenter turns every error into a code. Nothing an error says reaches the caller.
type presenter struct{ logger *slog.Logger }

func (p *presenter) present(ctx context.Context, err error) *gqlerror.Error {
	shown := &gqlerror.Error{Path: graphql.GetPath(ctx)} //nolint:exhaustruct_v5 // Only these are shown.

	original, isGraphQL := errors.AsType[*gqlerror.Error](err)
	if isGraphQL && original.Path != nil {
		shown.Path = original.Path
	}

	// Nobody is left to read the answer, and nothing of ours failed.
	if logging.CallerLeft(ctx, err) {
		shown.Message, shown.Extensions = fault.CodeInternal, map[string]any{"code": fault.CodeInternal}

		return shown
	}

	p.logCause(ctx, err)

	found := faultFor(err, isGraphQL && original.Err == nil)
	if found.Code == fault.CodeInternal {
		// Our own errors say what was being done and never with what.
		p.logger.LogAttrs(ctx, slog.LevelError, "graphql field failed",
			slog.Any(logging.KeyError, err), slog.String("path", shown.Path.String()))
	}

	if scope, inRequest := logging.ScopeFrom(ctx); inRequest {
		scope.SetErrorCode(found.Code)
	}

	shown.Message = found.Code
	shown.Extensions = map[string]any{"code": found.Code}

	if len(found.Fields) > 0 {
		shown.Extensions["fields"] = found.Fields
	}

	return shown
}

// ofRefusal is what a use case said no with: its code, and the fields when it was about the input.
func ofRefusal(code refusal.Error, err error) *fault.Error {
	found := coded(string(code))

	if input, ok := errors.AsType[refusal.InputError](err); ok {
		for _, field := range input.Fields {
			found.Fields = append(found.Fields, fault.Field{Field: field.Field, Rule: field.Rule})
		}
	}

	return found
}

// logCause keeps why a permission could not be checked, which the caller is not told.
func (p *presenter) logCause(ctx context.Context, err error) {
	because, ok := errors.AsType[refusal.BecauseError](err)
	if ok && because.Refused == refusal.ErrNotAllowed {
		p.logger.LogAttrs(ctx, slog.LevelWarn, "refused", slog.Any(logging.KeyError, because.Cause))
	}
}

// coded is an error with a code and nothing else.
func coded(code string) *fault.Error {
	return &fault.Error{Code: code, Fields: nil}
}

// faultFor picks the code. fromGraphQL is true for what gqlgen itself says about a request it cannot read or run.
func faultFor(err error, fromGraphQL bool) *fault.Error {
	if own, ok := errors.AsType[*fault.Error](err); ok {
		return own
	}

	if code, refused := refusal.CodeOf(err); refused {
		return ofRefusal(code, err)
	}

	switch {
	case errors.Is(err, ports.ErrNotFound):
		return coded(fault.CodeNotFound)
	case errors.Is(err, ports.ErrConflict):
		return coded(fault.CodeConflict)
	case fromGraphQL:
		return coded(fault.CodeInvalidInput)
	default:
		return coded(fault.CodeInternal)
	}
}

func (p *presenter) recoverPanic(ctx context.Context, reason any) error {
	// The type says what went wrong. The value itself could quote someone's data.
	p.logger.LogAttrs(ctx, slog.LevelError, "panic",
		slog.String("panic_type", fmt.Sprintf("%T", reason)),
		slog.String(logging.KeyStack, string(debug.Stack())))

	return coded(fault.CodeInternal)
}
