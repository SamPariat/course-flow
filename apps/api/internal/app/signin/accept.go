package signin

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"time"
	"uuid"

	"github.com/SamPariat/course-flow/apps/api/internal/app/check"
	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// AcceptInviteInput is what the button behind a link sends.
type AcceptInviteInput struct {
	Token identity.Secret
	// Password is the one to have from now on. For a class link and an address with an account, it is the one the
	// account has.
	Password identity.Secret
	// Email is read for class links only.
	Email string
	// DisplayName and TimeZone are read for class links and personal invites.
	DisplayName string
	TimeZone    string
	Caller      string
	// Present is the session the browser has, or empty.
	Present identity.Secret
}

// AcceptInvite uses any invite or sign-in link.
type AcceptInvite struct {
	auth     ports.AuthDatabase
	secrets  ports.Secrets
	hasher   hasher
	guesses  guesses
	sessions sessions
	clock    func() time.Time
}

// NewAcceptInvite returns the use case.
func NewAcceptInvite(
	auth ports.AuthDatabase,
	secrets ports.Secrets,
	passwords ports.Passwords,
	attempts ports.Attempts,
	clock func() time.Time,
) *AcceptInvite {
	return &AcceptInvite{
		auth:     auth,
		secrets:  secrets,
		hasher:   hasher{passwords: passwords},
		guesses:  guesses{attempts: attempts, clock: clock, wrong: refusal.ErrWrongPassword},
		sessions: sessions{secrets: secrets, clock: clock},
		clock:    clock,
	}
}

// asked is what was read, and checked, before the slow work on the password.
type asked struct {
	// name and email are cleaned.
	name  string
	email identity.Email
	// member is set when a class link is opened with the address of an account, and hash is what it has.
	member uuid.UUID
	hash   identity.PasswordHash
}

// Execute signs the holder of the link in.
func (u *AcceptInvite) Execute(ctx context.Context, in *AcceptInviteInput) (SignedIn, error) {
	signedIn, err := u.accept(ctx, in)
	// Somebody made or removed the account meanwhile, such as by a second press of the button. Done again, with every
	// check, it finds what the other left.
	if errors.Is(err, errMadeMeanwhile) {
		signedIn, err = u.accept(ctx, in)
	}

	if err != nil {
		return SignedIn{}, fmt.Errorf("accept invite: %w", err)
	}

	return signedIn, nil
}

func (u *AcceptInvite) accept(ctx context.Context, in *AcceptInviteInput) (SignedIn, error) {
	read, err := u.read(ctx, in)
	if err != nil {
		return SignedIn{}, err
	}

	if read.member != uuid.Nil() {
		return u.comeBack(ctx, in, &read)
	}

	hash, err := u.hasher.hash(ctx, in.Caller, in.Password)
	if err != nil {
		return SignedIn{}, err
	}

	return u.write(ctx, in, u.byKind(in, &read, hash))
}

// work is what using a link does, in the transaction that looked at it again.
type work func(context.Context, ports.AuthStore, *identity.Invite) (SignedIn, error)

func (u *AcceptInvite) byKind(in *AcceptInviteInput, read *asked, hash identity.PasswordHash) work {
	return func(ctx context.Context, store ports.AuthStore, invite *identity.Invite) (SignedIn, error) {
		switch invite.Kind {
		case identity.InvitePersonal:
			return u.joinByInvite(ctx, store, invite, in, read, hash)
		case identity.InviteClass:
			return u.joinByClassLink(ctx, store, invite, in, read, hash)
		case identity.InviteSignIn:
			return u.signBackIn(ctx, store, invite, in, hash)
		default:
			return SignedIn{}, refusal.ErrLinkUnknown
		}
	}
}

// write runs the work in a transaction, after looking at the link again.
func (u *AcceptInvite) write(ctx context.Context, in *AcceptInviteInput, use work) (SignedIn, error) {
	var signedIn SignedIn

	err := u.auth.Run(ctx, func(ctx context.Context, store ports.AuthStore) error {
		invite, err := findOpenLink(ctx, store, u.secrets.Hash(in.Token), u.clock())
		if err != nil {
			return err
		}

		signedIn, err = use(ctx, store, &invite)

		return err
	})
	if err != nil {
		return SignedIn{}, fmt.Errorf("use the link: %w", err)
	}

	return signedIn, nil
}

// read refuses a dead link and input that will not do.
func (u *AcceptInvite) read(ctx context.Context, in *AcceptInviteInput) (asked, error) {
	var read asked

	err := u.auth.Run(ctx, func(ctx context.Context, store ports.AuthStore) error {
		invite, err := findOpenLink(ctx, store, u.secrets.Hash(in.Token), u.clock())
		if err != nil {
			return err
		}

		switch invite.Kind {
		case identity.InvitePersonal:
			return readPersonal(ctx, store, &invite, in, &read)
		case identity.InviteClass:
			return readClass(ctx, store, in, &read)
		case identity.InviteSignIn:
			return readSignIn(ctx, store, &invite, in)
		default:
			return refusal.ErrLinkUnknown
		}
	})
	if err != nil {
		return asked{}, fmt.Errorf("read the link: %w", err)
	}

	return read, nil
}

func refused(fields []refusal.Field) error {
	if len(fields) > 0 {
		return refusal.InputError{Fields: fields}
	}

	return nil
}

func readPersonal(
	ctx context.Context, store ports.AccountStore, invite *identity.Invite, in *AcceptInviteInput, read *asked,
) error {
	person, err := store.FindAccountByEmail(ctx, invite.Email)

	switch {
	case err == nil:
		// The secret of the link was right, so a suspended person can be told.
		if barred := usable(&person); barred != nil {
			return barred
		}
	case !errors.Is(err, ports.ErrNotFound):
		return fmt.Errorf("find account: %w", err)
	default:
	}

	name, fields := check.Name("displayName", in.DisplayName)
	read.name, read.email = name, invite.Email
	fields = append(fields, check.NewPassword("password", in.Password, invite.Email)...)

	return refused(append(fields, check.TimeZone("timeZone", in.TimeZone)...))
}

// readClass applies the rules for a new password to every request, before it looks the address up: refused fields must
// not say which addresses have accounts, which would cost no try and no use. An account's own password met the same
// rules when it was set, so nobody is shut out.
func readClass(
	ctx context.Context, store ports.AuthStore, in *AcceptInviteInput, read *asked,
) error {
	name, fields := check.Name("displayName", in.DisplayName)
	email, wrong := check.Email("email", in.Email)
	fields = append(fields, wrong...)
	fields = append(fields, check.NewPassword("password", in.Password, email)...)
	read.name, read.email = name, email

	if err := refused(append(fields, check.TimeZone("timeZone", in.TimeZone)...)); err != nil {
		return err
	}

	person, err := store.FindAccountByEmail(ctx, email)
	if errors.Is(err, ports.ErrNotFound) {
		return nil
	}

	if err != nil {
		return fmt.Errorf("find account: %w", err)
	}

	read.member = person.ID
	read.hash, err = findPassword(ctx, store, read.member)

	return err
}

// linkPerson finds whom a sign-in link is for.
func linkPerson(ctx context.Context, store ports.AccountStore, invite *identity.Invite) (identity.Person, error) {
	if invite.PersonID == nil {
		return identity.Person{}, refusal.ErrLinkExpired
	}

	person, err := store.FindAccount(ctx, *invite.PersonID)
	if errors.Is(err, ports.ErrNotFound) {
		return identity.Person{}, refusal.BecauseError{Refused: refusal.ErrLinkExpired, Cause: err}
	}

	if err != nil {
		return identity.Person{}, fmt.Errorf("find account: %w", err)
	}

	barred := usable(&person)

	return person, barred
}

func readSignIn(
	ctx context.Context, store ports.AccountStore, invite *identity.Invite, in *AcceptInviteInput,
) error {
	person, err := linkPerson(ctx, store, invite)
	if err != nil {
		return err
	}

	return refused(check.NewPassword("password", in.Password, person.Email))
}

// signBackIn does not confirm the address: the owner made the link for the person, not for the address.
func (u *AcceptInvite) signBackIn(
	ctx context.Context,
	store ports.AuthStore,
	invite *identity.Invite,
	in *AcceptInviteInput,
	hash identity.PasswordHash,
) (SignedIn, error) {
	person, err := linkPerson(ctx, store, invite)
	if err != nil {
		return SignedIn{}, err
	}

	// The link is used before the others are ended, which would end it too.
	if err := u.sessions.spend(ctx, store, invite); err != nil {
		return SignedIn{}, err
	}

	if err := setPassword(ctx, store, person.ID, uuid.Nil(), hash, u.clock()); err != nil {
		return SignedIn{}, err
	}

	return u.sessions.start(ctx, store, person.ID, in.Present)
}

// joinByInvite makes the account of the invite's address, or takes over the one there is. Whoever holds the invite is
// the owner of that address, so whatever an account made with a class link had before no longer lets anybody in.
func (u *AcceptInvite) joinByInvite(
	ctx context.Context,
	store ports.AuthStore,
	invite *identity.Invite,
	in *AcceptInviteInput,
	read *asked,
	hash identity.PasswordHash,
) (SignedIn, error) {
	person, err := store.FindAccountByEmail(ctx, invite.Email)
	existed := err == nil

	switch {
	case err == nil:
		err = usable(&person)
	case errors.Is(err, ports.ErrNotFound):
		person, err = u.create(ctx, store, in, read, hash, true)
	default:
		err = fmt.Errorf("find account: %w", err)
	}

	if err != nil {
		return SignedIn{}, err
	}

	err = u.sessions.spend(ctx, store, invite)
	if err != nil {
		return SignedIn{}, err
	}

	err = setPassword(ctx, store, person.ID, uuid.Nil(), hash, u.clock())
	if err != nil {
		return SignedIn{}, err
	}

	if existed && !person.EmailConfirmed {
		if err = store.ConfirmEmail(ctx, person.ID, read.name); err != nil {
			return SignedIn{}, fmt.Errorf("confirm address: %w", err)
		}
	}

	return u.sessions.enter(ctx, store, invite, person.ID, in.Present)
}

// joinByClassLink makes an account whose address nothing vouches for. It ends nothing: an invite that the owner sent to
// the address has to stay open, for the person it really belongs to. The link is used last: see useLast.
func (u *AcceptInvite) joinByClassLink(
	ctx context.Context,
	store ports.AuthStore,
	invite *identity.Invite,
	in *AcceptInviteInput,
	read *asked,
	hash identity.PasswordHash,
) (SignedIn, error) {
	person, err := u.create(ctx, store, in, read, hash, false)
	if err != nil {
		return SignedIn{}, err
	}

	return u.useLast(ctx, store, invite, person.ID, in.Present)
}

// useLast gives the courses of a class link and signs in, and only then takes the use. Every join by the link changes
// its one row and holds it until the transaction ends, so whatever came after would keep the whole class waiting. When
// no use is left, the transaction fails and nothing of this stays. Invites are also last in the order of locks.
func (u *AcceptInvite) useLast(
	ctx context.Context, store ports.AuthStore, invite *identity.Invite, person uuid.UUID, present identity.Secret,
) (SignedIn, error) {
	signedIn, err := u.sessions.enter(ctx, store, invite, person, present)
	if err != nil {
		return SignedIn{}, err
	}

	if err := u.sessions.spend(ctx, store, invite); err != nil {
		return SignedIn{}, err
	}

	return signedIn, nil
}

func (u *AcceptInvite) create(
	ctx context.Context,
	store ports.AccountStore,
	in *AcceptInviteInput,
	read *asked,
	hash identity.PasswordHash,
	confirmed bool,
) (identity.Person, error) {
	person := u.sessions.newPerson(&account{
		email: read.email, name: read.name, zone: in.TimeZone, role: identity.RoleStudent, confirmed: confirmed,
	})

	err := store.CreatePerson(ctx, person, hash)
	if errors.Is(err, ports.ErrConflict) {
		return identity.Person{}, madeMeanwhile(err)
	}

	if err != nil {
		return identity.Person{}, fmt.Errorf("create person: %w", err)
	}

	return person, nil
}

func madeMeanwhile(cause error) error {
	return refusal.BecauseError{Refused: refusal.ErrConflict, Cause: fmt.Errorf("%w: %w", errMadeMeanwhile, cause)}
}

// comeBack is a class link opened with the address of an account. With its password it signs in and gives the
// courses, and nothing else changes.
func (u *AcceptInvite) comeBack(ctx context.Context, in *AcceptInviteInput, read *asked) (SignedIn, error) {
	counted := passwordTries(in.Caller, read.email)
	if err := u.guesses.take(ctx, counted...); err != nil {
		return SignedIn{}, err
	}

	var signedIn SignedIn

	err := u.hasher.require(ctx, in.Caller, in.Password, read.hash)
	if err == nil {
		signedIn, err = u.write(ctx, in,
			func(ctx context.Context, store ports.AuthStore, invite *identity.Invite) (SignedIn, error) {
				return u.giveCourses(ctx, store, invite, in, read)
			})
	}

	err = u.guesses.settle(ctx, err, counted...)
	if err != nil {
		return SignedIn{}, err
	}

	return signedIn, nil
}

func (u *AcceptInvite) giveCourses(
	ctx context.Context, store ports.AuthStore, invite *identity.Invite, in *AcceptInviteInput, read *asked,
) (SignedIn, error) {
	// A link never changes its kind, but this asks the link that was read again.
	if invite.Kind != identity.InviteClass {
		return SignedIn{}, refusal.ErrLinkUnknown
	}

	person, err := store.FindAccount(ctx, read.member)
	if errors.Is(err, ports.ErrNotFound) {
		return SignedIn{}, madeMeanwhile(err)
	}

	if err != nil {
		return SignedIn{}, fmt.Errorf("find account: %w", err)
	}

	if err := samePassword(ctx, store, person.ID, read.hash); err != nil {
		return SignedIn{}, err
	}

	if err := usable(&person); err != nil {
		return SignedIn{}, err
	}

	// Somebody who has all the courses already takes no use.
	if hasCourses(&person, invite.CourseIDs) {
		return u.sessions.start(ctx, store, person.ID, in.Present)
	}

	return u.useLast(ctx, store, invite, person.ID, in.Present)
}

func hasCourses(person *identity.Person, courseIDs []string) bool {
	return !slices.ContainsFunc(courseIDs, func(id string) bool { return !slices.Contains(person.CourseIDs, id) })
}
