package fakes

import (
	"context"
	"uuid"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// Fault makes a store method answer an error once, as a real database does when two people are at work at once.
type Fault struct {
	Err error
	// Meanwhile shows what the other one committed. It stays, whatever becomes of this transaction.
	Meanwhile func(*State)
}

// Database is both databases over one State.
type Database struct {
	State State
	// Fail makes every transaction fail before it starts.
	Fail error
	// Transactions counts those that were started.
	Transactions int
	// Faults are keyed by the name of the store method, such as "UseInvite".
	Faults    map[string]Fault
	open      bool
	meanwhile []func(*State)
	// Calls are the writes to do with joining, in the order they were made, also those that were rolled back.
	Calls []string
}

// NewDatabase returns an empty database.
func NewDatabase() *Database {
	return &Database{
		State:        newState(),
		Fail:         nil,
		Transactions: 0,
		Faults:       map[string]Fault{},
		open:         false,
		meanwhile:    nil,
		Calls:        nil,
	}
}

// InTransaction reports whether work is running now.
func (d *Database) InTransaction() bool { return d.open }

// As implements ports.AppDatabase.
func (d *Database) As(
	ctx context.Context, viewer access.Viewer, work func(context.Context, ports.AppStore) error,
) error {
	return d.transaction(func() error {
		return work(ctx, &store{database: d, actor: viewer.ID, session: viewer.SessionID, held: map[uuid.UUID]bool{}})
	})
}

// Run implements ports.AuthDatabase.
func (d *Database) Run(ctx context.Context, work func(context.Context, ports.AuthStore) error) error {
	return d.transaction(func() error {
		return work(ctx, &store{database: d, actor: [16]byte{}, session: [16]byte{}, held: map[uuid.UUID]bool{}})
	})
}

func (d *Database) transaction(work func() error) error {
	if d.Fail != nil {
		return d.Fail
	}

	before := d.State.clone()
	d.Transactions++
	d.open = true

	defer func() { d.open = false }()

	err := work()
	if err != nil {
		d.State = before
	}

	for _, commit := range d.meanwhile {
		commit(&d.State)
	}

	d.meanwhile = nil

	return err
}
