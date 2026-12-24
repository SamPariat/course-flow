package signin

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"
	"uuid"

	"github.com/SamPariat/course-flow/apps/api/internal/app/check"
	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// zoneWhenUnknown is the time zone of a first owner whose browser did not say.
const zoneWhenUnknown = "UTC"

// SignInAsOwnerInput is the setup code. The rest is read only when there is no owner yet.
type SignInAsOwnerInput struct { //nolint:revive // The milestone names it so.
	Code identity.Secret
	// Password is what the owner will have from now on.
	Password    identity.Secret
	Email       string
	DisplayName string
	TimeZone    string
	Caller      string
	// Present is the session the browser has, or empty.
	Present identity.Secret
}

// SignInAsOwner makes the first owner, or gives them a new password and signs them in, with the setup code.
type SignInAsOwner struct { //nolint:revive // The milestone names it so.
	auth     ports.AuthDatabase
	secrets  ports.Secrets
	hasher   hasher
	guesses  guesses
	sessions sessions
	clock    func() time.Time
}

// NewSignInAsOwner returns the use case.
func NewSignInAsOwner(
	auth ports.AuthDatabase,
	secrets ports.Secrets,
	passwords ports.Passwords,
	attempts ports.Attempts,
	clock func() time.Time,
) *SignInAsOwner {
	return &SignInAsOwner{
		auth:     auth,
		secrets:  secrets,
		hasher:   hasher{passwords: passwords},
		guesses:  guesses{attempts: attempts, clock: clock, wrong: refusal.ErrLinkUnknown},
		sessions: sessions{secrets: secrets, clock: clock},
		clock:    clock,
	}
}

// Execute signs the first owner in. Every use of the code is audited.
func (u *SignInAsOwner) Execute(ctx context.Context, in *SignInAsOwnerInput) (SignedIn, error) {
	counted := tally{kind: identity.OwnerCodeGuess, key: in.Caller}
	if err := u.guesses.take(ctx, counted); err != nil {
		return SignedIn{}, fmt.Errorf("sign in as owner: %w", err)
	}

	if !u.secrets.IsOwnerCode(in.Code) {
		err := u.guesses.settle(ctx, refusal.ErrLinkUnknown, counted)

		return SignedIn{}, fmt.Errorf("sign in as owner: %w", err)
	}

	signedIn, err := u.checkAndRun(ctx, in)
	// Somebody else made the first owner at the same moment. The code was right, so sign in to that account, in a
	// new transaction: the database will do nothing more in the one that conflicted.
	if errors.Is(err, ports.ErrConflict) {
		signedIn, err = u.checkAndRun(ctx, in)
	}

	if err = u.guesses.settle(ctx, err, counted); err != nil {
		return SignedIn{}, fmt.Errorf("sign in as owner: %w", err)
	}

	return signedIn, nil
}

func (u *SignInAsOwner) checkAndRun(ctx context.Context, in *SignInAsOwnerInput) (SignedIn, error) {
	if err := u.check(ctx, in); err != nil {
		return SignedIn{}, err
	}

	hash, err := u.hasher.hash(ctx, in.Caller, in.Password)
	if err != nil {
		return SignedIn{}, err
	}

	var signedIn SignedIn

	err = u.auth.Run(ctx, func(ctx context.Context, store ports.AuthStore) error {
		var failed error

		signedIn, failed = u.signIn(ctx, store, in, hash)

		return failed
	})
	if err != nil {
		return SignedIn{}, fmt.Errorf("transaction: %w", err)
	}

	return signedIn, nil
}

// check refuses what can be refused before the password is hashed.
func (u *SignInAsOwner) check(ctx context.Context, in *SignInAsOwnerInput) error {
	err := u.auth.Run(ctx, func(ctx context.Context, store ports.AuthStore) error {
		owner, err := store.FindFirstOwner(ctx)
		if errors.Is(err, ports.ErrNotFound) {
			_, err = u.describe(in)

			return err
		}

		if err != nil {
			return fmt.Errorf("find the first owner: %w", err)
		}

		if barred := usable(&owner); barred != nil {
			return barred
		}

		if fields := check.NewPassword("password", in.Password, owner.Email); len(fields) > 0 {
			return refusal.InputError{Fields: fields}
		}

		return nil
	})
	if err != nil {
		return fmt.Errorf("check: %w", err)
	}

	return nil
}

func (u *SignInAsOwner) signIn(
	ctx context.Context, store ports.AuthStore, in *SignInAsOwnerInput, hash identity.PasswordHash,
) (SignedIn, error) {
	owner, err := store.FindFirstOwner(ctx)

	switch {
	case errors.Is(err, ports.ErrNotFound):
		if owner, err = u.create(ctx, store, in, hash); err != nil {
			return SignedIn{}, err
		}
	case err != nil:
		return SignedIn{}, fmt.Errorf("find the first owner: %w", err)
	default:
		if barred := usable(&owner); barred != nil {
			return SignedIn{}, barred
		}

		err = setPassword(ctx, store, owner.ID, uuid.Nil(), hash, u.clock())
		if err != nil {
			return SignedIn{}, err
		}
	}

	signedIn, err := u.sessions.start(ctx, store, owner.ID, in.Present)
	if err != nil {
		return SignedIn{}, err
	}

	entry := ports.AuditEntry{Action: "owner.sign_in", Target: owner.ID.String(), Details: map[string]string{}}
	if err = store.AddAuthAudit(ctx, owner.ID, entry); err != nil {
		return SignedIn{}, fmt.Errorf("add audit: %w", err)
	}

	return signedIn, nil
}

func (u *SignInAsOwner) create(
	ctx context.Context, store ports.AccountStore, in *SignInAsOwnerInput, hash identity.PasswordHash,
) (identity.Person, error) {
	owner, err := u.describe(in)
	if err != nil {
		return identity.Person{}, err
	}

	err = store.CreatePerson(ctx, owner, hash)
	if errors.Is(err, ports.ErrConflict) {
		return identity.Person{}, refusal.BecauseError{Refused: refusal.ErrConflict, Cause: err}
	}

	if err != nil {
		return identity.Person{}, fmt.Errorf("create owner: %w", err)
	}

	return owner, nil
}

func (u *SignInAsOwner) describe(in *SignInAsOwnerInput) (identity.Person, error) {
	if strings.TrimSpace(in.Email) == "" || strings.TrimSpace(in.DisplayName) == "" {
		return identity.Person{}, refusal.ErrOwnerDetailsNeeded
	}

	zone := in.TimeZone
	if zone == "" {
		zone = zoneWhenUnknown
	}

	name, fields := check.Name("displayName", in.DisplayName)
	email, wrongEmail := check.Email("email", in.Email)
	fields = append(fields, wrongEmail...)
	fields = append(fields, check.NewPassword("password", in.Password, email)...)

	if fields = append(fields, check.TimeZone("timeZone", zone)...); len(fields) > 0 {
		return identity.Person{}, refusal.InputError{Fields: fields}
	}

	return u.sessions.newPerson(&account{
		email: email, name: name, zone: zone, role: identity.RoleOwner, confirmed: true,
	}), nil
}
