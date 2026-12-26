// Package check holds the input rules that more than one use case applies.
package check

import (
	"strings"
	"unicode/utf8"

	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
)

// Name checks what a person is called, and returns it trimmed.
func Name(field, text string) (string, []refusal.Field) {
	name, ok := identity.CleanDisplayName(text)
	if ok {
		return name, nil
	}

	rule := refusal.RuleFormat

	switch trimmed := strings.TrimSpace(text); {
	case trimmed == "":
		rule = refusal.RuleRequired
	case utf8.RuneCountInString(trimmed) > identity.LongestDisplayName:
		rule = refusal.RuleTooLong
	default:
	}

	return "", []refusal.Field{{Field: field, Rule: rule}}
}

// TimeZone checks an IANA name.
func TimeZone(field, zone string) []refusal.Field {
	if identity.IsTimeZone(zone) {
		return nil
	}

	return []refusal.Field{{Field: field, Rule: refusal.RuleTimeZone}}
}

// longestTyped bounds a password that is only compared. It is far past the longest one that can be set: what is only
// compared is not held to the rules for new ones.
const longestTyped = 4 * identity.LongestPassword

// Password checks a password that will only be compared. The rules for new ones do not apply to it.
func Password(field string, password identity.Secret) []refusal.Field {
	switch length := utf8.RuneCountInString(password.Reveal()); {
	case length == 0:
		return []refusal.Field{{Field: field, Rule: refusal.RuleRequired}}
	case length > longestTyped:
		return []refusal.Field{{Field: field, Rule: refusal.RuleTooLong}}
	default:
		return nil
	}
}

// NewPassword checks a password that is about to be set, for the person with this address.
func NewPassword(field string, password identity.Secret, email identity.Email) []refusal.Field {
	var rule string

	switch identity.CheckNewPassword(password, email) {
	case identity.PasswordFine:
		return nil
	case identity.PasswordShort:
		rule = refusal.RuleTooFew
		if password.Reveal() == "" {
			rule = refusal.RuleRequired
		}
	case identity.PasswordLong:
		rule = refusal.RuleTooLong
	case identity.PasswordCommon:
		rule = refusal.RuleCommon
	case identity.PasswordOwnAddress:
		rule = refusal.RuleOwnAddress
	default:
		rule = refusal.RuleUnknown
	}

	return []refusal.Field{{Field: field, Rule: rule}}
}

// Email reads an address that somebody typed. The address is empty when it is refused.
func Email(field, text string) (identity.Email, []refusal.Field) {
	email, err := identity.ParseEmail(text)

	switch {
	case err == nil:
		return email, nil
	case strings.TrimSpace(text) == "":
		return email, []refusal.Field{{Field: field, Rule: refusal.RuleRequired}}
	default:
		return email, []refusal.Field{{Field: field, Rule: refusal.RuleEmail}}
	}
}

// Range checks a number.
func Range(field string, value, least, most int) []refusal.Field {
	switch {
	case value < least:
		return []refusal.Field{{Field: field, Rule: refusal.RuleTooFew}}
	case value > most:
		return []refusal.Field{{Field: field, Rule: refusal.RuleTooLong}}
	default:
		return nil
	}
}

// Title checks a name or short code that others will read, and returns it trimmed. The rules are those of people's
// names, with its own length.
func Title(field, text string, longest int) (string, []refusal.Field) {
	title := strings.TrimSpace(text)

	var rule string

	switch {
	case title == "":
		rule = refusal.RuleRequired
	case utf8.RuneCountInString(title) > longest:
		rule = refusal.RuleTooLong
	case !identity.IsWritten(title):
		rule = refusal.RuleFormat
	default:
		return title, nil
	}

	return "", []refusal.Field{{Field: field, Rule: rule}}
}

// Colour checks a colour such as #e76624.
func Colour(field, text string) []refusal.Field {
	const digits = 6

	rest, hashed := strings.CutPrefix(text, "#")
	if hashed && len(rest) == digits && strings.Trim(rest, "0123456789abcdefABCDEF") == "" {
		return nil
	}

	rule := refusal.RuleFormat
	if text == "" {
		rule = refusal.RuleRequired
	}

	return []refusal.Field{{Field: field, Rule: rule}}
}
