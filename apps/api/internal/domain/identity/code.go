package identity

import "strings"

// A device code is shown in two halves, such as ABCD-EFGH.
const (
	deviceCodeLength = 8
	deviceCodeHalf   = deviceCodeLength / 2
)

// ReadDeviceCode turns what somebody typed into the form that was hashed: dashes, spaces and case do not matter. It is
// false when what is left cannot be a code.
func ReadDeviceCode(typed string) (Secret, bool) {
	plain := strings.ToUpper(strings.NewReplacer("-", "", " ", "").Replace(typed))
	if len(plain) != deviceCodeLength {
		return NewSecret(""), false
	}

	return NewSecret(plain), true
}

// ShowDeviceCode adds the dash that makes a code easier to copy.
func ShowDeviceCode(code Secret) Secret {
	plain := code.Reveal()
	if len(plain) != deviceCodeLength {
		return code
	}

	return NewSecret(plain[:deviceCodeHalf] + "-" + plain[deviceCodeHalf:])
}
