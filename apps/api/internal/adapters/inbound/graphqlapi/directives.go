// cspell:words gqlgen gqlerror gqlparser vektah HTTPSURL

package graphqlapi

import (
	"context"
	"encoding/hex"
	"fmt"
	"net/netip"
	"net/url"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/99designs/gqlgen/graphql"
	"github.com/vektah/gqlparser/v2/ast"

	"github.com/SamPariat/course-flow/apps/api/internal/adapters/inbound/graphqlapi/fault"
	"github.com/SamPariat/course-flow/apps/api/internal/adapters/inbound/graphqlapi/model"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/feature"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
)

type directives struct{ features Features }

// feature refuses a field while its flag is off for the person asking.
func (d *directives) feature(
	ctx context.Context,
	_ any,
	next graphql.Resolver,
	flag model.FeatureName,
) (any, error) {
	// The schema writes AI_GRADING where the domain writes ai_grading.
	on, err := d.features.IsOn(ctx, feature.Name(strings.ToLower(string(flag))))
	if err != nil {
		return nil, fmt.Errorf("check the flag: %w", err)
	}

	if !on {
		return nil, coded(fault.CodeFeatureOff)
	}

	return next(ctx)
}

// limits are the arguments of @constraint.
type limits struct {
	minLength, maxLength, min, max *int
	format                         *model.ConstraintFormat
}

// constraint is the one validator of inputs. It names the field and the rule it broke, never the value.
func (*directives) constraint(
	ctx context.Context,
	_ any,
	next graphql.Resolver,
	minLength, maxLength, least, most *int,
	format *model.ConstraintFormat,
) (any, error) {
	value, err := next(ctx)
	if err != nil {
		return nil, err
	}

	rules := limits{minLength: minLength, maxLength: maxLength, min: least, max: most, format: format}

	var broken string

	switch typed := value.(type) {
	case string:
		broken = rules.text(typed)
	case *string:
		if typed != nil {
			broken = rules.text(*typed)
		}
	case int:
		broken = rules.number(typed)
	case *int:
		if typed != nil {
			broken = rules.number(*typed)
		}
	default:
		// A rule that cannot be applied must not pass quietly.
		return nil, coded(fault.CodeInternal)
	}

	if broken != "" {
		return nil, &fault.Error{
			Code:   fault.CodeInvalidInput,
			Fields: []fault.Field{{Field: argumentPath(ctx), Rule: broken}},
		}
	}

	return value, nil
}

func (l limits) text(value string) string {
	length := utf8.RuneCountInString(value)

	switch {
	case l.minLength != nil && length < *l.minLength:
		return "min"
	case l.maxLength != nil && length > *l.maxLength:
		return "max"
	case l.format != nil:
		return brokenFormat(*l.format, value)
	default:
		return ""
	}
}

// notInFormat is the rule of a text that is not what its format says.
const notInFormat = "format"

// brokenFormat names the format a text is not in.
func brokenFormat(format model.ConstraintFormat, value string) string {
	switch format {
	case model.ConstraintFormatEmail:
		if _, err := identity.ParseEmail(value); err != nil {
			return "email"
		}
	case model.ConstraintFormatTimeZone:
		// "" and "Local" load, but mean the server's own zone.
		if _, err := time.LoadLocation(value); err != nil || value == "" || value == "Local" {
			return "timezone"
		}
	case model.ConstraintFormatColour:
		if !isColour(value) {
			return notInFormat
		}
	case model.ConstraintFormatHTTPSURL:
		if !isHTTPSURL(value) {
			return notInFormat
		}
	default:
		return notInFormat
	}

	return ""
}

// isColour is true for six digits after a #.
func isColour(value string) bool {
	digits, hash := strings.CutPrefix(value, "#")
	decoded, err := hex.DecodeString(digits)

	return hash && err == nil && len(decoded) == 3
}

// isHTTPSURL is true for an https address with a host and without a name or password, in printable ASCII. A backslash
// is refused too: browsers read it as a slash, and so find another host in it than Go does.
func isHTTPSURL(value string) bool {
	unprintable := func(letter rune) bool { return letter <= ' ' || letter > '~' || letter == '\\' }
	if !strings.HasPrefix(value, "https://") || strings.ContainsFunc(value, unprintable) {
		return false
	}

	address, err := url.Parse(value)
	if err != nil {
		return false
	}

	return address.User == nil && isHost(address)
}

// isHost is true for a name in letters, digits, dots, hyphens and underscores, or an IPv6 address in brackets.
func isHost(address *url.URL) bool {
	name := address.Hostname()

	if strings.HasPrefix(address.Host, "[") {
		parsed, err := netip.ParseAddr(name)

		return err == nil && parsed.Is6() && parsed.Zone() == ""
	}

	const inNames = "abcdefghijklmnopqrstuvwxyz0123456789.-_"

	return name != "" && !strings.ContainsFunc(strings.ToLower(name), func(letter rune) bool {
		return !strings.ContainsRune(inNames, letter)
	})
}

func (l limits) number(value int) string {
	switch {
	case l.min != nil && value < *l.min:
		return "min"
	case l.max != nil && value > *l.max:
		return "max"
	default:
		return ""
	}
}

// argumentPath is where the value sits among the field's arguments, such as "people[0].email".
func argumentPath(ctx context.Context) string {
	path := graphql.GetPath(ctx)
	if field := graphql.GetFieldContext(ctx); field != nil {
		path = path[min(len(field.Path()), len(path)):]
	}

	text := ""

	for _, element := range path {
		switch part := element.(type) {
		case ast.PathIndex:
			text += "[" + strconv.Itoa(int(part)) + "]"
		case ast.PathName:
			if text != "" {
				text += "."
			}

			text += string(part)
		default: // There are no other kinds of element.
		}
	}

	return text
}
