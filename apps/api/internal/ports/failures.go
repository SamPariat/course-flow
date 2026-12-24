package ports

import "errors"

// What a store can answer besides its data. Adapters wrap these, and use cases look for them with errors.Is.
var (
	// ErrNotFound means there is no such row, or none that this person may see.
	ErrNotFound = errors.New("not found")
	// ErrConflict means the change breaks a rule about what may exist together, such as one account for each address.
	ErrConflict = errors.New("conflict")
	// ErrBusy means that there was no turn in time, and that nothing was done.
	ErrBusy = errors.New("busy")
)
