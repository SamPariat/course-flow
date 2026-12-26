package materials

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"time"
	"uuid"

	"github.com/SamPariat/course-flow/apps/api/internal/app/guard"
	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
	"github.com/SamPariat/course-flow/apps/api/internal/app/view"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/material"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

func invalid(field, rule string) error {
	return refusal.InputError{Fields: []refusal.Field{{Field: field, Rule: rule}}}
}

// courseOf shows a course with its subject.
func courseOf(
	ctx context.Context, store ports.AppStore, authorizer ports.Authorizer, viewer access.Viewer,
	course *access.Course,
) (view.Course, error) {
	viewing, err := view.Read(ctx, store, authorizer, viewer)
	if err != nil {
		return view.Course{}, fmt.Errorf("read subjects: %w", err)
	}

	of, err := viewing.Course(ctx, course)
	if err != nil {
		return view.Course{}, fmt.Errorf("show course: %w", err)
	}

	return of, nil
}

// shown is material with its course.
func shown(
	ctx context.Context, store ports.AppStore, authorizer ports.Authorizer, viewer access.Viewer,
	course *access.Course, one *material.Material,
) (View, error) {
	of, err := courseOf(ctx, store, authorizer, viewer, course)
	if err != nil {
		return View{}, err
	}

	return View{Material: *one, Course: of}, nil
}

// Execute returns it in the order students see it, or what was deleted, newest first. The texts of notes are not
// with it.
func (u *ListCourseMaterial) Execute(ctx context.Context, in *ListCourseMaterialInput) ([]View, error) {
	out := []View{}

	err := u.app.As(ctx, in.Viewer, func(ctx context.Context, store ports.AppStore) error {
		course, err := guard.Course(ctx, store, u.authorizer, in.Viewer, access.ActionEditCourseMaterial, in.CourseID)
		if err != nil {
			return fmt.Errorf("check the course: %w", err)
		}

		listed, err := u.listed(ctx, store, in)
		if err != nil {
			return err
		}

		of, err := courseOf(ctx, store, u.authorizer, in.Viewer, &course)
		if err != nil {
			return err
		}

		for index := range listed {
			out = append(out, View{Material: listed[index], Course: of})
		}

		return nil
	})
	if err != nil {
		return nil, fmt.Errorf("list course material: %w", guard.Store(err))
	}

	return out, nil
}

// listed reads the material, after what is too old to bring back was purged.
func (u *ListCourseMaterial) listed(
	ctx context.Context, store ports.AppStore, in *ListCourseMaterialInput,
) ([]material.Material, error) {
	var deletedSince *time.Time

	if in.Deleted {
		cutoff := u.clock().Add(-material.KeepDeleted)
		deletedSince = &cutoff

		if _, err := store.HoldMaterial(ctx, in.CourseID); err != nil {
			return nil, fmt.Errorf("hold material: %w", err)
		}

		if err := store.PurgeMaterial(ctx, in.CourseID, cutoff); err != nil {
			return nil, fmt.Errorf("purge material: %w", err)
		}
	}

	listed, err := store.ListMaterial(ctx, in.CourseID, deletedSince)
	if err != nil {
		return nil, fmt.Errorf("read material: %w", err)
	}

	return listed, nil
}

// Execute returns it with its text, also a draft or something that can still be brought back. To everybody who may not
// edit the course's material it is not found.
func (u *ReadMaterial) Execute(ctx context.Context, in ReadMaterialInput) (View, error) {
	var out View

	err := u.app.As(ctx, in.Viewer, func(ctx context.Context, store ports.AppStore) error {
		one, err := store.FindMaterial(ctx, in.ID)
		if err != nil {
			return fmt.Errorf("find material: %w", err)
		}

		course, err := guard.Course(ctx, store, u.authorizer, in.Viewer, access.ActionEditCourseMaterial, one.CourseID)
		if errors.Is(err, refusal.ErrNotAllowed) {
			return refusal.BecauseError{Refused: refusal.ErrNotFound, Cause: err}
		}

		if err != nil {
			return fmt.Errorf("check the course: %w", err)
		}

		if one.DeletedAt != nil && !one.CanBeRestored(u.clock()) {
			return refusal.ErrNotFound
		}

		out, err = shown(ctx, store, u.authorizer, in.Viewer, &course, &one)

		return err
	})
	if err != nil {
		return View{}, fmt.Errorf("read material: %w", guard.Store(err))
	}

	return out, nil
}

// seen puts each with its course, and leaves out those of a course that may not be seen.
func seen(
	ctx context.Context, store ports.AppStore, authorizer ports.Authorizer, viewer access.Viewer,
	listed []material.InLibrary,
) ([]InLibrary, error) {
	viewing, err := view.Read(ctx, store, authorizer, viewer)
	if err != nil {
		return nil, fmt.Errorf("read subjects: %w", err)
	}

	courses := map[string]view.Course{}
	out := []InLibrary{}

	for index := range listed {
		one := &listed[index]
		if !viewing.Has(one.Course.SubjectID) ||
			guard.Require(ctx, authorizer, viewer, access.ActionReadCourse, one.Course) != nil {
			continue
		}

		of, known := courses[one.Course.ID]
		if !known {
			if of, err = viewing.Course(ctx, &one.Course); err != nil {
				return nil, fmt.Errorf("show course: %w", err)
			}

			courses[one.Course.ID] = of
		}

		out = append(out, InLibrary{Material: one.Material, Course: of, Status: one.Status})
	}

	return out, nil
}

// Execute returns it by course and then in its order, without the texts of notes.
func (u *ListLibrary) Execute(ctx context.Context, in ListLibraryInput) ([]InLibrary, error) {
	own := access.Account{PersonID: in.Viewer.ID}
	if err := guard.Require(ctx, u.authorizer, in.Viewer, access.ActionReadOwnAccount, own); err != nil {
		return nil, fmt.Errorf("list library: %w", err)
	}

	var out []InLibrary

	err := u.app.As(ctx, in.Viewer, func(ctx context.Context, store ports.AppStore) error {
		listed, err := store.ListLibrary(ctx)
		if err != nil {
			return fmt.Errorf("read library: %w", err)
		}

		out, err = seen(ctx, store, u.authorizer, in.Viewer, listed)

		return err
	})
	if err != nil {
		return nil, fmt.Errorf("list library: %w", err)
	}

	return out, nil
}

// inLibrary reads one published material. One of a course that may not be seen is not found.
func inLibrary(
	ctx context.Context, store ports.AppStore, authorizer ports.Authorizer, viewer access.Viewer, id uuid.UUID,
) (InLibrary, error) {
	found, err := store.FindInLibrary(ctx, id)
	if err != nil {
		return InLibrary{}, fmt.Errorf("find in library: %w", err)
	}

	listed, err := seen(ctx, store, authorizer, viewer, []material.InLibrary{found})
	if err != nil {
		return InLibrary{}, err
	}

	if len(listed) == 0 {
		return InLibrary{}, refusal.ErrNotFound
	}

	return listed[0], nil
}

// Execute returns it, or NOT_FOUND.
func (u *ReadLibraryMaterial) Execute(ctx context.Context, in ReadLibraryMaterialInput) (InLibrary, error) {
	own := access.Account{PersonID: in.Viewer.ID}
	if err := guard.Require(ctx, u.authorizer, in.Viewer, access.ActionReadOwnAccount, own); err != nil {
		return InLibrary{}, fmt.Errorf("read library material: %w", err)
	}

	var out InLibrary

	err := u.app.As(ctx, in.Viewer, func(ctx context.Context, store ports.AppStore) error {
		var err error

		out, err = inLibrary(ctx, store, u.authorizer, in.Viewer, in.ID)

		return err
	})
	if err != nil {
		return InLibrary{}, fmt.Errorf("read library material: %w", guard.Store(err))
	}

	return out, nil
}

// Execute saves the person's own progress.
func (u *SetMaterialStatus) Execute(ctx context.Context, in *SetMaterialStatusInput) (InLibrary, error) {
	own := access.Account{PersonID: in.Viewer.ID}
	if err := guard.Require(ctx, u.authorizer, in.Viewer, access.ActionChangeOwnAccount, own); err != nil {
		return InLibrary{}, fmt.Errorf("set material status: %w", err)
	}

	known := []material.Status{material.StatusNotStarted, material.StatusInProgress, material.StatusCompleted}
	if !slices.Contains(known, in.Status) {
		return InLibrary{}, invalid("status", refusal.RuleUnknown)
	}

	var out InLibrary

	err := u.app.As(ctx, in.Viewer, func(ctx context.Context, store ports.AppStore) error {
		found, err := inLibrary(ctx, store, u.authorizer, in.Viewer, in.ID)
		if err != nil {
			return err
		}

		if err := store.SetMaterialStatus(ctx, in.ID, in.Status, u.clock()); err != nil {
			return fmt.Errorf("save status: %w", err)
		}

		found.Status = in.Status
		out = found

		return nil
	})
	if err != nil {
		return InLibrary{}, fmt.Errorf("set material status: %w", guard.Store(err))
	}

	return out, nil
}

// faults turns what the rules said about the fields into a refusal.
func faults(found []material.Fault) error {
	if len(found) == 0 {
		return nil
	}

	rules := map[material.Why]string{
		material.WhyMissing:  refusal.RuleRequired,
		material.WhyTooLong:  refusal.RuleTooLong,
		material.WhyFormat:   refusal.RuleFormat,
		material.WhyNotTaken: refusal.RuleUnknown,
	}
	fields := make([]refusal.Field, 0, len(found))

	for _, fault := range found {
		fields = append(fields, refusal.Field{Field: fault.Field, Rule: rules[fault.Why]})
	}

	return refusal.InputError{Fields: fields}
}

func textOf(text *string) string {
	if text == nil {
		return ""
	}

	return *text
}

func audit(ctx context.Context, store ports.AuditStore, action string, id uuid.UUID) error {
	entry := ports.AuditEntry{Action: action, Target: id.String(), Details: map[string]string{}}
	if err := store.AddAudit(ctx, entry); err != nil {
		return fmt.Errorf("write audit: %w", err)
	}

	return nil
}

// full refuses one more in a course that holds as much as it may. ids are what it holds, read under its lock.
func full(ids []uuid.UUID, field string) error {
	if len(ids) >= material.MostInCourse {
		return invalid(field, refusal.RuleTooLong)
	}

	return nil
}

// Execute adds a draft at the end.
func (u *AddMaterial) Execute(ctx context.Context, in *AddMaterialInput) (View, error) {
	var out View

	err := u.app.As(ctx, in.Viewer, func(ctx context.Context, store ports.AppStore) error {
		course, err := guard.Course(ctx, store, u.authorizer, in.Viewer, access.ActionEditCourseMaterial, in.CourseID)
		if err != nil {
			return fmt.Errorf("check the course: %w", err)
		}

		added, wrong := material.Check(&material.Material{
			ID: uuid.New(), CourseID: in.CourseID, Kind: in.Kind, Title: in.Title,
			URL: textOf(in.URL), Markdown: textOf(in.Markdown), Version: 1, UpdatedAt: u.clock(),
			Published: false, DeletedAt: nil,
		})
		if failed := faults(wrong); failed != nil {
			return failed
		}

		if failed := addAtEnd(ctx, store, &added); failed != nil {
			return failed
		}

		out, err = shown(ctx, store, u.authorizer, in.Viewer, &course, &added)

		return err
	})
	if err != nil {
		return View{}, fmt.Errorf("add material: %w", guard.Store(err))
	}

	return out, nil
}

// addAtEnd counts what the course holds under its lock, so that two cannot take the last place.
func addAtEnd(ctx context.Context, store ports.AppStore, added *material.Material) error {
	ids, err := store.HoldMaterial(ctx, added.CourseID)
	if err != nil {
		return fmt.Errorf("hold material: %w", err)
	}

	if failed := full(ids, "courseId"); failed != nil {
		return failed
	}

	if err := store.AddMaterial(ctx, added); err != nil {
		return fmt.Errorf("add material: %w", err)
	}

	return audit(ctx, store, "material.add", added.ID)
}

// changer is what the changes to one material share.
type changer struct {
	app        ports.AppDatabase
	authorizer ports.Authorizer
	viewer     access.Viewer
	id         uuid.UUID
}

// held is one material, with its course held.
type held struct {
	course access.Course
	one    material.Material
	// ids are what the course holds and is not deleted, in order.
	ids []uuid.UUID
	// unchanged is set by the work when there was nothing to do: then nothing is written down.
	unchanged bool
}

// allowed finds the material and asks whether the viewer may change it. A draft or a deleted one is not found by
// somebody who may not.
func (c *changer) allowed(ctx context.Context, store ports.AppStore) (access.Course, error) {
	one, err := store.FindMaterial(ctx, c.id)
	if err != nil {
		return access.Course{}, fmt.Errorf("find material: %w", err)
	}

	course, err := guard.Course(ctx, store, c.authorizer, c.viewer, access.ActionReadCourse, one.CourseID)
	if err != nil {
		return access.Course{}, fmt.Errorf("check the course: %w", err)
	}

	err = guard.Require(ctx, c.authorizer, c.viewer, access.ActionEditCourseMaterial, course)

	switch {
	case err == nil:
		return course, nil
	case !one.Published || one.DeletedAt != nil:
		return access.Course{}, refusal.BecauseError{Refused: refusal.ErrNotFound, Cause: err}
	default:
		return access.Course{}, fmt.Errorf("check permission: %w", err)
	}
}

// change runs the work on one material in one transaction, and shows what the material then is. The work reads it under
// the course's lock.
func (c *changer) change(
	ctx context.Context, action string, work func(context.Context, ports.AppStore, *held) error,
) (View, error) {
	var out View

	err := c.app.As(ctx, c.viewer, func(ctx context.Context, store ports.AppStore) error {
		course, err := c.allowed(ctx, store)
		if err != nil {
			return err
		}

		h, err := hold(ctx, store, &course, c.id)
		if err != nil {
			return err
		}

		if failed := work(ctx, store, h); failed != nil {
			return failed
		}

		if !h.unchanged {
			if failed := audit(ctx, store, action, c.id); failed != nil {
				return failed
			}
		}

		out, err = shown(ctx, store, c.authorizer, c.viewer, &course, &h.one)

		return err
	})
	if err != nil {
		return View{}, fmt.Errorf("change material: %w", guard.Store(err))
	}

	return out, nil
}

// hold takes the course's material for this transaction and reads the one again.
func hold(ctx context.Context, store ports.AppStore, course *access.Course, id uuid.UUID) (*held, error) {
	ids, err := store.HoldMaterial(ctx, course.ID)
	if err != nil {
		return nil, fmt.Errorf("hold material: %w", err)
	}

	one, err := store.FindMaterial(ctx, id)
	if err != nil {
		return nil, fmt.Errorf("find material: %w", err)
	}

	return &held{course: *course, one: one, ids: ids, unchanged: false}, nil
}

// present refuses a material that was deleted.
func present(one *material.Material) error {
	if one.DeletedAt != nil {
		return refusal.ErrNotFound
	}

	return nil
}

func save(ctx context.Context, store ports.AppStore, one *material.Material) error {
	if err := store.SaveMaterial(ctx, one); err != nil {
		return fmt.Errorf("save material: %w", err)
	}

	return nil
}

func set(into, value *string) {
	if value != nil {
		*into = *value
	}
}

// changed applies the fields that are given.
func changed(before *material.Material, in *UpdateMaterialInput) (material.Material, error) {
	next := *before

	if in.Kind != nil {
		// A note stays a note, and a link stays a link.
		if (*in.Kind == material.KindNote) != (before.Kind == material.KindNote) {
			return next, invalid("kind", refusal.RuleFormat)
		}

		next.Kind = *in.Kind
	}

	set(&next.Title, in.Title)
	set(&next.URL, in.URL)
	set(&next.Markdown, in.Markdown)

	next, wrong := material.Check(&next)

	return next, faults(wrong)
}

// Execute saves the change.
func (u *UpdateMaterial) Execute(ctx context.Context, in *UpdateMaterialInput) (View, error) {
	c := &changer{u.app, u.authorizer, in.Viewer, in.ID}

	out, err := c.change(ctx, "material.update", func(ctx context.Context, store ports.AppStore, h *held) error {
		if err := present(&h.one); err != nil {
			return err
		}

		if in.BaseVersion < 1 {
			return invalid("baseVersion", refusal.RuleTooFew)
		}

		if in.BaseVersion != h.one.Version {
			return refusal.ErrConflict
		}

		next, err := changed(&h.one, in)
		if err != nil {
			return err
		}

		if next.Kind == h.one.Kind && next.Title == h.one.Title && next.URL == h.one.URL &&
			next.Markdown == h.one.Markdown {
			h.unchanged = true

			return nil
		}

		next.Version++
		next.UpdatedAt = u.clock()
		h.one = next

		return save(ctx, store, &h.one)
	})
	if err != nil {
		return View{}, fmt.Errorf("update material: %w", err)
	}

	return out, nil
}

// Execute saves the switch.
func (u *SetMaterialPublished) Execute(ctx context.Context, in *SetMaterialPublishedInput) (View, error) {
	action := "material.unpublish"
	if in.Published {
		action = "material.publish"
	}

	c := &changer{u.app, u.authorizer, in.Viewer, in.ID}

	out, err := c.change(ctx, action, func(ctx context.Context, store ports.AppStore, h *held) error {
		if err := present(&h.one); err != nil {
			return err
		}

		if h.one.Published == in.Published {
			h.unchanged = true

			return nil
		}

		h.one.Published = in.Published

		return save(ctx, store, &h.one)
	})
	if err != nil {
		return View{}, fmt.Errorf("publish material: %w", err)
	}

	return out, nil
}

// Execute moves it one place.
func (u *MoveMaterial) Execute(ctx context.Context, in *MoveMaterialInput) (View, error) {
	c := &changer{u.app, u.authorizer, in.Viewer, in.ID}

	out, err := c.change(ctx, "material.move", func(ctx context.Context, store ports.AppStore, h *held) error {
		if err := present(&h.one); err != nil {
			return err
		}

		if in.Direction != material.Up && in.Direction != material.Down {
			return invalid("direction", refusal.RuleUnknown)
		}

		order := material.Move(h.ids, in.ID, in.Direction)
		if slices.Equal(order, h.ids) {
			h.unchanged = true

			return nil
		}

		if err := store.OrderMaterial(ctx, h.course.ID, order); err != nil {
			return fmt.Errorf("order material: %w", err)
		}

		return nil
	})
	if err != nil {
		return View{}, fmt.Errorf("move material: %w", err)
	}

	return out, nil
}

// Execute takes it from students at once, and purges what is too old to bring back.
func (u *DeleteMaterial) Execute(ctx context.Context, in DeleteMaterialInput) (View, error) {
	c := &changer{u.app, u.authorizer, in.Viewer, in.ID}

	out, err := c.change(ctx, "material.delete", func(ctx context.Context, store ports.AppStore, h *held) error {
		if err := present(&h.one); err != nil {
			return err
		}

		now := u.clock()
		h.one.DeletedAt = &now

		if err := save(ctx, store, &h.one); err != nil {
			return err
		}

		if err := store.PurgeMaterial(ctx, h.course.ID, now.Add(-material.KeepDeleted)); err != nil {
			return fmt.Errorf("purge material: %w", err)
		}

		return nil
	})
	if err != nil {
		return View{}, fmt.Errorf("delete material: %w", err)
	}

	return out, nil
}

// Execute restores it as a draft at the end.
func (u *RestoreMaterial) Execute(ctx context.Context, in RestoreMaterialInput) (View, error) {
	c := &changer{u.app, u.authorizer, in.Viewer, in.ID}

	out, err := c.change(ctx, "material.restore", func(ctx context.Context, store ports.AppStore, h *held) error {
		if !h.one.CanBeRestored(u.clock()) {
			return refusal.ErrNotFound
		}

		if err := full(h.ids, "id"); err != nil {
			return err
		}

		h.one.DeletedAt, h.one.Published = nil, false

		return save(ctx, store, &h.one)
	})
	if err != nil {
		return View{}, fmt.Errorf("restore material: %w", err)
	}

	return out, nil
}
