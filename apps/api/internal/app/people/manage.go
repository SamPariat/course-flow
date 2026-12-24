package people

import (
	"context"
	"fmt"
	"uuid"

	"github.com/SamPariat/course-flow/apps/api/internal/app/guard"
	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// manager is what the owner's changes to one account share.
type manager struct {
	app        ports.AppDatabase
	authorizer ports.Authorizer
}

// act runs one change to somebody else's account and audits it, in one transaction.
//
// The owner cannot do any of these to themselves: that is how there would come to be no owner. Their own account is
// managed in the settings.
func (m manager) act(
	ctx context.Context, viewer access.Viewer, target uuid.UUID, action string,
	work func(context.Context, ports.AppStore) error,
) error {
	if err := guard.Require(ctx, m.authorizer, viewer, access.ActionManagePeople, access.App{}); err != nil {
		return fmt.Errorf("check permission: %w", err)
	}

	if target == viewer.ID {
		return refusal.ErrConflict
	}

	err := m.app.As(ctx, viewer, func(ctx context.Context, store ports.AppStore) error {
		if _, err := store.FindPerson(ctx, target); err != nil {
			return fmt.Errorf("find person: %w", err)
		}

		if err := work(ctx, store); err != nil {
			return err
		}

		entry := ports.AuditEntry{Action: action, Target: target.String(), Details: map[string]string{}}

		return store.AddAudit(ctx, entry)
	})
	if err != nil {
		return fmt.Errorf("change account: %w", guard.Store(err))
	}

	return nil
}

// SetPersonStatusInput suspends or restores somebody.
type SetPersonStatusInput struct {
	Viewer   access.Viewer
	PersonID uuid.UUID
	Status   identity.Status
}

// SetPersonStatus suspends an account, which keeps its data, or restores it.
type SetPersonStatus struct {
	manager manager
}

// NewSetPersonStatus returns the use case.
func NewSetPersonStatus(app ports.AppDatabase, authorizer ports.Authorizer) *SetPersonStatus {
	return &SetPersonStatus{manager: manager{app: app, authorizer: authorizer}}
}

// Execute saves the status. Suspending signs the person out everywhere.
func (u *SetPersonStatus) Execute(ctx context.Context, in *SetPersonStatusInput) (identity.Person, error) {
	var action string

	switch in.Status {
	case identity.StatusSuspended:
		action = "person.suspend"
	case identity.StatusActive:
		action = "person.restore"
	default:
		return identity.Person{}, refusal.InputError{
			Fields: []refusal.Field{{Field: "status", Rule: refusal.RuleUnknown}},
		}
	}

	var person identity.Person

	err := u.manager.act(ctx, in.Viewer, in.PersonID, action, func(ctx context.Context, store ports.AppStore) error {
		if err := store.SetStatus(ctx, in.PersonID, in.Status); err != nil {
			return fmt.Errorf("set status: %w", err)
		}

		if in.Status == identity.StatusSuspended {
			if err := store.EndSessions(ctx, in.PersonID); err != nil {
				return fmt.Errorf("end sessions: %w", err)
			}
		}

		var failed error

		if person, failed = store.FindPerson(ctx, in.PersonID); failed != nil {
			return fmt.Errorf("find person: %w", failed)
		}

		return nil
	})
	if err != nil {
		return identity.Person{}, fmt.Errorf("set person status: %w", err)
	}

	return person, nil
}

// SignOutPersonInput says whom to sign out.
type SignOutPersonInput struct {
	Viewer   access.Viewer
	PersonID uuid.UUID
}

// SignOutPerson ends every session of somebody.
type SignOutPerson struct {
	manager manager
}

// NewSignOutPerson returns the use case.
func NewSignOutPerson(app ports.AppDatabase, authorizer ports.Authorizer) *SignOutPerson {
	return &SignOutPerson{manager: manager{app: app, authorizer: authorizer}}
}

// Execute signs them out everywhere and returns them.
func (u *SignOutPerson) Execute(ctx context.Context, in SignOutPersonInput) (identity.Person, error) {
	var person identity.Person

	err := u.manager.act(ctx, in.Viewer, in.PersonID, "person.sign_out",
		func(ctx context.Context, store ports.AppStore) error {
			if err := store.EndSessions(ctx, in.PersonID); err != nil {
				return fmt.Errorf("end sessions: %w", err)
			}

			var failed error

			if person, failed = store.FindPerson(ctx, in.PersonID); failed != nil {
				return fmt.Errorf("find person: %w", failed)
			}

			return nil
		})
	if err != nil {
		return identity.Person{}, fmt.Errorf("sign out person: %w", err)
	}

	return person, nil
}

// RemovePersonInput says whom to delete.
type RemovePersonInput struct {
	Viewer   access.Viewer
	PersonID uuid.UUID
}

// RemovePerson deletes an account with all its data.
type RemovePerson struct {
	manager manager
}

// NewRemovePerson returns the use case.
func NewRemovePerson(app ports.AppDatabase, authorizer ports.Authorizer) *RemovePerson {
	return &RemovePerson{manager: manager{app: app, authorizer: authorizer}}
}

// Execute deletes the account for good and returns its id.
func (u *RemovePerson) Execute(ctx context.Context, in RemovePersonInput) (uuid.UUID, error) {
	err := u.manager.act(ctx, in.Viewer, in.PersonID, "person.remove",
		func(ctx context.Context, store ports.AppStore) error {
			return store.RemovePerson(ctx, in.PersonID)
		})
	if err != nil {
		return uuid.Nil(), fmt.Errorf("remove person: %w", err)
	}

	return in.PersonID, nil
}
