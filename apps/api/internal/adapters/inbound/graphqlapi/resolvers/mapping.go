package resolvers

import (
	"cmp"
	"context"
	"fmt"
	"maps"
	"slices"
	"strings"
	"uuid"

	"github.com/SamPariat/course-flow/apps/api/internal/adapters/inbound/graphqlapi/model"
	"github.com/SamPariat/course-flow/apps/api/internal/app/courses"
	"github.com/SamPariat/course-flow/apps/api/internal/app/features"
	"github.com/SamPariat/course-flow/apps/api/internal/app/invites"
	"github.com/SamPariat/course-flow/apps/api/internal/app/people"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/feature"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
)

// This file is the one place where the domain becomes the schema's models and back.

// upper is how the schema writes the domain's fixed words: ai_grading is AI_GRADING.
func upper[Enum, Word ~string](word Word) Enum {
	return Enum(strings.ToUpper(string(word)))
}

func featureName(name model.FeatureName) feature.Name {
	return feature.Name(strings.ToLower(string(name)))
}

// optional is null for a text that is not there.
func optional(text string) *string {
	if text == "" {
		return nil
	}

	return &text
}

func valueOf(text *string) string {
	if text == nil {
		return ""
	}

	return *text
}

// allCourses reads the courses once, for everything in an answer that names some.
func (r *Resolver) allCourses(ctx context.Context, viewer access.Viewer) ([]access.Course, error) {
	all, err := r.Courses.Execute(ctx, courses.ListCoursesInput{Viewer: viewer})
	if err != nil {
		return nil, fmt.Errorf("read the courses: %w", err)
	}

	return all, nil
}

func toCourse(course access.Course) *model.Course {
	return &model.Course{
		ID:         course.ID,
		Name:       course.Name,
		Colour:     course.Colour,
		Visibility: upper[model.CourseVisibility](course.Visibility),
	}
}

func toCourses(all []access.Course) []*model.Course {
	found := make([]*model.Course, 0, len(all))
	for _, course := range all {
		found = append(found, toCourse(course))
	}

	return found
}

// chosenCourses are those of the ids, in the catalogue's order.
func chosenCourses(all []access.Course, ids []string) []*model.Course {
	found := make([]*model.Course, 0, len(ids))

	for _, course := range all {
		if slices.Contains(ids, course.ID) {
			found = append(found, toCourse(course))
		}
	}

	return found
}

func toViewer(account *people.OwnAccount) *model.Viewer {
	on := make([]model.FeatureName, 0, len(account.Features))
	for _, name := range account.Features {
		on = append(on, upper[model.FeatureName](name))
	}

	person := &account.Person

	return &model.Viewer{
		ID:          person.ID,
		DisplayName: person.DisplayName,
		Email:       person.Email.Reveal(),
		Role:        upper[model.Role](person.Role),
		TimeZone:    person.TimeZone,
		DayEndsHour: person.DayEndsHour,
		Features:    on,
		Can: &model.ViewerPermissions{
			OpenAdmin:    account.Can.OpenAdmin,
			ManagePeople: account.Can.ManagePeople,
			ManageFlags:  account.Can.ManageFlags,
		},
	}
}

func toPerson(person *identity.Person, all []access.Course) *model.Person {
	return &model.Person{
		ID:             person.ID,
		DisplayName:    person.DisplayName,
		Email:          person.Email.Reveal(),
		Role:           upper[model.Role](person.Role),
		Status:         upper[model.PersonStatus](person.Status),
		EmailConfirmed: person.EmailConfirmed,
		JoinedAt:       person.JoinedAt,
		LastSeenAt:     person.LastSeenAt,
		Courses:        chosenCourses(all, person.CourseIDs),
	}
}

func toInvite(listed *invites.ListedInvite, all []access.Course) *model.Invite {
	invite := &listed.Invite

	return &model.Invite{
		ID:          invite.ID,
		Kind:        upper[model.InviteKind](invite.Kind),
		State:       upper[model.InviteState](listed.State),
		Email:       optional(invite.Email.Reveal()),
		DisplayName: optional(invite.DisplayName),
		Label:       optional(invite.Label),
		Courses:     chosenCourses(all, invite.CourseIDs),
		Uses:        invite.Uses,
		MaxUses:     invite.MaxUses,
		CreatedAt:   invite.CreatedAt,
		ExpiresAt:   invite.ExpiresAt,
	}
}

// newInvite shows an invite with its link, the one time it can be read.
func (r *Resolver) newInvite(made *invites.NewInvite, all []access.Course) *model.NewInvite {
	listed := invites.ListedInvite{Invite: made.Invite, State: made.Invite.State(r.Now())}

	return &model.NewInvite{Invite: toInvite(&listed, all), URL: made.URL.Reveal()}
}

func toRow(row *invites.UploadRow) *model.PeopleUploadRow {
	problems := make([]model.PeopleUploadProblem, 0, len(row.Problems))
	for _, problem := range row.Problems {
		problems = append(problems, model.PeopleUploadProblem(problem))
	}

	return &model.PeopleUploadRow{
		Line:        row.Line,
		Email:       row.Email,
		DisplayName: optional(row.DisplayName),
		Courses:     toCourses(row.Courses),
		Problems:    problems,
	}
}

// toFlag shows a flag with its exceptions, in the order of the people's names.
func toFlag(flag *feature.Flag, known map[uuid.UUID]identity.Person, all []access.Course) *model.FeatureFlag {
	exceptions := make([]*model.FeatureFlagException, 0, len(flag.Exceptions))

	listed := slices.SortedFunc(maps.Values(known), byName)
	for index := range listed {
		enabled, different := flag.Exceptions[listed[index].ID]
		if different {
			exceptions = append(exceptions,
				&model.FeatureFlagException{Person: toPerson(&listed[index], all), Enabled: enabled})
		}
	}

	return &model.FeatureFlag{
		Name:       upper[model.FeatureName](flag.Name),
		Enabled:    flag.Enabled,
		Exceptions: exceptions,
		UpdatedAt:  flag.UpdatedAt,
	}
}

//nolint:gocritic // slices.SortedFunc takes values.
func byName(first, second identity.Person) int {
	return cmp.Or(strings.Compare(first.DisplayName, second.DisplayName),
		strings.Compare(first.ID.String(), second.ID.String()))
}

func (r *Resolver) flagView(
	ctx context.Context,
	viewer access.Viewer,
	view *features.View,
) (*model.FeatureFlag, error) {
	all, err := r.allCourses(ctx, viewer)
	if err != nil {
		return nil, err
	}

	return toFlag(&view.Flag, view.People, all), nil
}
