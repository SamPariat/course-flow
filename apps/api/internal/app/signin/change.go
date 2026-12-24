package signin

import (
	"context"
	"fmt"
	"time"

	"github.com/SamPariat/course-flow/apps/api/internal/app/check"
	"github.com/SamPariat/course-flow/apps/api/internal/app/guard"
	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// own is what somebody signed in has before they can prove their password again.
type own struct {
	person identity.Person
	hash   identity.PasswordHash
}

// readOwn reads the viewer's account and hash, while their session still runs.
func readOwn(ctx context.Context, auth ports.AuthDatabase, viewer *access.Viewer) (own, error) {
	var found own

	err := auth.Run(ctx, func(ctx context.Context, store ports.AuthStore) error {
		var err error

		found.person, err = holdOwn(ctx, store, viewer)
		if err != nil {
			return err
		}

		found.hash, err = findPassword(ctx, store, viewer.ID)

		return err
	})
	if err != nil {
		return own{}, fmt.Errorf("read the account: %w", err)
	}

	return found, nil
}

// holdOwn takes the viewer's own row and then looks at their session again.
func holdOwn(ctx context.Context, store ports.AuthStore, viewer *access.Viewer) (identity.Person, error) {
	person, err := store.FindAccount(ctx, viewer.ID)
	if err != nil {
		// Somebody removed has no session either.
		if failed := stillSignedIn(ctx, store, viewer); failed != nil {
			return identity.Person{}, failed
		}

		return identity.Person{}, fmt.Errorf("find account: %w", err)
	}

	return person, stillSignedIn(ctx, store, viewer)
}

// ChangePasswordInput is who asks, the password they have and the one they want.
type ChangePasswordInput struct {
	Viewer  access.Viewer
	Current identity.Secret
	New     identity.Secret
	Caller  string
}

// ChangePassword sets another password for the person asking. It ends every other way in.
type ChangePassword struct {
	auth       ports.AuthDatabase
	authorizer ports.Authorizer
	hasher     hasher
	guesses    guesses
	clock      func() time.Time
}

// NewChangePassword returns the use case.
func NewChangePassword(
	auth ports.AuthDatabase,
	authorizer ports.Authorizer,
	passwords ports.Passwords,
	attempts ports.Attempts,
	clock func() time.Time,
) *ChangePassword {
	return &ChangePassword{
		auth:       auth,
		authorizer: authorizer,
		hasher:     hasher{passwords: passwords},
		guesses:    guesses{attempts: attempts, clock: clock, wrong: refusal.ErrWrongPassword},
		clock:      clock,
	}
}

// Execute saves the new password and keeps the session it was changed from.
func (u *ChangePassword) Execute(ctx context.Context, in *ChangePasswordInput) error {
	err := guard.Require(ctx, u.authorizer, in.Viewer, access.ActionChangeOwnAccount,
		access.Account{PersonID: in.Viewer.ID})
	if err != nil {
		return fmt.Errorf("change password: %w", err)
	}

	found, err := readOwn(ctx, u.auth, &in.Viewer)
	if err != nil {
		return fmt.Errorf("change password: %w", err)
	}

	fields := check.Password("currentPassword", in.Current)
	if fields = append(fields, check.NewPassword("newPassword", in.New, found.person.Email)...); len(fields) > 0 {
		return refusal.InputError{Fields: fields}
	}

	counted := passwordTries(in.Caller, found.person.Email)
	if err = u.guesses.take(ctx, counted...); err != nil {
		return fmt.Errorf("change password: %w", err)
	}

	err = u.compareAndSave(ctx, in, found.hash)
	if err = u.guesses.settle(ctx, err, counted...); err != nil {
		return fmt.Errorf("change password: %w", err)
	}

	return nil
}

func (u *ChangePassword) compareAndSave(
	ctx context.Context, in *ChangePasswordInput, compared identity.PasswordHash,
) error {
	if err := u.hasher.require(ctx, in.Caller, in.Current, compared); err != nil {
		return err
	}

	hash, err := u.hasher.hash(ctx, in.Caller, in.New)
	if err != nil {
		return err
	}

	err = u.auth.Run(ctx, func(ctx context.Context, store ports.AuthStore) error {
		return u.save(ctx, store, &in.Viewer, compared, hash)
	})
	if err != nil {
		return fmt.Errorf("save: %w", err)
	}

	return nil
}

func (u *ChangePassword) save(
	ctx context.Context, store ports.AuthStore, viewer *access.Viewer, compared, hash identity.PasswordHash,
) error {
	if _, err := holdOwn(ctx, store, viewer); err != nil {
		return err
	}

	if err := samePassword(ctx, store, viewer.ID, compared); err != nil {
		return err
	}

	return setPassword(ctx, store, viewer.ID, viewer.SessionID, hash, u.clock())
}
