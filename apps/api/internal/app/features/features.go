// Package features reads and changes the switches that turn parts of the app on and off.
package features

import (
	"context"
	"fmt"
	"maps"
	"slices"
	"strconv"
	"time"
	"uuid"

	"github.com/SamPariat/course-flow/apps/api/internal/app/guard"
	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/feature"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// Listing is every flag, with the people who have an exception.
type Listing struct {
	Flags  []feature.Flag
	People map[uuid.UUID]identity.Person
}

// View is one flag, with the people who have an exception.
type View struct {
	Flag   feature.Flag
	People map[uuid.UUID]identity.Person
}

// flags returns every feature, in order, as it stands.
func flags(ctx context.Context, store ports.FlagStore) ([]feature.Flag, error) {
	stored, err := store.ListFlags(ctx)
	if err != nil {
		return nil, fmt.Errorf("list flags: %w", err)
	}

	return feature.Complete(stored), nil
}

// named returns the people who have an exception to any of the flags. One who has just gone is left out.
func named(
	ctx context.Context, store ports.PersonStore, list []feature.Flag,
) (map[uuid.UUID]identity.Person, error) {
	ids := map[uuid.UUID]bool{}

	for _, flag := range list {
		maps.Copy(ids, flag.Exceptions)
	}

	found, err := store.FindPeople(ctx, slices.Collect(maps.Keys(ids)))
	if err != nil {
		return nil, fmt.Errorf("find people: %w", err)
	}

	people := make(map[uuid.UUID]identity.Person, len(found))
	for index := range found {
		people[found[index].ID] = found[index]
	}

	return people, nil
}

// ListFlagsInput is who asks.
type ListFlagsInput struct {
	Viewer access.Viewer
}

// ListFlags lists every switch for the owner.
type ListFlags struct {
	app        ports.AppDatabase
	authorizer ports.Authorizer
}

// NewListFlags returns the use case.
func NewListFlags(app ports.AppDatabase, authorizer ports.Authorizer) *ListFlags {
	return &ListFlags{app: app, authorizer: authorizer}
}

// Execute returns every feature in the listed order.
func (u *ListFlags) Execute(ctx context.Context, in ListFlagsInput) (Listing, error) {
	if err := guard.Require(ctx, u.authorizer, in.Viewer, access.ActionManageFlags, access.App{}); err != nil {
		return Listing{}, fmt.Errorf("list flags: %w", err)
	}

	var listing Listing

	err := u.app.As(ctx, in.Viewer, func(ctx context.Context, store ports.AppStore) error {
		var err error

		if listing.Flags, err = flags(ctx, store); err != nil {
			return err
		}

		listing.People, err = named(ctx, store, listing.Flags)

		return err
	})
	if err != nil {
		return Listing{}, fmt.Errorf("list flags: %w", err)
	}

	return listing, nil
}

// changer is what the three changes to a flag share.
type changer struct {
	app        ports.AppDatabase
	authorizer ports.Authorizer
	clock      func() time.Time
}

// change checks the permission and the name, applies the work, and returns the flag as it then stands.
func (c changer) change(
	ctx context.Context, viewer access.Viewer, name feature.Name,
	work func(context.Context, ports.AppStore) error,
) (View, error) {
	if err := guard.Require(ctx, c.authorizer, viewer, access.ActionManageFlags, access.App{}); err != nil {
		return View{}, fmt.Errorf("check permission: %w", err)
	}

	if !name.IsKnown() {
		return View{}, refusal.InputError{Fields: []refusal.Field{{Field: "name", Rule: refusal.RuleUnknown}}}
	}

	var view View

	err := c.app.As(ctx, viewer, func(ctx context.Context, store ports.AppStore) error {
		if err := work(ctx, store); err != nil {
			return err
		}

		var failed error

		view, failed = viewOf(ctx, store, name)

		return failed
	})
	if err != nil {
		return View{}, fmt.Errorf("change flag: %w", guard.Store(err))
	}

	return view, nil
}

func viewOf(ctx context.Context, store ports.AppStore, name feature.Name) (View, error) {
	all, err := flags(ctx, store)
	if err != nil {
		return View{}, err
	}

	index := slices.IndexFunc(all, func(flag feature.Flag) bool { return flag.Name == name })

	people, err := named(ctx, store, all[index:index+1])
	if err != nil {
		return View{}, err
	}

	return View{Flag: all[index], People: people}, nil
}

func audit(ctx context.Context, store ports.AuditStore, action, target string, details map[string]string) error {
	err := store.AddAudit(ctx, ports.AuditEntry{Action: action, Target: target, Details: details})
	if err != nil {
		return fmt.Errorf("add audit: %w", err)
	}

	return nil
}

// SetFlagInput turns one feature on or off.
type SetFlagInput struct {
	Viewer  access.Viewer
	Name    feature.Name
	Enabled bool
}

// SetFlag turns a feature on or off for everybody without an exception.
type SetFlag struct {
	changer changer
}

// NewSetFlag returns the use case.
func NewSetFlag(app ports.AppDatabase, authorizer ports.Authorizer, clock func() time.Time) *SetFlag {
	return &SetFlag{changer: changer{app: app, authorizer: authorizer, clock: clock}}
}

// Execute saves the switch.
func (u *SetFlag) Execute(ctx context.Context, in *SetFlagInput) (View, error) {
	view, err := u.changer.change(ctx, in.Viewer, in.Name, func(ctx context.Context, store ports.AppStore) error {
		if err := store.SetFlag(ctx, in.Name, in.Enabled, u.changer.clock()); err != nil {
			return fmt.Errorf("save flag: %w", err)
		}

		return audit(ctx, store, "flag.set", string(in.Name),
			map[string]string{"enabled": strconv.FormatBool(in.Enabled)})
	})
	if err != nil {
		return View{}, fmt.Errorf("set flag: %w", err)
	}

	return view, nil
}

// SetFlagExceptionInput makes a feature different for one person.
type SetFlagExceptionInput struct {
	Viewer   access.Viewer
	Name     feature.Name
	PersonID uuid.UUID
	Enabled  bool
}

// SetFlagException makes a feature different for one person.
type SetFlagException struct {
	changer changer
}

// NewSetFlagException returns the use case.
func NewSetFlagException(
	app ports.AppDatabase, authorizer ports.Authorizer, clock func() time.Time,
) *SetFlagException {
	return &SetFlagException{changer: changer{app: app, authorizer: authorizer, clock: clock}}
}

// Execute saves the exception.
func (u *SetFlagException) Execute(ctx context.Context, in *SetFlagExceptionInput) (View, error) {
	view, err := u.changer.change(ctx, in.Viewer, in.Name, func(ctx context.Context, store ports.AppStore) error {
		return u.save(ctx, store, in)
	})
	if err != nil {
		return View{}, fmt.Errorf("set flag exception: %w", err)
	}

	return view, nil
}

func (u *SetFlagException) save(ctx context.Context, store ports.AppStore, in *SetFlagExceptionInput) error {
	if _, err := store.FindPerson(ctx, in.PersonID); err != nil {
		return fmt.Errorf("find person: %w", err)
	}

	now := u.changer.clock()

	// The store does not know the defaults, so a flag without a row gets one before it gets an exception.
	if err := store.AddFlag(ctx, in.Name, feature.Default(in.Name).Enabled, now); err != nil {
		return fmt.Errorf("save flag: %w", err)
	}

	if err := store.SetFlagException(ctx, in.Name, in.PersonID, in.Enabled, now); err != nil {
		return fmt.Errorf("save exception: %w", err)
	}

	return audit(ctx, store, "flag.exception_set", in.PersonID.String(),
		map[string]string{"flag": string(in.Name), "enabled": strconv.FormatBool(in.Enabled)})
}

// RemoveFlagExceptionInput says whose exception goes.
type RemoveFlagExceptionInput struct {
	Viewer   access.Viewer
	Name     feature.Name
	PersonID uuid.UUID
}

// RemoveFlagException makes a feature the same for one person as for everybody.
type RemoveFlagException struct {
	changer changer
}

// NewRemoveFlagException returns the use case.
func NewRemoveFlagException(
	app ports.AppDatabase, authorizer ports.Authorizer, clock func() time.Time,
) *RemoveFlagException {
	return &RemoveFlagException{changer: changer{app: app, authorizer: authorizer, clock: clock}}
}

// Execute removes the exception. There being none is not an error.
func (u *RemoveFlagException) Execute(ctx context.Context, in *RemoveFlagExceptionInput) (View, error) {
	view, err := u.changer.change(ctx, in.Viewer, in.Name, func(ctx context.Context, store ports.AppStore) error {
		if err := store.RemoveFlagException(ctx, in.Name, in.PersonID, u.changer.clock()); err != nil {
			return fmt.Errorf("remove exception: %w", err)
		}

		return audit(ctx, store, "flag.exception_remove", in.PersonID.String(),
			map[string]string{"flag": string(in.Name)})
	})
	if err != nil {
		return View{}, fmt.Errorf("remove flag exception: %w", err)
	}

	return view, nil
}

// IsFeatureOnInput asks about one feature for one person.
type IsFeatureOnInput struct {
	Viewer access.Viewer
	Name   feature.Name
}

// IsFeatureOn reports whether a feature is on for the person asking.
type IsFeatureOn struct {
	app        ports.AppDatabase
	authorizer ports.Authorizer
}

// NewIsFeatureOn returns the use case.
func NewIsFeatureOn(app ports.AppDatabase, authorizer ports.Authorizer) *IsFeatureOn {
	return &IsFeatureOn{app: app, authorizer: authorizer}
}

// Execute answers false with every error.
func (u *IsFeatureOn) Execute(ctx context.Context, in IsFeatureOnInput) (bool, error) {
	err := guard.Require(ctx, u.authorizer, in.Viewer, access.ActionReadOwnAccount,
		access.Account{PersonID: in.Viewer.ID})
	if err != nil {
		return false, fmt.Errorf("check feature: %w", err)
	}

	var on bool

	err = u.app.As(ctx, in.Viewer, func(ctx context.Context, store ports.AppStore) error {
		all, failed := flags(ctx, store)
		for _, flag := range all {
			if flag.Name == in.Name {
				on = flag.IsOnFor(in.Viewer.ID)
			}
		}

		return failed
	})
	if err != nil {
		return false, fmt.Errorf("check feature: %w", err)
	}

	return on, nil
}
