package people

import (
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// PageQuery checks what was asked of a list of people, for any use case that lists some of them. It asks the store for
// one more than first, to know whether there is another page: PageOf takes it off again.
func PageQuery(search string, first int, after string) (ports.PeopleQuery, error) {
	var input ListPeopleInput

	input.Search, input.First, input.After = search, first, after

	return queryFor(&input)
}

// PageOf makes a page of what the store found with a PageQuery.
func PageOf(found []identity.Person, total, first int) Page {
	page := Page{People: found, Total: total, EndCursor: ""}

	if len(found) > first {
		page.People = found[:first]
		page.EndCursor = cursorAfter(&page.People[first-1])
	}

	return page
}
