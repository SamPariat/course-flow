package resolvers

import (
	"context"
	"fmt"
	"uuid"

	"github.com/SamPariat/course-flow/apps/api/internal/adapters/inbound/graphqlapi/model"
	"github.com/SamPariat/course-flow/apps/api/internal/app/people"
	"github.com/SamPariat/course-flow/apps/api/internal/app/view"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
)

// What more than one field does.

func (r *Resolver) viewerOf(ctx context.Context, viewer access.Viewer) (*model.Viewer, error) {
	account, err := r.People.ReadOwn.Execute(ctx, people.ReadOwnAccountInput{Viewer: viewer})
	if err != nil {
		return nil, fmt.Errorf("read the viewer: %w", err)
	}

	return toViewer(&account), nil
}

func (r *Resolver) personOf(
	ctx context.Context, viewer access.Viewer, person *identity.Person,
) (*model.Person, error) {
	all, err := r.allCourses(ctx, viewer)
	if err != nil {
		return nil, err
	}

	return toPerson(person, all), nil
}

func (r *Resolver) setStatus(ctx context.Context, id uuid.UUID, status identity.Status) (*model.Person, error) {
	viewer, err := asking(ctx)
	if err != nil {
		return nil, err
	}

	person, err := r.People.SetStatus.Execute(ctx,
		&people.SetPersonStatusInput{Viewer: viewer, PersonID: id, Status: status})
	if err != nil {
		return nil, fmt.Errorf("change the status: %w", err)
	}

	return r.personOf(ctx, viewer, &person)
}

func (r *Resolver) signOut(ctx context.Context, id uuid.UUID) (*model.Person, error) {
	viewer, err := asking(ctx)
	if err != nil {
		return nil, err
	}

	person, err := r.People.SignOut.Execute(ctx, people.SignOutPersonInput{Viewer: viewer, PersonID: id})
	if err != nil {
		return nil, fmt.Errorf("sign the person out: %w", err)
	}

	return r.personOf(ctx, viewer, &person)
}

func (r *Resolver) remove(ctx context.Context, id uuid.UUID) (uuid.UUID, error) {
	viewer, err := asking(ctx)
	if err != nil {
		return uuid.Nil(), err
	}

	removed, err := r.People.Remove.Execute(ctx, people.RemovePersonInput{Viewer: viewer, PersonID: id})
	if err != nil {
		return uuid.Nil(), fmt.Errorf("remove the person: %w", err)
	}

	return removed, nil
}

func (r *Resolver) listPeople(
	ctx context.Context, search *string, first int, after *string,
) (*model.PersonConnection, error) {
	viewer, err := asking(ctx)
	if err != nil {
		return nil, err
	}

	page, err := r.People.List.Execute(ctx, &people.ListPeopleInput{
		Viewer: viewer, Search: valueOf(search), First: first, After: valueOf(after),
	})
	if err != nil {
		return nil, fmt.Errorf("list people: %w", err)
	}

	all, err := r.allCourses(ctx, viewer)
	if err != nil {
		return nil, err
	}

	return toConnection(&page, all), nil
}

func toConnection(page *people.Page, all []view.Course) *model.PersonConnection {
	nodes := make([]*model.Person, 0, len(page.People))
	for index := range page.People {
		nodes = append(nodes, toPerson(&page.People[index], all))
	}

	return &model.PersonConnection{Nodes: nodes, Total: page.Total, EndCursor: optional(page.EndCursor)}
}
