package people

import (
	"context"
	"encoding/base64"
	"fmt"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
	"uuid"

	"github.com/SamPariat/course-flow/apps/api/internal/app/check"
	"github.com/SamPariat/course-flow/apps/api/internal/app/guard"
	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// The limits of one page of people.
const (
	largestPage   = 100
	longestSearch = 100
	longestCursor = 200
)

// ListPeopleInput chooses a page.
type ListPeopleInput struct {
	Viewer access.Viewer
	Search string
	First  int
	// After is the EndCursor of the page before, or empty.
	After string
}

// Page is some of the people, newest first.
type Page struct {
	People []identity.Person
	Total  int
	// EndCursor is empty on the last page.
	EndCursor string
}

// ListPeople lists the accounts for the owner.
type ListPeople struct {
	app        ports.AppDatabase
	authorizer ports.Authorizer
}

// NewListPeople returns the use case.
func NewListPeople(app ports.AppDatabase, authorizer ports.Authorizer) *ListPeople {
	return &ListPeople{app: app, authorizer: authorizer}
}

// Execute returns one page.
func (u *ListPeople) Execute(ctx context.Context, in *ListPeopleInput) (Page, error) {
	if err := guard.Require(ctx, u.authorizer, in.Viewer, access.ActionManagePeople, access.App{}); err != nil {
		return Page{}, fmt.Errorf("list people: %w", err)
	}

	query, err := queryFor(in)
	if err != nil {
		return Page{}, fmt.Errorf("list people: %w", err)
	}

	var page Page

	err = u.app.As(ctx, in.Viewer, func(ctx context.Context, store ports.AppStore) error {
		var failed error

		if page.People, page.Total, failed = store.ListPeople(ctx, query); failed != nil {
			return fmt.Errorf("read people: %w", failed)
		}

		return nil
	})
	if err != nil {
		return Page{}, fmt.Errorf("list people: %w", err)
	}

	// One more than asked for was read, to know whether there is another page.
	if len(page.People) > in.First {
		page.People = page.People[:in.First]
		page.EndCursor = cursorAfter(&page.People[in.First-1])
	}

	return page, nil
}

func queryFor(in *ListPeopleInput) (ports.PeopleQuery, error) {
	fields := check.Range("first", in.First, 1, largestPage)

	if utf8.RuneCountInString(in.Search) > longestSearch {
		fields = append(fields, refusal.Field{Field: "search", Rule: refusal.RuleTooLong})
	}

	search := strings.TrimSpace(in.Search)
	if strings.ContainsFunc(search, unicode.IsControl) {
		fields = append(fields, refusal.Field{Field: "search", Rule: refusal.RuleFormat})
	}

	var after *ports.PeopleCursor

	if in.After != "" {
		cursor, ok := readCursor(in.After)
		if !ok {
			fields = append(fields, refusal.Field{Field: "after", Rule: refusal.RuleFormat})
		}

		after = &cursor
	}

	if len(fields) > 0 {
		return ports.PeopleQuery{}, refusal.InputError{Fields: fields}
	}

	return ports.PeopleQuery{Search: search, Limit: in.First + 1, After: after}, nil
}

func cursorAfter(person *identity.Person) string {
	place := person.JoinedAt.UTC().Format(time.RFC3339Nano) + " " + person.ID.String()

	return base64.RawURLEncoding.EncodeToString([]byte(place))
}

func readCursor(text string) (ports.PeopleCursor, bool) {
	if len(text) > longestCursor {
		return ports.PeopleCursor{JoinedAt: time.Time{}, ID: uuid.Nil()}, false
	}

	place, err := base64.RawURLEncoding.DecodeString(text)
	if err != nil {
		return ports.PeopleCursor{JoinedAt: time.Time{}, ID: uuid.Nil()}, false
	}

	when, who, found := strings.Cut(string(place), " ")
	if !found {
		return ports.PeopleCursor{JoinedAt: time.Time{}, ID: uuid.Nil()}, false
	}

	joinedAt, timeErr := time.Parse(time.RFC3339Nano, when)
	id, idErr := uuid.Parse(who)

	return ports.PeopleCursor{JoinedAt: joinedAt, ID: id}, timeErr == nil && idErr == nil
}
