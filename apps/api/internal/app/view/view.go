// Package view is how courses and subjects look to the person asking: only what they may see, and what they may do
// with it. Every use case that names a course or a subject answers with these.
package view

import "github.com/SamPariat/course-flow/apps/api/internal/domain/access"

// CoursePermissions is what the page may offer for a course. Every use case checks again.
type CoursePermissions struct {
	// Manage is its details, students and editors.
	Manage       bool
	EditMaterial bool
}

// SubjectCourse is one course of a subject.
type SubjectCourse struct {
	Course access.Course
	Can    CoursePermissions
}

// Subject is a subject as the person asking sees it.
type Subject struct {
	ID    string
	Name  string
	Short string
	Slot  int
	// Courses are only those the person may see.
	Courses         []SubjectCourse
	CanEditSyllabus bool
}

// Course is a course as the person asking sees it, with its subject.
type Course struct {
	Course  access.Course
	Can     CoursePermissions
	Subject Subject
}
