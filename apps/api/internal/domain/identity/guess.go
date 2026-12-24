package identity

// GuessedCode is a kind of secret that is short enough to guess, and what its tries are counted for. Each kind has
// tries of its own.
type GuessedCode string

// The kinds of codes.
const (
	DeviceCodeGuess GuessedCode = "device"
	OwnerCodeGuess  GuessedCode = "owner"
	// PasswordPairGuess counts for one e-mail address from one caller.
	PasswordPairGuess GuessedCode = "password_pair"
	// PasswordAccountGuess counts for one e-mail address from everywhere.
	PasswordAccountGuess GuessedCode = "password_account"
	// PasswordCallerGuess counts for one caller over all e-mail addresses.
	PasswordCallerGuess GuessedCode = "password_caller"
)

// How many wrong ones of each kind may be sent within the time that they are counted for.
const (
	deviceCodeTries = 20
	ownerCodeTries  = 5

	passwordPairTries    = 10
	passwordAccountTries = 50
	passwordCallerTries  = 100
)

// Tries is how many wrong ones of this kind are allowed. An unknown kind has none.
func (c GuessedCode) Tries() int {
	switch c {
	case DeviceCodeGuess:
		return deviceCodeTries
	case OwnerCodeGuess:
		return ownerCodeTries
	case PasswordPairGuess:
		return passwordPairTries
	case PasswordAccountGuess:
		return passwordAccountTries
	case PasswordCallerGuess:
		return passwordCallerTries
	default:
		return 0
	}
}
