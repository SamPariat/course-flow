package courses

import (
	"context"
	"fmt"
	"slices"
	"strconv"
	"uuid"

	"github.com/SamPariat/course-flow/apps/api/internal/app/check"
	"github.com/SamPariat/course-flow/apps/api/internal/app/guard"
	"github.com/SamPariat/course-flow/apps/api/internal/app/people"
	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
	"github.com/SamPariat/course-flow/apps/api/internal/app/view"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// The limits of the fields and lists.
const (
	longestCourseName  = 200
	longestSubjectName = 80
	longestShort       = 10
	mostGivenAtOnce    = 500
	mostEditors        = 100
)

// detailPerson is the key of the person in an audit entry about them.
const detailPerson = "person"

type work = func(context.Context, ports.AppStore) error

// inCourse runs the work in one transaction, after the viewer was found to be allowed the action in the course.
func inCourse(
	ctx context.Context, app ports.AppDatabase, authorizer ports.Authorizer, viewer access.Viewer,
	action access.Action, courseID string, then func(context.Context, ports.AppStore, access.Course) error,
) error {
	err := app.As(ctx, viewer, func(ctx context.Context, store ports.AppStore) error {
		course, err := guard.Course(ctx, store, authorizer, viewer, action, courseID)
		if err != nil {
			return fmt.Errorf("check the course: %w", err)
		}

		return then(ctx, store, course)
	})
	if err != nil {
		return fmt.Errorf("in the course: %w", guard.Store(err))
	}

	return nil
}

// listed shows the courses of the catalogue that keep wants, in its order. One that may not be seen is left out, as if
// it did not exist.
func listed(
	ctx context.Context, app ports.AppDatabase, authorizer ports.Authorizer, viewer access.Viewer,
	keep []access.Action,
) ([]view.Course, error) {
	own := access.Account{PersonID: viewer.ID}
	if err := guard.Require(ctx, authorizer, viewer, access.ActionReadOwnAccount, own); err != nil {
		return nil, fmt.Errorf("check permission: %w", err)
	}

	var courses []view.Course

	err := app.As(ctx, viewer, func(ctx context.Context, store ports.AppStore) error {
		stored, err := store.ListCourses(ctx)
		if err != nil {
			return fmt.Errorf("read courses: %w", err)
		}

		courses, err = shownOf(ctx, store, authorizer, viewer, stored, keep)

		return err
	})
	if err != nil {
		return nil, fmt.Errorf("read the catalogue: %w", err)
	}

	return courses, nil
}

// shownOf shows those of the courses that are wanted, with their subjects.
func shownOf(
	ctx context.Context, store ports.AppStore, authorizer ports.Authorizer, viewer access.Viewer,
	stored []access.Course, keep []access.Action,
) ([]view.Course, error) {
	viewing, err := view.Read(ctx, store, authorizer, viewer)
	if err != nil {
		return nil, fmt.Errorf("read subjects: %w", err)
	}

	courses := []view.Course{}

	for index := range stored {
		if !viewing.Has(stored[index].SubjectID) || !wanted(ctx, authorizer, viewer, &stored[index], keep) {
			continue
		}

		one, err := viewing.Course(ctx, &stored[index])
		if err != nil {
			return nil, fmt.Errorf("show course: %w", err)
		}

		courses = append(courses, one)
	}

	return courses, nil
}

// wanted is true for a course that the viewer may see and, when keep names actions, may do one of them in.
func wanted(
	ctx context.Context, authorizer ports.Authorizer, viewer access.Viewer, course *access.Course,
	keep []access.Action,
) bool {
	may := func(action access.Action) bool {
		return guard.Require(ctx, authorizer, viewer, action, *course) == nil
	}

	return may(access.ActionReadCourse) && (len(keep) == 0 || slices.ContainsFunc(keep, may))
}

// Execute returns them in the catalogue's order.
func (u *ListCourses) Execute(ctx context.Context, in ListCoursesInput) ([]view.Course, error) {
	courses, err := listed(ctx, u.app, u.authorizer, in.Viewer, nil)
	if err != nil {
		return nil, fmt.Errorf("list courses: %w", err)
	}

	return courses, nil
}

// Execute returns every course for the owner, and for an editor those with a switch.
func (u *ListManagedCourses) Execute(ctx context.Context, in ListManagedCoursesInput) ([]view.Course, error) {
	courses, err := listed(ctx, u.app, u.authorizer, in.Viewer, []access.Action{
		access.ActionAssignCourse, access.ActionEditCourseMaterial,
		access.ActionManageCourseTests, access.ActionGradeCourseTests,
	})
	if err != nil {
		return nil, fmt.Errorf("list managed courses: %w", err)
	}

	return courses, nil
}

// shown reads the course as it then stands.
func shown(
	ctx context.Context, store ports.AppStore, authorizer ports.Authorizer, viewer access.Viewer,
	course *access.Course,
) (view.Course, error) {
	viewing, err := view.Read(ctx, store, authorizer, viewer)
	if err != nil {
		return view.Course{}, fmt.Errorf("read subjects: %w", err)
	}

	one, err := viewing.Course(ctx, course)
	if err != nil {
		return view.Course{}, fmt.Errorf("show course: %w", err)
	}

	return one, nil
}

// Execute returns the course, or NOT_FOUND.
func (u *ReadCourse) Execute(ctx context.Context, in ReadCourseInput) (view.Course, error) {
	var out view.Course

	err := inCourse(ctx, u.app, u.authorizer, in.Viewer, access.ActionReadCourse, in.ID,
		func(ctx context.Context, store ports.AppStore, course access.Course) error {
			var err error

			out, err = shown(ctx, store, u.authorizer, in.Viewer, &course)

			return err
		})
	if err != nil {
		return view.Course{}, fmt.Errorf("read course: %w", err)
	}

	return out, nil
}

// Execute returns them in the order they were made.
func (u *ListSubjects) Execute(ctx context.Context, in ListSubjectsInput) ([]view.Subject, error) {
	if err := guard.Require(ctx, u.authorizer, in.Viewer, access.ActionCreateCourse, access.App{}); err != nil {
		return nil, fmt.Errorf("list subjects: %w", err)
	}

	var out []view.Subject

	err := u.app.As(ctx, in.Viewer, func(ctx context.Context, store ports.AppStore) error {
		viewing, err := view.Read(ctx, store, u.authorizer, in.Viewer)
		if err != nil {
			return fmt.Errorf("read subjects: %w", err)
		}

		out = viewing.Subjects(ctx)

		return nil
	})
	if err != nil {
		return nil, fmt.Errorf("list subjects: %w", err)
	}

	return out, nil
}

// Execute returns one page, newest first.
func (u *ListCourseStudents) Execute(ctx context.Context, in *ListCourseStudentsInput) (people.Page, error) {
	var (
		found []identity.Person
		total int
	)

	err := inCourse(ctx, u.app, u.authorizer, in.Viewer, access.ActionAssignCourse, in.CourseID,
		func(ctx context.Context, store ports.AppStore, _ access.Course) error {
			query, err := people.PageQuery(in.Search, in.First, in.After)
			if err != nil {
				return fmt.Errorf("check the page: %w", err)
			}

			if found, total, err = store.ListCourseStudents(ctx, in.CourseID, query); err != nil {
				return fmt.Errorf("read students: %w", err)
			}

			return nil
		})
	if err != nil {
		return people.Page{}, fmt.Errorf("list course students: %w", err)
	}

	return people.PageOf(append(make([]identity.Person, 0, len(found)), found...), total, in.First), nil
}

// Execute returns them by name.
func (u *ListCourseEditors) Execute(ctx context.Context, in ListCourseEditorsInput) ([]ports.CourseEditor, error) {
	var editors []ports.CourseEditor

	err := inCourse(ctx, u.app, u.authorizer, in.Viewer, access.ActionAssignCourse, in.CourseID,
		func(ctx context.Context, store ports.AppStore, _ access.Course) error {
			var err error

			if editors, err = store.ListCourseEditors(ctx, in.CourseID); err != nil {
				return fmt.Errorf("read editors: %w", err)
			}

			return nil
		})
	if err != nil {
		return nil, fmt.Errorf("list course editors: %w", err)
	}

	return append(make([]ports.CourseEditor, 0, len(editors)), editors...), nil
}

// subjectNames checks the two names of a subject.
func subjectNames(prefix, name, short string) (NewSubject, []refusal.Field) {
	name, wrong := check.Title(prefix+"name", name, longestSubjectName)
	short, more := check.Title(prefix+"short", short, longestShort)

	return NewSubject{Name: name, Short: short}, append(wrong, more...)
}

func visibilityField(visibility access.Visibility) []refusal.Field {
	if visibility == access.VisibilityAssigned || visibility == access.VisibilityEveryone {
		return nil
	}

	return []refusal.Field{{Field: "visibility", Rule: refusal.RuleUnknown}}
}

// checkedCourse trims the input and applies the rules to it.
func checkedCourse(in *CreateCourseInput) (CreateCourseInput, []refusal.Field) {
	out := *in
	if out.Visibility == "" {
		out.Visibility = access.VisibilityAssigned
	}

	name, fields := check.Title("name", out.Name, longestCourseName)
	out.Name = name
	fields = append(fields, check.Colour("colour", out.Colour)...)
	fields = append(fields, visibilityField(out.Visibility)...)

	switch {
	case out.SubjectID == nil && out.NewSubject == nil:
		fields = append(fields, refusal.Field{Field: "subjectId", Rule: refusal.RuleRequired})
	case out.SubjectID != nil && out.NewSubject != nil:
		fields = append(fields, refusal.Field{Field: "subjectId", Rule: refusal.RuleTwice})
	case out.NewSubject != nil:
		subject, wrong := subjectNames("newSubject.", out.NewSubject.Name, out.NewSubject.Short)
		out.NewSubject, fields = &subject, append(fields, wrong...)
	default:
	}

	return out, fields
}

// Execute puts the course at the end of the catalogue.
func (u *CreateCourse) Execute(ctx context.Context, in *CreateCourseInput) (view.Course, error) {
	if err := guard.Require(ctx, u.authorizer, in.Viewer, access.ActionCreateCourse, access.App{}); err != nil {
		return view.Course{}, fmt.Errorf("create course: %w", err)
	}

	checked, fields := checkedCourse(in)
	if len(fields) > 0 {
		return view.Course{}, refusal.InputError{Fields: fields}
	}

	var out view.Course

	err := u.app.As(ctx, in.Viewer, func(ctx context.Context, store ports.AppStore) error {
		// Ids and colours are chosen by looking at those there are, so only one at a time does that.
		courseIDs, subjectIDs, err := store.HoldCatalogue(ctx)
		if err != nil {
			return fmt.Errorf("hold catalogue: %w", err)
		}

		subjectID, err := subjectFor(ctx, store, &checked, subjectIDs)
		if err != nil {
			return err
		}

		course := access.Course{
			ID:   access.NewID(checked.Name, "course", courseIDs),
			Name: checked.Name, Colour: checked.Colour, Visibility: checked.Visibility, SubjectID: subjectID,
		}
		if failed := store.AddCourse(ctx, &course); failed != nil {
			return fmt.Errorf("add course: %w", failed)
		}

		if failed := audit(ctx, store, "course.create", course.ID); failed != nil {
			return failed
		}

		out, err = shown(ctx, store, u.authorizer, in.Viewer, &course)

		return err
	})
	if err != nil {
		return view.Course{}, fmt.Errorf("create course: %w", guard.Store(err))
	}

	return out, nil
}

// subjectFor returns the id of the subject of a new course, and makes the subject when it is new.
func subjectFor(
	ctx context.Context, store ports.AppStore, in *CreateCourseInput, taken []string,
) (string, error) {
	if in.NewSubject == nil {
		if _, err := store.FindSubject(ctx, *in.SubjectID); err != nil {
			return "", fmt.Errorf("find subject: %w", err)
		}

		return *in.SubjectID, nil
	}

	subjects, err := store.ListSubjects(ctx)
	if err != nil {
		return "", fmt.Errorf("list subjects: %w", err)
	}

	subject := access.Subject{
		ID:   access.NewID(in.NewSubject.Short, "subject", taken),
		Name: in.NewSubject.Name, Short: in.NewSubject.Short, Slot: access.NextSlot(subjects), Courses: nil,
	}
	if err := store.AddSubject(ctx, &subject); err != nil {
		return "", fmt.Errorf("add subject: %w", err)
	}

	return subject.ID, audit(ctx, store, "subject.create", subject.ID)
}

func audit(ctx context.Context, store ports.AuditStore, action, target string) error {
	return auditWith(ctx, store, action, target, map[string]string{})
}

func auditWith(
	ctx context.Context, store ports.AuditStore, action, target string, details map[string]string,
) error {
	if err := store.AddAudit(ctx, ports.AuditEntry{Action: action, Target: target, Details: details}); err != nil {
		return fmt.Errorf("write audit: %w", err)
	}

	return nil
}

// checkedChange trims the name and applies the rules to what is given.
func checkedChange(in *UpdateCourseInput) (UpdateCourseInput, []refusal.Field) {
	out := *in

	var fields []refusal.Field

	if in.Name != nil {
		name, wrong := check.Title("name", *in.Name, longestCourseName)
		out.Name, fields = &name, append(fields, wrong...)
	}

	if in.Colour != nil {
		fields = append(fields, check.Colour("colour", *in.Colour)...)
	}

	if in.Visibility != nil {
		fields = append(fields, visibilityField(*in.Visibility)...)
	}

	return out, fields
}

func set[T any](into, value *T) {
	if value != nil {
		*into = *value
	}
}

// Execute saves the change.
func (u *UpdateCourse) Execute(ctx context.Context, in *UpdateCourseInput) (view.Course, error) {
	var out view.Course

	err := inCourse(ctx, u.app, u.authorizer, in.Viewer, access.ActionAssignCourse, in.ID,
		func(ctx context.Context, store ports.AppStore, _ access.Course) error {
			change, fields := checkedChange(in)
			if len(fields) > 0 {
				return refusal.InputError{Fields: fields}
			}

			course, err := changeCourse(ctx, store, &change)
			if err != nil {
				return err
			}

			out, err = shown(ctx, store, u.authorizer, in.Viewer, &course)

			return err
		})
	if err != nil {
		return view.Course{}, fmt.Errorf("update course: %w", err)
	}

	return out, nil
}

// changeCourse holds the catalogue before the course is read, so that two changes do not undo each other.
func changeCourse(ctx context.Context, store ports.AppStore, change *UpdateCourseInput) (access.Course, error) {
	if _, _, err := store.HoldCatalogue(ctx); err != nil {
		return access.Course{}, fmt.Errorf("hold catalogue: %w", err)
	}

	course, err := store.FindCourse(ctx, change.ID)
	if err != nil {
		return access.Course{}, fmt.Errorf("find course: %w", err)
	}

	before := course

	set(&course.Name, change.Name)
	set(&course.Colour, change.Colour)
	set(&course.Visibility, change.Visibility)
	set(&course.SubjectID, change.SubjectID)

	if course == before {
		return course, nil
	}

	if err := store.SaveCourse(ctx, &course); err != nil {
		return access.Course{}, fmt.Errorf("save course: %w", err)
	}

	return course, audit(ctx, store, "course.update", course.ID)
}

// Execute saves both names.
func (u *UpdateSubject) Execute(ctx context.Context, in *UpdateSubjectInput) (view.Subject, error) {
	if err := guard.Require(ctx, u.authorizer, in.Viewer, access.ActionCreateCourse, access.App{}); err != nil {
		return view.Subject{}, fmt.Errorf("update subject: %w", err)
	}

	names, fields := subjectNames("", in.Name, in.Short)
	if len(fields) > 0 {
		return view.Subject{}, refusal.InputError{Fields: fields}
	}

	var out view.Subject

	err := u.app.As(ctx, in.Viewer, func(ctx context.Context, store ports.AppStore) error {
		if err := renameSubject(ctx, store, in.ID, names); err != nil {
			return err
		}

		viewing, err := view.Read(ctx, store, u.authorizer, in.Viewer)
		if err != nil {
			return fmt.Errorf("read subjects: %w", err)
		}

		if out, err = viewing.Subject(ctx, in.ID); err != nil {
			return fmt.Errorf("show subject: %w", err)
		}

		return nil
	})
	if err != nil {
		return view.Subject{}, fmt.Errorf("update subject: %w", guard.Store(err))
	}

	return out, nil
}

func renameSubject(ctx context.Context, store ports.AppStore, id string, names NewSubject) error {
	if _, _, err := store.HoldCatalogue(ctx); err != nil {
		return fmt.Errorf("hold catalogue: %w", err)
	}

	subject, err := store.FindSubject(ctx, id)
	if err != nil {
		return fmt.Errorf("find subject: %w", err)
	}

	subject.Name, subject.Short = names.Name, names.Short
	if err := store.SaveSubject(ctx, &subject); err != nil {
		return fmt.Errorf("save subject: %w", err)
	}

	return audit(ctx, store, "subject.update", subject.ID)
}

// enrol runs one change to who has a course, and shows the course.
func enrol(
	ctx context.Context, app ports.AppDatabase, authorizer ports.Authorizer, viewer access.Viewer, courseID string,
	change work,
) (view.Course, error) {
	var out view.Course

	err := inCourse(ctx, app, authorizer, viewer, access.ActionAssignCourse, courseID,
		func(ctx context.Context, store ports.AppStore, course access.Course) error {
			if err := change(ctx, store); err != nil {
				return err
			}

			var err error

			out, err = shown(ctx, store, authorizer, viewer, &course)

			return err
		})

	return out, err
}

func distinct(ids []uuid.UUID) []uuid.UUID {
	out := slices.Clone(ids)
	slices.SortFunc(out, uuid.UUID.Compare)

	return slices.Compact(out)
}

// Execute gives it to all of them or to none.
func (u *GiveCourse) Execute(ctx context.Context, in *GiveCourseInput) (view.Course, error) {
	out, err := enrol(ctx, u.app, u.authorizer, in.Viewer, in.CourseID,
		func(ctx context.Context, store ports.AppStore) error {
			switch {
			case len(in.PersonIDs) == 0:
				return refusal.InputError{Fields: []refusal.Field{{Field: "personIds", Rule: refusal.RuleRequired}}}
			case len(in.PersonIDs) > mostGivenAtOnce:
				return refusal.InputError{Fields: []refusal.Field{{Field: "personIds", Rule: refusal.RuleTooLong}}}
			default:
			}

			return giveTo(ctx, store, in.CourseID, distinct(in.PersonIDs))
		})
	if err != nil {
		return view.Course{}, fmt.Errorf("give course: %w", err)
	}

	return out, nil
}

// giveTo gives the course, and writes down those who did not have it. When all had it, nothing changes.
func giveTo(ctx context.Context, store ports.AppStore, courseID string, ids []uuid.UUID) error {
	given, err := store.GiveCourse(ctx, courseID, ids)
	if err != nil {
		return fmt.Errorf("give course: %w", err)
	}

	for _, id := range given {
		details := map[string]string{detailPerson: id.String()}
		if err := auditWith(ctx, store, "course.give", courseID, details); err != nil {
			return err
		}
	}

	return nil
}

// takeFrom takes the course from a person who has it. For anybody else nothing changes.
func takeFrom(ctx context.Context, store ports.AppStore, courseID string, id uuid.UUID) error {
	taken, err := store.TakeCourse(ctx, courseID, id)
	if err != nil {
		return fmt.Errorf("take course: %w", err)
	}

	if !taken {
		return nil
	}

	return auditWith(ctx, store, "course.take", courseID, map[string]string{detailPerson: id.String()})
}

// Execute keeps what they wrote.
func (u *TakeCourse) Execute(ctx context.Context, in *TakeCourseInput) (view.Course, error) {
	out, err := enrol(ctx, u.app, u.authorizer, in.Viewer, in.CourseID,
		func(ctx context.Context, store ports.AppStore) error {
			return takeFrom(ctx, store, in.CourseID, in.PersonID)
		})
	if err != nil {
		return view.Course{}, fmt.Errorf("take course: %w", err)
	}

	return out, nil
}

// Execute replaces the three switches. All off removes the editor.
func (u *SetCourseEditor) Execute(ctx context.Context, in *SetCourseEditorInput) (view.Course, error) {
	grant := access.CourseGrant{Student: false, Material: in.Material, Tests: in.Tests, Grades: in.Grades}

	out, err := enrol(ctx, u.app, u.authorizer, in.Viewer, in.CourseID,
		func(ctx context.Context, store ports.AppStore) error {
			person, err := store.FindPerson(ctx, in.PersonID)
			if err != nil {
				return fmt.Errorf("find person: %w", err)
			}

			if person.Role == identity.RoleOwner {
				return refusal.ErrConflict
			}

			if err := room(ctx, store, in, grant); err != nil {
				return err
			}

			if err := store.SetCourseEditor(ctx, in.CourseID, in.PersonID, grant); err != nil {
				return fmt.Errorf("set editor: %w", err)
			}

			return auditWith(ctx, store, "course.set_editor", in.CourseID, map[string]string{
				detailPerson: in.PersonID.String(),
				"material":   strconv.FormatBool(grant.Material),
				"tests":      strconv.FormatBool(grant.Tests),
				"grades":     strconv.FormatBool(grant.Grades),
			})
		})
	if err != nil {
		return view.Course{}, fmt.Errorf("set course editor: %w", err)
	}

	return out, nil
}

// room refuses one editor too many. They are counted under the catalogue lock, so that two cannot take the last place.
func room(ctx context.Context, store ports.AppStore, in *SetCourseEditorInput, grant access.CourseGrant) error {
	if !grant.Material && !grant.Tests && !grant.Grades {
		return nil
	}

	if _, _, err := store.HoldCatalogue(ctx); err != nil {
		return fmt.Errorf("hold catalogue: %w", err)
	}

	editors, err := store.ListCourseEditors(ctx, in.CourseID)
	if err != nil {
		return fmt.Errorf("read editors: %w", err)
	}

	already := slices.ContainsFunc(editors, func(e ports.CourseEditor) bool { return e.Person.ID == in.PersonID })
	if already || len(editors) < mostEditors {
		return nil
	}

	return refusal.InputError{Fields: []refusal.Field{{Field: "personId", Rule: refusal.RuleTooLong}}}
}
