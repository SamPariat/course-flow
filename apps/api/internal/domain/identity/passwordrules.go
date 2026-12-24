// cspell:words hgfedcba

package identity

import (
	_ "embed" // For the list of common passwords.
	"strings"
	"unicode"
	"unicode/utf8"
)

// commonPasswords is a list written by hand, one password on each line. Lines that start with # are remarks.
//
//go:embed common_passwords.txt
var commonPasswords string

// PasswordFault says why a new password will not do.
type PasswordFault int

// The faults.
const (
	PasswordFine PasswordFault = iota
	PasswordShort
	PasswordLong
	// PasswordCommon is one of those that are tried first.
	PasswordCommon
	// PasswordOwnAddress is the person's e-mail address, or the part before the @.
	PasswordOwnAddress
)

// CheckNewPassword applies the rules to a password that is about to be set, for the person with this address. An empty
// address is not compared. Nothing is cut off or trimmed. The password is in NFC by now, so the characters counted
// here are the final ones.
func CheckNewPassword(password Secret, email Email) PasswordFault {
	text := password.Reveal()

	switch length := utf8.RuneCountInString(text); {
	case length < ShortestPassword:
		return PasswordShort
	case length > LongestPassword:
		return PasswordLong
	case isOwnAddress(text, email):
		return PasswordOwnAddress
	case isRepeated(text) || isRun(text) || isListed(text):
		return PasswordCommon
	default:
		return PasswordFine
	}
}

func isOwnAddress(text string, email Email) bool {
	address := email.Reveal()
	local, _, _ := strings.Cut(address, "@")

	return address != "" && (strings.EqualFold(text, address) || strings.EqualFold(text, local))
}

// isRepeated is true for one character written again and again.
func isRepeated(text string) bool {
	runes := []rune(strings.ToLower(text))

	for _, r := range runes {
		if r != runes[0] {
			return false
		}
	}

	return true
}

// isRun is true for letters or digits that count up or down by one, such as 12345678 or hgfedcba.
func isRun(text string) bool {
	runes := []rune(strings.ToLower(text))
	// One character is no run.
	if len(runes) <= 1 {
		return false
	}

	step := runes[1] - runes[0]
	if step != 1 && step != -1 {
		return false
	}

	for i, r := range runes {
		if !unicode.IsLetter(r) && !unicode.IsDigit(r) || i > 0 && r-runes[i-1] != step {
			return false
		}
	}

	return true
}

func isListed(text string) bool {
	for line := range strings.Lines(commonPasswords) {
		common := strings.TrimRight(line, "\r\n")
		if common != "" && !strings.HasPrefix(common, "#") && strings.EqualFold(common, text) {
			return true
		}
	}

	return false
}
