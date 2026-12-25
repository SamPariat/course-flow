// Who may do what. Anything that no policy permits is refused.

// The owner may do everything.
@id("owner")
permit (principal, action, resource)
when { principal.role == "owner" };

// Everybody has their own account.
@id("own-account")
permit (
  principal,
  action in [Action::"readOwnAccount", Action::"changeOwnAccount"],
  resource is Account
)
when { resource.person == principal };

// A course that is open to everyone, one that was given to you, or one you help with.
@id("read-course")
permit (principal, action == Action::"readCourse", resource is Course)
when
{
  resource.visibility == "everyone" ||
  principal.studies.contains(resource) ||
  principal.editsMaterial.contains(resource) ||
  principal.managesTests.contains(resource) ||
  principal.grades.contains(resource)
};

// An editor acts only in courses where they hold the switch.
@id("edit-material")
permit (principal, action == Action::"editCourseMaterial", resource is Course)
when { principal.editsMaterial.contains(resource) };

@id("manage-tests")
permit (principal, action == Action::"manageCourseTests", resource is Course)
when { principal.managesTests.contains(resource) };

@id("grade-tests")
permit (principal, action == Action::"gradeCourseTests", resource is Course)
when { principal.grades.contains(resource) };

// A subject is read by whoever can see one of its courses.
@id("read-subject")
permit (principal, action == Action::"readSubject", resource is Subject)
when
{
  resource.open ||
  resource.courses.containsAny(principal.studies) ||
  resource.courses.containsAny(principal.editsMaterial) ||
  resource.courses.containsAny(principal.managesTests) ||
  resource.courses.containsAny(principal.grades)
};

// Its one syllabus is changed only with the material switch in every course of it. Without a course, only the owner.
@id("edit-syllabus")
permit (principal, action == Action::"editSyllabus", resource is Subject)
when { resource.taught && principal.editsMaterial.containsAll(resource.courses) };
