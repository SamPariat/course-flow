package syllabuses

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/SamPariat/course-flow/apps/api/internal/app/check"
	"github.com/SamPariat/course-flow/apps/api/internal/app/guard"
	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
	"github.com/SamPariat/course-flow/apps/api/internal/app/view"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/syllabus"
	"github.com/SamPariat/course-flow/apps/api/internal/ports"
)

// The limits of an import.
const (
	longestText     = 200_000
	longestLabel    = 200
	longestFileName = 255
)

// mostRemovedRead is how many removed topics are looked at to give one back its id. The list grows for ever.
const mostRemovedRead = 5000

func invalid(field, rule string) error {
	return refusal.InputError{Fields: []refusal.Field{{Field: field, Rule: rule}}}
}

// inSubject runs the work in one transaction, after the viewer was found to be allowed the action on the subject.
func inSubject(
	ctx context.Context, app ports.AppDatabase, authorizer ports.Authorizer, viewer access.Viewer,
	action access.Action, subjectID string, work func(context.Context, ports.AppStore) error,
) error {
	err := app.As(ctx, viewer, func(ctx context.Context, store ports.AppStore) error {
		if _, err := guard.Subject(ctx, store, authorizer, viewer, action, subjectID); err != nil {
			return fmt.Errorf("check the subject: %w", err)
		}

		return work(ctx, store)
	})
	if err != nil {
		return fmt.Errorf("on the subject: %w", guard.Store(err))
	}

	return nil
}

// editing is one change to a subject's syllabus.
type editing struct {
	app        ports.AppDatabase
	authorizer ports.Authorizer
	viewer     access.Viewer
	subjectID  string
	// base is the version that the change was made to.
	base int
}

// hold takes the syllabus for this transaction, and refuses a change to a version that is not the present one. The
// permission is asked again: a course may have joined the subject while the transaction waited.
func (e *editing) hold(ctx context.Context, store ports.AppStore) (ports.SyllabusState, error) {
	state, err := store.HoldSyllabus(ctx, e.subjectID)
	if err != nil {
		return ports.SyllabusState{}, fmt.Errorf("hold syllabus: %w", err)
	}

	_, err = guard.Subject(ctx, store, e.authorizer, e.viewer, access.ActionEditSyllabus, e.subjectID)
	if err != nil {
		return ports.SyllabusState{}, fmt.Errorf("check the subject: %w", err)
	}

	present := 0
	if state.Current != nil {
		present = state.Current.Version
	}

	if e.base != present {
		return ports.SyllabusState{}, refusal.ErrConflict
	}

	return state, nil
}

// run checks the permission and hands the work one transaction.
func (e *editing) run(ctx context.Context, work func(context.Context, ports.AppStore) error) error {
	return inSubject(ctx, e.app, e.authorizer, e.viewer, access.ActionEditSyllabus, e.subjectID, work)
}

func (e *editing) audit(ctx context.Context, store ports.AuditStore, action string, details map[string]string) error {
	if details == nil {
		details = map[string]string{}
	}

	entry := ports.AuditEntry{Action: action, Target: e.subjectID, Details: details}
	if err := store.AddAudit(ctx, entry); err != nil {
		return fmt.Errorf("write audit: %w", err)
	}

	return nil
}

// showSubject reads the subject as the viewer sees it.
func showSubject(
	ctx context.Context, store ports.AppStore, authorizer ports.Authorizer, viewer access.Viewer, id string,
) (view.Subject, error) {
	viewing, err := view.Read(ctx, store, authorizer, viewer)
	if err != nil {
		return view.Subject{}, fmt.Errorf("read subjects: %w", err)
	}

	subject, err := viewing.Subject(ctx, id)
	if err != nil {
		return view.Subject{}, fmt.Errorf("show subject: %w", err)
	}

	return subject, nil
}

// show is the syllabus with its subject and repeats.
func show(
	ctx context.Context, store ports.AppStore, authorizer ports.Authorizer, viewer access.Viewer,
	current *syllabus.Syllabus,
) (View, error) {
	subject, err := showSubject(ctx, store, authorizer, viewer, current.SubjectID)
	if err != nil {
		return View{}, err
	}

	out := *current
	out.Units, out.Source.Readings = unitLists(out.Units), list(out.Source.Readings)

	return View{Syllabus: out, Subject: subject, Repeats: repeatLists(out.Units), Mine: nil}, nil
}

// save stores the syllabus, writes the audit log and shows what was stored.
func (e *editing) save(
	ctx context.Context, store ports.AppStore, next *syllabus.Syllabus, action string, details map[string]string,
) (View, error) {
	if err := store.SaveSyllabus(ctx, next); err != nil {
		return View{}, fmt.Errorf("save syllabus: %w", err)
	}

	if err := e.audit(ctx, store, action, details); err != nil {
		return View{}, err
	}

	return show(ctx, store, e.authorizer, e.viewer, next)
}

// Execute returns nil when the subject has none yet.
func (u *ReadSyllabus) Execute(ctx context.Context, in ReadSyllabusInput) (*View, error) {
	var out *View

	err := inSubject(ctx, u.app, u.authorizer, in.Viewer, access.ActionReadSubject, in.SubjectID,
		func(ctx context.Context, store ports.AppStore) error {
			current, err := store.FindSyllabus(ctx, in.SubjectID)
			if errors.Is(err, ports.ErrNotFound) {
				return nil
			}

			if err != nil {
				return fmt.Errorf("find syllabus: %w", err)
			}

			shown, err := show(ctx, store, u.authorizer, in.Viewer, &current)
			out = &shown

			return err
		})
	if err != nil {
		return nil, fmt.Errorf("read syllabus: %w", err)
	}

	return out, nil
}

// Execute returns none for a subject that has none.
func (u *ListReceivedSyllabi) Execute(
	ctx context.Context, in ListReceivedSyllabiInput,
) ([]syllabus.Received, error) {
	err := inSubject(ctx, u.app, u.authorizer, in.Viewer, access.ActionEditSyllabus, in.SubjectID,
		func(context.Context, ports.AppStore) error { return nil })
	if err != nil {
		return nil, fmt.Errorf("list received syllabi: %w", err)
	}

	found := list(u.received.OfSubject(in.SubjectID))
	for index := range found {
		found[index].Units = unitLists(found[index].Units)
		found[index].Source.Readings = list(found[index].Source.Readings)
	}

	return found, nil
}

// textRule is the rule that a text to be read breaks, or empty.
func textRule(text string) string {
	switch {
	case text == "":
		return refusal.RuleRequired
	case utf8.RuneCountInString(text) > longestText:
		return refusal.RuleTooLong
	case strings.ContainsRune(text, 0):
		return refusal.RuleFormat
	default:
		return ""
	}
}

func modeFields(mode syllabus.Mode) []refusal.Field {
	known := []syllabus.Mode{"", syllabus.ModeAuto, syllabus.ModeLines, syllabus.ModeParagraph, syllabus.ModeJSON}
	if slices.Contains(known, mode) {
		return nil
	}

	return []refusal.Field{{Field: "mode", Rule: refusal.RuleUnknown}}
}

// Execute saves nothing.
func (u *PreviewSyllabus) Execute(ctx context.Context, in *PreviewSyllabusInput) (syllabus.Draft, error) {
	err := inSubject(ctx, u.app, u.authorizer, in.Viewer, access.ActionEditSyllabus, in.SubjectID,
		func(context.Context, ports.AppStore) error { return nil })
	if err != nil {
		return syllabus.Draft{}, fmt.Errorf("preview syllabus: %w", err)
	}

	fields := modeFields(in.Mode)
	if rule := textRule(in.Text); rule != "" {
		fields = append(fields, refusal.Field{Field: "text", Rule: rule})
	}

	if len(fields) > 0 {
		return syllabus.Draft{}, refusal.InputError{Fields: fields}
	}

	// Reading a long text takes a moment, so it is done outside the transaction.
	draft := syllabus.Read(in.Text, in.Mode)
	draft.Units, draft.Skipped = unitLists(draft.Units), list(draft.Skipped)

	return draft, nil
}

// sourceFields checks which text or document is meant.
func sourceFields(in *ImportSyllabusInput) []refusal.Field {
	rule := ""

	switch {
	case in.Text == nil && in.ReceivedID == nil:
		rule = refusal.RuleRequired
	case in.Text != nil && in.ReceivedID != nil:
		rule = refusal.RuleTwice
	case in.Text != nil:
		rule = textRule(*in.Text)
	default:
	}

	if rule == "" {
		return nil
	}

	return []refusal.Field{{Field: "text", Rule: rule}}
}

// checkedImport trims the label and applies the rules to the input.
func checkedImport(in *ImportSyllabusInput) (ImportSyllabusInput, error) {
	out := *in
	fields := check.Range("baseVersion", in.BaseVersion, 0, int(^uint(0)>>1))
	fields = append(fields, sourceFields(in)...)
	fields = append(fields, modeFields(in.Mode)...)

	if in.Label != nil {
		label, wrong := check.Title("label", *in.Label, longestLabel)
		out.Label, fields = &label, append(fields, wrong...)
	}

	if in.FileName != nil {
		name, wrong := check.Title("fileName", *in.FileName, longestFileName)
		out.FileName, fields = &name, append(fields, wrong...)
	}

	if len(fields) > 0 {
		return out, refusal.InputError{Fields: fields}
	}

	return out, nil
}

// incoming is what is to take the place of the syllabus: its source, and units that may or may not have ids.
type incoming struct {
	source syllabus.Source
	units  []syllabus.Unit
	// received is true for a document that came with CourseFlow, whose units have the old app's ids.
	received bool
}

func (u *ImportSyllabus) incoming(in *ImportSyllabusInput) (incoming, error) {
	given := func(text *string, otherwise string) string {
		if text == nil {
			return otherwise
		}

		return *text
	}

	if in.ReceivedID != nil {
		docs := u.received.OfSubject(in.SubjectID)
		for index := range docs {
			doc := &docs[index]
			if doc.ID != *in.ReceivedID {
				continue
			}

			source := doc.Source
			source.Kind = syllabus.KindReceived
			source.Label = given(in.Label, source.Label)

			return incoming{source: source, units: doc.Units, received: true}, nil
		}

		return incoming{}, refusal.ErrNotFound
	}

	draft := syllabus.Read(*in.Text, in.Mode)

	switch {
	case draft.Problem == syllabus.ProblemTooLarge:
		return incoming{}, invalid("text", refusal.RuleTooLong)
	case draft.Problem != "" || len(draft.Units) == 0:
		return incoming{}, invalid("text", refusal.RuleFormat)
	default:
	}

	source := syllabus.Source{
		Kind: syllabus.KindPasted, Label: given(in.Label, ""), FileName: given(in.FileName, ""), RawText: *in.Text,
		Code: "", Readings: nil, ImportedAt: time.Time{},
	}

	switch {
	case draft.Mode == syllabus.ModeJSON:
		source.Kind = syllabus.KindJSON
	case source.FileName != "":
		source.Kind = syllabus.KindFile
	default:
	}

	return incoming{source: source, units: draft.Units, received: false}, nil
}

// unitsFor gives the new units their ids: those of what is in both stay, and a received document keeps the old app's
// ids of the rest, as far as no other topic has had them.
func (u *ImportSyllabus) unitsFor(
	ctx context.Context, store ports.AppStore, subjectID string, state *ports.SyllabusState, next *incoming,
) ([]syllabus.Unit, error) {
	var current []syllabus.Unit
	if state.Current != nil {
		current = state.Current.Units
	}

	removed, err := removedTopics(ctx, store, subjectID)
	if err != nil {
		return nil, err
	}

	editor := syllabus.NewEditor(u.ids)
	if !next.received {
		return editor.Replace(current, editor.Draft(next.units, current, removed), removed), nil
	}

	taken, err := store.TakenTopics(ctx, topicIDs(next.units))
	if err != nil {
		return nil, fmt.Errorf("find taken topics: %w", err)
	}

	return editor.Replace(current, editor.Received(next.units, current, removed, taken), removed), nil
}

func removedTopics(ctx context.Context, store ports.SyllabusStore, subjectID string) ([]syllabus.Topic, error) {
	removed, err := store.RemovedTopics(ctx, subjectID, mostRemovedRead)
	if err != nil {
		return nil, fmt.Errorf("read removed topics: %w", err)
	}

	return removed, nil
}

func topicIDs(units []syllabus.Unit) []string {
	var ids []string

	for index := range units {
		for inner := range units[index].Topics {
			ids = append(ids, units[index].Topics[inner].ID)
		}
	}

	return ids
}

// Execute replaces the syllabus, keeping the ids of what is in both.
func (u *ImportSyllabus) Execute(ctx context.Context, in *ImportSyllabusInput) (View, error) {
	e := &editing{u.app, u.authorizer, in.Viewer, in.SubjectID, in.BaseVersion}

	var out View

	err := e.run(ctx, func(ctx context.Context, store ports.AppStore) error {
		checked, err := checkedImport(in)
		if err != nil {
			return err
		}

		next, err := u.incoming(&checked)
		if err != nil {
			return err
		}

		state, err := e.hold(ctx, store)
		if err != nil {
			return err
		}

		units, err := u.unitsFor(ctx, store, in.SubjectID, &state, &next)
		if err != nil {
			return err
		}

		now := u.clock()
		next.source.ImportedAt = now
		saved := syllabus.Syllabus{
			SubjectID: in.SubjectID, Version: state.LastVersion + 1, Source: next.source, UpdatedAt: now,
			Edited: false, Units: units,
		}

		out, err = e.save(ctx, store, &saved, "syllabus.import", map[string]string{"kind": string(next.source.Kind)})

		return err
	})
	if err != nil {
		return View{}, fmt.Errorf("import syllabus: %w", err)
	}

	return out, nil
}

// presentOnly refuses a version below 1: there is no syllabus to change then.
func presentOnly(base int) error {
	if base < 1 {
		return invalid("baseVersion", refusal.RuleTooFew)
	}

	return nil
}

// Execute marks every topic as removed.
func (u *RemoveSyllabus) Execute(ctx context.Context, in *RemoveSyllabusInput) (view.Subject, error) {
	e := &editing{u.app, u.authorizer, in.Viewer, in.SubjectID, in.BaseVersion}

	var out view.Subject

	err := e.run(ctx, func(ctx context.Context, store ports.AppStore) error {
		if err := presentOnly(in.BaseVersion); err != nil {
			return err
		}

		if _, err := e.hold(ctx, store); err != nil {
			return err
		}

		if err := store.RemoveSyllabus(ctx, in.SubjectID, u.clock()); err != nil {
			return fmt.Errorf("remove syllabus: %w", err)
		}

		if err := e.audit(ctx, store, "syllabus.remove", nil); err != nil {
			return err
		}

		var err error

		out, err = showSubject(ctx, store, u.authorizer, in.Viewer, in.SubjectID)

		return err
	})
	if err != nil {
		return view.Subject{}, fmt.Errorf("remove syllabus: %w", err)
	}

	return out, nil
}

// refused turns what the syllabus said about a change into a refusal.
func refused(err error) error {
	wrong, ok := errors.AsType[syllabus.ChangeError](err)
	if !ok {
		return err
	}

	rules := map[syllabus.Why]string{
		syllabus.WhyMissing: refusal.RuleRequired,
		syllabus.WhyTooLong: refusal.RuleTooLong,
		syllabus.WhyTwice:   refusal.RuleTwice,
		syllabus.WhyFormat:  refusal.RuleFormat,
	}
	if rule, known := rules[wrong.Why]; known {
		return invalid(wrong.Field, rule)
	}

	return refusal.ErrNotFound
}

// startedByHand is the empty syllabus that the first change by hand starts.
func startedByHand(subjectID string, now time.Time) syllabus.Syllabus {
	return syllabus.Syllabus{
		SubjectID: subjectID, Version: 0, UpdatedAt: now, Edited: false, Units: nil,
		Source: syllabus.Source{
			Kind: syllabus.KindManual, Label: "", FileName: "", Code: "", RawText: "", Readings: nil, ImportedAt: now,
		},
	}
}

// changed returns the units with the change.
func (u *ChangeSyllabus) changed(
	ctx context.Context, store ports.AppStore, in *ChangeSyllabusInput, units []syllabus.Unit, readings []string,
) ([]syllabus.Unit, error) {
	var removed []syllabus.Topic

	// Only a new topic may take back the id of a removed one.
	if in.Change.AddTopic != nil {
		var err error

		if removed, err = removedTopics(ctx, store, in.SubjectID); err != nil {
			return nil, err
		}
	}

	out, err := syllabus.NewEditor(u.ids).Apply(units, removed, &in.Change, readings...)
	if err != nil {
		return nil, refused(err)
	}

	return out, nil
}

// Execute saves the syllabus with the change. Without a syllabus, it starts an empty one.
func (u *ChangeSyllabus) Execute(ctx context.Context, in *ChangeSyllabusInput) (View, error) {
	e := &editing{u.app, u.authorizer, in.Viewer, in.SubjectID, in.BaseVersion}

	var out View

	err := e.run(ctx, func(ctx context.Context, store ports.AppStore) error {
		state, err := e.hold(ctx, store)
		if err != nil {
			return err
		}

		now := u.clock()
		next := startedByHand(in.SubjectID, now)

		if state.Current != nil {
			next = *state.Current
		}

		if next.Units, err = u.changed(ctx, store, in, next.Units, next.Source.Readings); err != nil {
			return err
		}

		// A change that changes nothing, such as moving the first one up, leaves the version and the undo.
		if state.Current != nil && syllabus.Same(state.Current.Units, next.Units) {
			out, err = show(ctx, store, u.authorizer, in.Viewer, state.Current)

			return err
		}

		next.Version, next.UpdatedAt = state.LastVersion+1, now
		next.Edited = next.Source.Kind != syllabus.KindManual

		out, err = e.save(ctx, store, &next, "syllabus.change", map[string]string{"change": in.Change.Name()})

		return err
	})
	if err != nil {
		return View{}, fmt.Errorf("change syllabus: %w", err)
	}

	return out, nil
}

// Execute merges them all in one change. Without repeats nothing changes.
func (u *MergeRepeatedTopics) Execute(ctx context.Context, in *MergeRepeatedTopicsInput) (View, error) {
	e := &editing{u.app, u.authorizer, in.Viewer, in.SubjectID, in.BaseVersion}

	var out View

	err := e.run(ctx, func(ctx context.Context, store ports.AppStore) error {
		if err := presentOnly(in.BaseVersion); err != nil {
			return err
		}

		state, err := e.hold(ctx, store)
		if err != nil {
			return err
		}

		before := *state.Current
		next := before

		units, into := syllabus.MergeRepeats(before.Units)
		if len(into) == 0 {
			out, err = show(ctx, store, u.authorizer, in.Viewer, &before)

			return err
		}

		next.Units, next.Version, next.UpdatedAt = units, state.LastVersion+1, u.clock()
		if out, err = e.save(ctx, store, &next, "syllabus.merge", nil); err != nil {
			return err
		}

		merge := syllabus.Merge{Version: next.Version, Before: before, Into: into}
		if err := store.SaveMerge(ctx, in.SubjectID, &merge); err != nil {
			return fmt.Errorf("save merge: %w", err)
		}

		return nil
	})
	if err != nil {
		return View{}, fmt.Errorf("merge repeated topics: %w", err)
	}

	return out, nil
}

// Execute puts the syllabus back, with a new version.
func (u *UndoMerge) Execute(ctx context.Context, in *UndoMergeInput) (View, error) {
	e := &editing{u.app, u.authorizer, in.Viewer, in.SubjectID, in.BaseVersion}

	var out View

	err := e.run(ctx, func(ctx context.Context, store ports.AppStore) error {
		if err := presentOnly(in.BaseVersion); err != nil {
			return err
		}

		state, err := e.hold(ctx, store)
		if err != nil {
			return err
		}

		// Any change since the merge has given the syllabus another version.
		if state.LastMerge == nil || state.LastMerge.Version != state.Current.Version {
			return refusal.ErrConflict
		}

		next := state.LastMerge.Before
		next.Version, next.UpdatedAt = state.LastVersion+1, u.clock()

		if out, err = e.save(ctx, store, &next, "syllabus.undo_merge", nil); err != nil {
			return err
		}

		if err := store.ForgetMerge(ctx, in.SubjectID); err != nil {
			return fmt.Errorf("forget merge: %w", err)
		}

		return nil
	})
	if err != nil {
		return View{}, fmt.Errorf("undo merge: %w", err)
	}

	return out, nil
}
