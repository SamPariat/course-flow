// Package cedar answers who may do what, with the policies in apps/api/policies.
package cedar

import (
	"context"
	"errors"
	"fmt"

	"github.com/cedar-policy/cedar-go"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/policies"
)

const (
	typeUser    cedar.EntityType = "User"
	typeCourse  cedar.EntityType = "Course"
	typeSubject cedar.EntityType = "Subject"
	typeAccount cedar.EntityType = "Account"
	typeApp     cedar.EntityType = "App"
	typeAction  cedar.EntityType = "Action"
)

var (
	errResource = errors.New("unknown kind of resource")
	errPolicy   = errors.New("a policy could not be evaluated")
)

// Authorizer implements ports.Authorizer.
type Authorizer struct {
	policies *cedar.PolicySet
}

// New reads the policies that are built into the binary.
func New() (*Authorizer, error) {
	set, err := cedar.NewPolicySetFromBytes("courseflow.cedar", policies.Policies())
	if err != nil {
		return nil, fmt.Errorf("read policies: %w", err)
	}

	return &Authorizer{policies: set}, nil
}

// Allows implements ports.Authorizer.
func (a *Authorizer) Allows(
	_ context.Context,
	viewer access.Viewer,
	action access.Action,
	on access.Resource,
) (bool, error) {
	entities, request, err := question(viewer, action, on)
	if err != nil {
		return false, err
	}

	decision, diagnostic := cedar.Authorize(a.policies, entities, request)
	if len(diagnostic.Errors) > 0 {
		return false, errPolicy
	}

	return decision == cedar.Allow, nil
}

// question writes what is asked the way Cedar reads it: who, doing what, to what, and what is known about both.
func question(
	viewer access.Viewer,
	action access.Action,
	on access.Resource,
) (cedar.EntityMap, cedar.Request, error) {
	principal := userOf(viewer)

	resource, err := resourceOf(on)
	if err != nil {
		return nil, cedar.Request{}, err
	}

	entities := cedar.EntityMap{principal.UID: principal, resource.UID: resource}
	request := cedar.Request{
		Principal: principal.UID,
		Action:    cedar.NewEntityUID(typeAction, cedar.String(action)),
		Resource:  resource.UID,
		Context:   cedar.NewRecord(cedar.RecordMap{}),
	}

	return entities, request, nil
}

func userOf(viewer access.Viewer) cedar.Entity {
	var studies, material, tests, grades []cedar.Value

	for id, grant := range viewer.Courses {
		course := cedar.NewEntityUID(typeCourse, cedar.String(id))

		for _, held := range []struct {
			is   bool
			into *[]cedar.Value
		}{{grant.Student, &studies}, {grant.Material, &material}, {grant.Tests, &tests}, {grant.Grades, &grades}} {
			if held.is {
				*held.into = append(*held.into, course)
			}
		}
	}

	return entity(cedar.NewEntityUID(typeUser, cedar.String(viewer.ID.String())), cedar.RecordMap{
		"role":          cedar.String(viewer.Role),
		"studies":       cedar.NewSet(studies...),
		"editsMaterial": cedar.NewSet(material...),
		"managesTests":  cedar.NewSet(tests...),
		"grades":        cedar.NewSet(grades...),
	})
}

func resourceOf(on access.Resource) (cedar.Entity, error) {
	switch resource := on.(type) {
	case access.App:
		return entity(cedar.NewEntityUID(typeApp, "app"), cedar.RecordMap{}), nil
	case access.Account:
		id := cedar.String(resource.PersonID.String())

		return entity(cedar.NewEntityUID(typeAccount, id), cedar.RecordMap{
			"person": cedar.NewEntityUID(typeUser, id),
		}), nil
	case access.Course:
		return entity(cedar.NewEntityUID(typeCourse, cedar.String(resource.ID)), cedar.RecordMap{
			"visibility": cedar.String(resource.Visibility),
		}), nil
	case access.Subject:
		return subjectOf(resource), nil
	default:
		return cedar.Entity{}, errResource
	}
}

//nolint:gocritic // A pointer here reads to nilaway as one that can be nil.
func subjectOf(subject access.Subject) cedar.Entity {
	courses := make([]cedar.Value, 0, len(subject.Courses))
	open := false

	for _, course := range subject.Courses {
		courses = append(courses, cedar.NewEntityUID(typeCourse, cedar.String(course.ID)))
		open = open || course.Visibility == access.VisibilityEveryone
	}

	return entity(cedar.NewEntityUID(typeSubject, cedar.String(subject.ID)), cedar.RecordMap{
		"courses": cedar.NewSet(courses...),
		"taught":  cedar.Boolean(len(courses) > 0),
		"open":    cedar.Boolean(open),
	})
}

func entity(uid cedar.EntityUID, attributes cedar.RecordMap) cedar.Entity {
	return cedar.Entity{
		UID:        uid,
		Parents:    cedar.NewEntityUIDSet(),
		Attributes: cedar.NewRecord(attributes),
		Tags:       cedar.NewRecord(cedar.RecordMap{}),
	}
}
