package signin

import (
	"context"
	"errors"
	"fmt"
	"time"
	"uuid"

	"github.com/SamPariat/course-flow/apps/api/internal/app/check"
	"github.com/SamPariat/course-flow/apps/api/internal/app/guard"
	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// SignOutEverywhereInput is who asks.
type SignOutEverywhereInput struct {
	Viewer access.Viewer
}

// SignOutEverywhere ends every session of the person asking.
type SignOutEverywhere struct {
	app        ports.AppDatabase
	authorizer ports.Authorizer
}

// NewSignOutEverywhere returns the use case.
func NewSignOutEverywhere(app ports.AppDatabase, authorizer ports.Authorizer) *SignOutEverywhere {
	return &SignOutEverywhere{app: app, authorizer: authorizer}
}

// Execute signs the viewer out, this browser included.
func (u *SignOutEverywhere) Execute(ctx context.Context, in SignOutEverywhereInput) error {
	err := guard.Require(ctx, u.authorizer, in.Viewer, access.ActionChangeOwnAccount,
		access.Account{PersonID: in.Viewer.ID})
	if err != nil {
		return fmt.Errorf("sign out everywhere: %w", err)
	}

	err = u.app.As(ctx, in.Viewer, func(ctx context.Context, store ports.AppStore) error {
		return store.EndSessions(ctx, in.Viewer.ID)
	})
	if err != nil {
		return fmt.Errorf("sign out everywhere: %w", err)
	}

	return nil
}

// DeleteOwnAccountInput is who asks, and the password they typed to show that it is them.
type DeleteOwnAccountInput struct {
	Viewer   access.Viewer
	Password identity.Secret
	Caller   string
}

// DeleteOwnAccount removes the account of the person asking, with everything it has.
type DeleteOwnAccount struct {
	app        ports.AppDatabase
	auth       ports.AuthDatabase
	authorizer ports.Authorizer
	hasher     hasher
	guesses    guesses
}

// NewDeleteOwnAccount returns the use case.
func NewDeleteOwnAccount(
	app ports.AppDatabase,
	auth ports.AuthDatabase,
	authorizer ports.Authorizer,
	passwords ports.Passwords,
	attempts ports.Attempts,
	clock func() time.Time,
) *DeleteOwnAccount {
	return &DeleteOwnAccount{
		app:        app,
		auth:       auth,
		authorizer: authorizer,
		hasher:     hasher{passwords: passwords},
		guesses:    guesses{attempts: attempts, clock: clock, wrong: refusal.ErrWrongPassword},
	}
}

// Execute deletes the account. The last owner gets CONFLICT.
func (u *DeleteOwnAccount) Execute(ctx context.Context, in *DeleteOwnAccountInput) error {
	err := guard.Require(ctx, u.authorizer, in.Viewer, access.ActionChangeOwnAccount,
		access.Account{PersonID: in.Viewer.ID})
	if err != nil {
		return fmt.Errorf("delete own account: %w", err)
	}

	if fields := check.Password("password", in.Password); len(fields) > 0 {
		return refusal.InputError{Fields: fields}
	}

	found, err := readOwn(ctx, u.auth, &in.Viewer)
	if err != nil {
		return fmt.Errorf("delete own account: %w", err)
	}

	counted := passwordTries(in.Caller, found.person.Email)
	if err = u.guesses.take(ctx, counted...); err != nil {
		return fmt.Errorf("delete own account: %w", err)
	}

	err = u.compareAndRemove(ctx, in, found.hash)
	if err = u.guesses.settle(ctx, err, counted...); err != nil {
		return fmt.Errorf("delete own account: %w", err)
	}

	return nil
}

func (u *DeleteOwnAccount) compareAndRemove(
	ctx context.Context, in *DeleteOwnAccountInput, hash identity.PasswordHash,
) error {
	if err := u.hasher.require(ctx, in.Caller, in.Password, hash); err != nil {
		return err
	}

	err := u.app.As(ctx, in.Viewer, func(ctx context.Context, store ports.AppStore) error {
		// The session may have ended since it was checked: a suspended account that deleted itself could be made
		// again, and the suspension would be gone. A password changed elsewhere meanwhile ends it too, so the hash
		// need not be read again, which this role could not do.
		if failed := store.HoldSignedIn(ctx); failed != nil {
			if errors.Is(failed, ports.ErrNotFound) {
				return refusal.ErrSignedOut
			}

			return fmt.Errorf("find the session: %w", failed)
		}

		return remove(ctx, store, in.Viewer.ID)
	})
	if err != nil {
		return fmt.Errorf("remove: %w", err)
	}

	return nil
}

func remove(ctx context.Context, store ports.AppStore, id uuid.UUID) error {
	person, err := store.FindPerson(ctx, id)
	if err != nil {
		return fmt.Errorf("find person: %w", guard.Store(err))
	}

	// The audit line is written first, while there is still somebody to write it as.
	if person.Role == identity.RoleOwner {
		entry := ports.AuditEntry{
			Action:  "account.delete_own",
			Target:  person.ID.String(),
			Details: map[string]string{},
		}
		if err = store.AddAudit(ctx, entry); err != nil {
			return fmt.Errorf("add audit: %w", err)
		}
	}

	if err = store.RemovePerson(ctx, person.ID); err != nil {
		return fmt.Errorf("remove person: %w", guard.Store(err))
	}

	return nil
}
