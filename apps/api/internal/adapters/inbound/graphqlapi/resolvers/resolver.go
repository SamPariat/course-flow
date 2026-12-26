// Package resolvers turns each field of the schema into a use case. Keep them thin.
package resolvers

import (
	"context"
	"time"

	"github.com/SamPariat/course-flow/apps/api/internal/app/courses"
	"github.com/SamPariat/course-flow/apps/api/internal/app/features"
	"github.com/SamPariat/course-flow/apps/api/internal/app/invites"
	"github.com/SamPariat/course-flow/apps/api/internal/app/materials"
	"github.com/SamPariat/course-flow/apps/api/internal/app/people"
	"github.com/SamPariat/course-flow/apps/api/internal/app/refusal"
	"github.com/SamPariat/course-flow/apps/api/internal/app/syllabuses"
	"github.com/SamPariat/course-flow/apps/api/internal/domain/access"
	"github.com/SamPariat/course-flow/apps/api/internal/platform/requester"
)

// Resolver holds the use cases the resolvers call.
type Resolver struct {
	Now        func() time.Time
	Courses    CourseCases
	Syllabuses SyllabusCases
	Materials  MaterialCases
	People     PeopleCases
	Invites    InviteCases
	Flags      FlagCases
}

// CourseCases are the use cases of courses and subjects.
type CourseCases struct {
	List        *courses.ListCourses
	ListManaged *courses.ListManagedCourses
	Read        *courses.ReadCourse
	Subjects    *courses.ListSubjects
	Students    *courses.ListCourseStudents
	Editors     *courses.ListCourseEditors
	Create      *courses.CreateCourse
	Update      *courses.UpdateCourse
	UpdateName  *courses.UpdateSubject
	Give        *courses.GiveCourse
	Take        *courses.TakeCourse
	SetSwitches *courses.SetCourseEditor
}

// SyllabusCases are the use cases of syllabuses.
type SyllabusCases struct {
	Read     *syllabuses.ReadSyllabus
	Received *syllabuses.ListReceivedSyllabi
	Preview  *syllabuses.PreviewSyllabus
	Import   *syllabuses.ImportSyllabus
	Remove   *syllabuses.RemoveSyllabus
	Change   *syllabuses.ChangeSyllabus
	Merge    *syllabuses.MergeRepeatedTopics
	Undo     *syllabuses.UndoMerge
}

// MaterialCases are the use cases of notes and links.
type MaterialCases struct {
	ListCourse *materials.ListCourseMaterial
	Item       *materials.ReadMaterial
	Library    *materials.ListLibrary
	ReadOne    *materials.ReadLibraryMaterial
	Add        *materials.AddMaterial
	Update     *materials.UpdateMaterial
	Publish    *materials.SetMaterialPublished
	Move       *materials.MoveMaterial
	Delete     *materials.DeleteMaterial
	Restore    *materials.RestoreMaterial
	Status     *materials.SetMaterialStatus
}

// PeopleCases are the use cases of accounts.
type PeopleCases struct {
	ReadOwn       *people.ReadOwnAccount
	UpdateProfile *people.UpdateOwnProfile
	List          *people.ListPeople
	SetStatus     *people.SetPersonStatus
	SignOut       *people.SignOutPerson
	Remove        *people.RemovePerson
}

// InviteCases are the use cases of invites.
type InviteCases struct {
	List       *invites.ListInvites
	Revoke     *invites.RevokeInvite
	People     *invites.InvitePeople
	ClassLink  *invites.CreateClassLink
	SignInLink *invites.CreateSignInLink
	Preview    *invites.PreviewPeopleUpload
}

// FlagCases are the use cases of the switches.
type FlagCases struct {
	List            *features.ListFlags
	Set             *features.SetFlag
	SetException    *features.SetFlagException
	RemoveException *features.RemoveFlagException
}

// asking is who every field is for. The handler refuses a request without a session before it gets here.
func asking(ctx context.Context) (access.Viewer, error) {
	viewer, found := requester.From(ctx)
	if !found {
		return access.Viewer{}, refusal.ErrSignedOut
	}

	return viewer, nil
}
