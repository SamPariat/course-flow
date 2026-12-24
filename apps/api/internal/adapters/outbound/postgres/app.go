package postgres

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/SamPariat/course-flow/apps/api/internal/adapters/outbound/postgres/queries"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/feature"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// AppDatabase implements ports.AppDatabase.
type AppDatabase struct {
	database *Database
	clock    func() time.Time
}

// NewAppDatabase returns the database of signed-in people. The clock is the API's, which says what is still open: the
// database's own may differ.
func NewAppDatabase(database *Database, clock func() time.Time) *AppDatabase {
	return &AppDatabase{database: database, clock: clock}
}

// As implements ports.AppDatabase.
func (a *AppDatabase) As(
	ctx context.Context,
	viewer access.Viewer,
	work func(ctx context.Context, store ports.AppStore) error,
) error {
	prepare := func(ctx context.Context, tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, asApp); err != nil {
			return fmt.Errorf("set role: %w", err)
		}

		if _, err := tx.Exec(ctx, "select set_config('app.user_id', $1, true)", viewer.ID.String()); err != nil {
			return fmt.Errorf("say who is asking: %w", err)
		}

		return nil
	}

	return a.database.inTransaction(ctx, prepare, func(q *queries.Queries) error {
		return work(ctx, &appStore{q: q, viewer: viewer.ID, session: viewer.SessionID, clock: a.clock})
	})
}

type appStore struct {
	q       *queries.Queries
	viewer  uuid.UUID
	session uuid.UUID
	clock   func() time.Time
}

func (s *appStore) FindPerson(ctx context.Context, id uuid.UUID) (identity.Person, error) {
	row, err := s.q.FindPerson(ctx, id)
	if err != nil {
		return identity.Person{}, storeError("find person", err)
	}

	return toPerson(&row)
}

func (s *appStore) ListPeople(ctx context.Context, query ports.PeopleQuery) ([]identity.Person, int, error) {
	pattern := containing(query.Search)

	total, err := s.q.CountPeople(ctx, pattern)
	if err != nil {
		return nil, 0, storeError("count people", err)
	}

	params := queries.ListPeopleParams{
		Pattern:     pattern,
		AfterJoined: nil,
		AfterID:     nil,
		PageSize:    count(query.Limit),
	}
	if query.After != nil {
		params.AfterJoined, params.AfterID = &query.After.JoinedAt, &query.After.ID
	}

	rows, err := s.q.ListPeople(ctx, params)
	if err != nil {
		return nil, 0, storeError("list people", err)
	}

	people, err := toPeople(rows, func(row *queries.ListPeopleRow) personRow { return personRow(*row) })

	return people, int(total), err
}

// FindPeople implements ports.PersonStore.
func (s *appStore) FindPeople(ctx context.Context, ids []uuid.UUID) ([]identity.Person, error) {
	rows, err := s.q.FindPeople(ctx, ids)
	if err != nil {
		return nil, storeError("find people", err)
	}

	return toPeople(rows, func(row *queries.FindPeopleRow) personRow { return personRow(*row) })
}

// containing is a pattern for "has this text in it", or empty for everything.
func containing(search string) string {
	if search == "" {
		return ""
	}

	return "%" + strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(search) + "%"
}

func (s *appStore) JoinedEmails(ctx context.Context, emails []identity.Email) ([]identity.Email, error) {
	addresses := make([]string, 0, len(emails))
	for _, email := range emails {
		addresses = append(addresses, email.Reveal())
	}

	rows, err := s.q.JoinedEmails(ctx, addresses)
	if err != nil {
		return nil, storeError("find joined addresses", err)
	}

	joined := make([]identity.Email, 0, len(rows))

	for _, row := range rows {
		email, err := identity.ParseEmail(row)
		if err != nil {
			return nil, fmt.Errorf("read a joined address: %w", err)
		}

		joined = append(joined, email)
	}

	return joined, nil
}

func (s *appStore) UpdateProfile(ctx context.Context, id uuid.UUID, change identity.Profile) error {
	params := queries.UpdateProfileParams{
		DisplayName: change.DisplayName,
		TimeZone:    change.TimeZone,
		DayEndsHour: nil,
		ID:          id,
	}
	if change.DayEndsHour != nil {
		ends := hour(*change.DayEndsHour)
		params.DayEndsHour = &ends
	}

	rows, err := s.q.UpdateProfile(ctx, params)

	return changedOne("update profile", rows, err)
}

func (s *appStore) SetStatus(ctx context.Context, id uuid.UUID, status identity.Status) error {
	if err := s.takeForEnding(ctx, id); err != nil {
		return err
	}

	rows, err := s.q.SetStatus(ctx, queries.SetStatusParams{Status: string(status), ID: id})

	return changedOne("set status", rows, err)
}

func (s *appStore) HoldSignedIn(ctx context.Context) error {
	// It is asked for by work that can end an account, an owner's among them.
	if err := s.q.HoldOwners(ctx); err != nil {
		return storeError("take the owners", err)
	}

	return s.takeWithViewer(ctx)
}

func (s *appStore) RemovePerson(ctx context.Context, id uuid.UUID) error {
	// The invites go first: whose they are is read from the account, which is about to go.
	if err := s.takeForEnding(ctx, id); err != nil {
		return err
	}

	if err := revokeInvitesOfPerson(ctx, s.q, id, id == s.viewer, s.clock()); err != nil {
		return err
	}

	rows, err := s.q.RemovePerson(ctx, id)

	return changedOne("remove person", rows, err)
}

func (s *appStore) EndSessions(ctx context.Context, id uuid.UUID) error {
	if err := s.takeForEnding(ctx, id); err != nil {
		return err
	}

	if err := dropWaysBack(ctx, s.q, id, id == s.viewer, s.clock()); err != nil {
		return err
	}

	return done("end sessions", s.q.EndSessionsOfPerson(ctx, id))
}

func (s *appStore) SaveDeviceLink(ctx context.Context, link identity.DeviceLink, hash identity.SecretHash) error {
	if err := s.takeWithViewer(ctx, link.PersonID); err != nil {
		return err
	}

	// Only the newest code works. The person is held, so of two made at once the later one sees the earlier.
	if err := s.q.EndDeviceLinksOfPerson(ctx, link.PersonID); err != nil {
		return storeError("end earlier device links", err)
	}

	return done("save device link", s.q.SaveDeviceLink(ctx, queries.SaveDeviceLinkParams{
		ID:        link.ID,
		UserID:    link.PersonID,
		CodeHash:  hash[:],
		ExpiresAt: link.ExpiresAt,
	}))
}

//nolint:gocritic // The port passes the invite by value.
func (s *appStore) SaveInvite(ctx context.Context, invite identity.Invite, hash identity.SecretHash) error {
	// Every invite is a way in, also a personal one: it signs into the account that has its address.
	var about []uuid.UUID
	if invite.Kind == identity.InviteSignIn && invite.PersonID != nil {
		about = append(about, *invite.PersonID)
	}

	if err := s.takeWithViewer(ctx, about...); err != nil {
		return err
	}

	if err := s.replaceOpenInvite(ctx, &invite); err != nil {
		return err
	}

	err := s.q.SaveInvite(ctx, queries.SaveInviteParams{
		ID:          invite.ID,
		Kind:        string(invite.Kind),
		TokenHash:   hash[:],
		Email:       optional(invite.Email.Reveal()),
		DisplayName: optional(invite.DisplayName),
		Label:       optional(invite.Label),
		PersonID:    invite.PersonID,
		MaxUses:     count(invite.MaxUses),
		CreatedAt:   invite.CreatedAt,
		ExpiresAt:   invite.ExpiresAt,
		RevokedAt:   invite.RevokedAt,
	})
	if err != nil {
		return storeError("save invite", err)
	}

	return done("save the invite's courses", s.q.SaveInviteCourses(ctx, queries.SaveInviteCoursesParams{
		InviteID:  invite.ID,
		CourseIds: invite.CourseIDs,
	}))
}

func (s *appStore) ListInvites(ctx context.Context, now time.Time, mostClosed int) ([]identity.Invite, error) {
	rows, err := s.q.ListInvites(ctx, queries.ListInvitesParams{Now: now, MostClosed: count(mostClosed)})
	if err != nil {
		return nil, storeError("list invites", err)
	}

	invites := make([]identity.Invite, 0, len(rows))

	for index := range rows {
		invite, err := toInvite(&rows[index])
		if err != nil {
			return nil, err
		}

		invites = append(invites, invite)
	}

	return invites, nil
}

func (s *appStore) RevokeInvite(ctx context.Context, id uuid.UUID, now time.Time) (identity.Invite, error) {
	row, err := s.q.RevokeInvite(ctx, queries.RevokeInviteParams{Now: now, ID: id})
	if err != nil {
		return identity.Invite{}, storeError("revoke invite", err)
	}

	converted := inviteRow(row)

	return toInvite(&converted)
}

func (s *appStore) ListFlags(ctx context.Context) ([]feature.Flag, error) {
	rows, err := s.q.ListFlags(ctx)
	if err != nil {
		return nil, storeError("list flags", err)
	}

	overrides, err := s.q.ListFlagOverrides(ctx)
	if err != nil {
		return nil, storeError("list exceptions", err)
	}

	exceptions := make(map[string]map[uuid.UUID]bool, len(rows))
	for _, row := range rows {
		exceptions[row.Name] = map[uuid.UUID]bool{}
	}

	for _, override := range overrides {
		// A flag made between the two reads is in the second only, and shows up next time.
		if found := exceptions[override.FlagName]; found != nil {
			found[override.UserID] = override.Enabled
		}
	}

	flags := make([]feature.Flag, 0, len(rows))

	for _, row := range rows {
		flags = append(flags, feature.Flag{
			Name:       feature.Name(row.Name),
			Enabled:    row.Enabled,
			Exceptions: exceptions[row.Name],
			UpdatedAt:  utc(&row.UpdatedAt),
		})
	}

	return flags, nil
}

func (s *appStore) SetFlag(ctx context.Context, name feature.Name, enabled bool, now time.Time) error {
	params := queries.SetFlagParams{Name: string(name), Enabled: enabled, UpdatedAt: now}

	return done("set flag", s.q.SetFlag(ctx, params))
}

func (s *appStore) AddFlag(ctx context.Context, name feature.Name, enabled bool, now time.Time) error {
	params := queries.AddFlagParams{Name: string(name), Enabled: enabled, UpdatedAt: now}

	return done("add flag", s.q.AddFlag(ctx, params))
}

// SetFlagException answers ErrNotFound for a flag without a row: add it first.
func (s *appStore) SetFlagException(
	ctx context.Context,
	name feature.Name,
	person uuid.UUID,
	enabled bool,
	now time.Time,
) error {
	if err := s.q.TouchFlag(ctx, queries.TouchFlagParams{Name: string(name), UpdatedAt: now}); err != nil {
		return storeError("mark the flag as changed", err)
	}

	params := queries.SetFlagOverrideParams{FlagName: string(name), UserID: person, Enabled: enabled}

	return done("set exception", s.q.SetFlagOverride(ctx, params))
}

func (s *appStore) RemoveFlagException(ctx context.Context, name feature.Name, person uuid.UUID, now time.Time) error {
	// The same order as setting one, which marks the flag before it writes the exception.
	if err := s.q.LockFlag(ctx, string(name)); err != nil {
		return storeError("take the flag", err)
	}

	removed, err := s.q.RemoveFlagOverride(ctx,
		queries.RemoveFlagOverrideParams{FlagName: string(name), UserID: person})
	if err != nil {
		return storeError("remove exception", err)
	}

	if removed == 0 {
		return nil
	}

	params := queries.TouchFlagParams{Name: string(name), UpdatedAt: now}

	return done("mark the flag as changed", s.q.TouchFlag(ctx, params))
}

func (s *appStore) ListCourses(ctx context.Context) ([]access.Course, error) {
	rows, err := s.q.ListCourses(ctx)
	if err != nil {
		return nil, storeError("list courses", err)
	}

	courses := make([]access.Course, 0, len(rows))
	for _, row := range rows {
		courses = append(courses, access.Course{
			ID:         row.ID,
			Name:       row.Name,
			Colour:     row.Colour,
			Visibility: access.Visibility(row.Visibility),
		})
	}

	return courses, nil
}

func (s *appStore) AddAudit(ctx context.Context, entry ports.AuditEntry) error {
	params, err := auditParams(s.viewer, entry)
	if err != nil {
		return err
	}

	return done("add to the audit log", s.q.AddAudit(ctx, params))
}

// HoldInvitees takes, for a list of invites, all that saving them one by one would otherwise take in turns.
func (s *appStore) HoldInvitees(ctx context.Context, emails []identity.Email) error {
	if err := s.takeWithViewer(ctx); err != nil {
		return err
	}

	addresses := make([]string, 0, len(emails))
	for _, email := range emails {
		addresses = append(addresses, email.Reveal())
	}

	slices.Sort(addresses)

	for _, address := range addresses {
		if err := s.q.LockInvitee(ctx, address); err != nil {
			return storeError("take turns", err)
		}
	}

	return done("take the older invites", s.q.HoldOpenPersonalInvites(ctx, addresses))
}

// The order of locks. Every transaction that takes more than one of these takes them in this order, so that none waits
// for another that waits for it:
//
//  1. the owners, one lock for all, before any account is ended, suspended or removed, so that only one such change
//     runs at a time;
//  2. people, by id;
//  3. the addresses and people being invited, by address;
//  4. invites, by when they were made and then by id, with a select that locks them before they are changed. Deleting a
//     person also deletes and changes invites, so those are taken too.
//
// Signing in holds its person before it knows that it will end anything, so it never takes the first: see
// EndOtherWaysIn.

// takeWithViewer takes the viewer, and whoever else the work is about, and then requires the viewer's session: signing
// out takes the person too, so it cannot come in between.
func (s *appStore) takeWithViewer(ctx context.Context, about ...uuid.UUID) error {
	people := slices.Concat(about, []uuid.UUID{s.viewer})
	slices.SortFunc(people, uuid.UUID.Compare)

	for _, id := range slices.Compact(people) {
		if err := s.q.LockPerson(ctx, id); err != nil {
			return storeError("take the person", err)
		}
	}

	params := queries.FindSessionOfPersonParams{SessionID: s.session, PersonID: s.viewer}
	if _, err := s.q.FindSessionOfPerson(ctx, params); err != nil {
		return storeError("find the session", err)
	}

	return nil
}

// takeForEnding takes what ending something of a person's needs before their account is touched.
func (s *appStore) takeForEnding(ctx context.Context, id uuid.UUID) error {
	if err := s.q.HoldOwners(ctx); err != nil {
		return storeError("take the owners", err)
	}

	return done("take the person", s.q.LockPerson(ctx, id))
}

// dropWaysBack drops every way back in that needs no password: the open links of revokeInvitesOfPerson, and the device
// codes. The person has to be held already. Signing out and a new password both do it.
func dropWaysBack(ctx context.Context, q *queries.Queries, id uuid.UUID, ownDoing bool, now time.Time) error {
	if err := revokeInvitesOfPerson(ctx, q, id, ownDoing, now); err != nil {
		return err
	}

	return done("end device links", q.EndDeviceLinksOfPerson(ctx, id))
}

// revokeInvitesOfPerson holds the person's invites, and then revokes the open ones for their address and the sign-in
// links for them or made by them. ownDoing says that the person is doing this to their own account, which spares the
// invites to an address that is not confirmed. A student naming somebody else reaches none of the rows.
func revokeInvitesOfPerson(
	ctx context.Context, held *queries.Queries, id uuid.UUID, ownDoing bool, now time.Time,
) error {
	if err := held.HoldInvitesOfPerson(ctx, id); err != nil {
		return storeError("take the invites", err)
	}

	personal := queries.RevokePersonalInvitesOfPersonParams{Now: now, PersonID: id, OwnDoing: ownDoing}
	if err := held.RevokePersonalInvitesOfPerson(ctx, personal); err != nil {
		return storeError("revoke personal invites", err)
	}

	links := queries.RevokeSignInLinksParams{Now: now, PersonID: id}

	return done("revoke sign-in links", held.RevokeSignInLinks(ctx, links))
}

// replaceOpenInvite revokes the invite that the new one takes the place of.
func (s *appStore) replaceOpenInvite(ctx context.Context, invite *identity.Invite) error {
	switch {
	case invite.Kind == identity.InvitePersonal:
		if err := s.q.LockInvitee(ctx, invite.Email.Reveal()); err != nil {
			return storeError("take turns", err)
		}

		return done("revoke the older invite", s.q.RevokeOpenPersonalInvites(ctx,
			queries.RevokeOpenPersonalInvitesParams{Now: &invite.CreatedAt, Email: invite.Email.Reveal()}))
	case invite.Kind == identity.InviteSignIn && invite.PersonID != nil:
		if err := s.q.LockInvitee(ctx, invite.PersonID.String()); err != nil {
			return storeError("take turns", err)
		}

		return done("revoke the older link", s.q.RevokeOpenSignInLinks(ctx,
			queries.RevokeOpenSignInLinksParams{Now: &invite.CreatedAt, PersonID: *invite.PersonID}))
	default:
		return nil
	}
}

func auditParams(actor uuid.UUID, entry ports.AuditEntry) (queries.AddAuditParams, error) {
	details := entry.Details
	if details == nil {
		details = map[string]string{}
	}

	encoded, err := json.Marshal(details)
	if err != nil {
		return queries.AddAuditParams{}, fmt.Errorf("encode audit details: %w", err)
	}

	return queries.AddAuditParams{ActorID: actor, Action: entry.Action, Target: entry.Target, Details: encoded}, nil
}
