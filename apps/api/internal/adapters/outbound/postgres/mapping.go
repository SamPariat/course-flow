package postgres

import (
	"fmt"
	"math"

	"github.com/SamPariat/course-flow/apps/api/internal/adapters/outbound/postgres/queries"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
)

// The rows of the queries that read a whole person or invite have the same columns, so each converts to one of these.
type (
	personRow = queries.FindPersonRow
	inviteRow = queries.ListInvitesRow
)

func toPerson(row *personRow) (identity.Person, error) {
	email, err := identity.ParseEmail(row.Email)
	if err != nil {
		return identity.Person{}, fmt.Errorf("read a person's address: %w", err)
	}

	return identity.Person{
		ID:             row.ID,
		Email:          email,
		DisplayName:    row.DisplayName,
		Role:           identity.Role(row.Role),
		Status:         identity.Status(row.Status),
		TimeZone:       row.TimeZone,
		DayEndsHour:    int(row.DayEndsHour),
		EmailConfirmed: row.EmailConfirmed,
		JoinedAt:       row.CreatedAt.UTC(),
		LastSeenAt:     utc(row.LastSeenAt),
		CourseIDs:      row.CourseIds,
	}, nil
}

func toPeople[Row any](rows []Row, plain func(row *Row) personRow) ([]identity.Person, error) {
	people := make([]identity.Person, 0, len(rows))

	for index := range rows {
		row := plain(&rows[index])

		person, err := toPerson(&row)
		if err != nil {
			return nil, err
		}

		people = append(people, person)
	}

	return people, nil
}

func toInvite(row *inviteRow) (identity.Invite, error) {
	var email identity.Email

	if row.Email != nil {
		parsed, err := identity.ParseEmail(*row.Email)
		if err != nil {
			return identity.Invite{}, fmt.Errorf("read an invite's address: %w", err)
		}

		email = parsed
	}

	return identity.Invite{
		ID:          row.ID,
		Kind:        identity.InviteKind(row.Kind),
		Email:       email,
		DisplayName: text(row.DisplayName),
		Label:       text(row.Label),
		PersonID:    row.PersonID,
		CourseIDs:   row.CourseIds,
		Uses:        int(row.Uses),
		MaxUses:     int(row.MaxUses),
		CreatedAt:   row.CreatedAt.UTC(),
		ExpiresAt:   row.ExpiresAt.UTC(),
		RevokedAt:   utc(row.RevokedAt),
	}, nil
}

func text(value *string) string {
	if value == nil {
		return ""
	}

	return *value
}

// optional stores an empty text as null.
func optional(value string) *string {
	if value == "" {
		return nil
	}

	return &value
}

// count keeps a number inside what an integer column holds. The columns' own checks are far stricter.
func count(value int) int32 {
	return int32(min(max(value, 0), math.MaxInt32))
}

func hour(value int) int16 {
	return int16(min(max(value, -1), math.MaxInt16))
}
