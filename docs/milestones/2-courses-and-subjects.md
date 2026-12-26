# Milestone 2: courses, subjects and what is in them

Part A lets the owner and editors make courses, keep one syllabus for each subject, and add notes and links. Part B brings
over the student pages: subjects, topics, notes and the library. Each part is a pull request.

The contract is `contracts/graphql`, `internal/domain/{access,syllabus,material}` and `internal/ports` in `apps/api`. Only the
lead changes them. If something is missing or wrong, say so in your report and work around it in your own folder. The names
and comments there are part of the rules; this page holds what they do not say.

## Part A is done when

- The owner makes a course with a new subject, gives it a syllabus, a note and a link, and gives the course to a student. That
  student finds the note and the link in Classroom → Library. Nobody else does.
- An editor reaches only their own courses, and only what their switches allow, through the API and in SQL.
- Two people who edit the same syllabus or note at once never lose each other's work without being told.
- Reading, replacing and merging give the same answers as the old app (`tests/fixtures/syllabus-*`).
- The import page, the editor and the Library look like the old ones.

## Rules

### Subjects and courses

| Topic                   | Rule                                                                                                                                                                                                                                                                                             |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Subject                 | 1 name (to 80 characters), 1 short code (to 10, unique whatever its case). Courses belong to exactly one. The five of the old app are `daa`, `os`, `adc`, `se` and `cn`, with their slots 0 to 4                                                                                                 |
| Ids                     | Made from the course's name, or the subject's short code: lower case, everything but `a-z` and `0-9` becomes `_`, no `_` at either end or twice in a row, cut to 36. Nothing left: `course` or `subject`. Taken: `_2`, `_3` and so on. They never change, because CSV uploads and links use them |
| Slot                    | A new subject takes the first of the eight that no subject uses, or else the one used least                                                                                                                                                                                                      |
| New course              | Starts limited to the people it is given to. Its public page comes with hosting, so nothing public changes                                                                                                                                                                                       |
| Names                   | The same rules as people's names: no control characters, none that hide or reorder text, something visible (`format`). Spaces are trimmed first                                                                                                                                                  |
| Limiting an open course | Everybody it was not given to loses it at once. The page says so before                                                                                                                                                                                                                          |
| Deleting a course       | Not possible. It can be limited and taken from everybody                                                                                                                                                                                                                                         |

### Who may do what

|                               | Owner | Holds **material** in the course                      | Holds only tests or grades there        | Given the course               | Others    |
| ----------------------------- | ----- | ----------------------------------------------------- | --------------------------------------- | ------------------------------ | --------- |
| Open Admin → Courses          | Yes   | Yes                                                   | Yes, but there is nothing to change yet | No                             | No        |
| Details, students, editors    | Yes   | No                                                    | No                                      | No                             | No        |
| Material                      | Yes   | Yes                                                   | Published only, in the Library          | Published only, in the Library | Not found |
| Change the subject's syllabus | Yes   | Only with **material** in every course of the subject | No                                      | No                             | No        |
| Read the subject's syllabus   | Yes   | Yes                                                   | Yes                                     | Yes                            | Not found |

A course open to everyone counts as given to everybody. A person can be a student of one course and an editor of another.

**An editor may not be able to see every course of a subject.** Whoever asks "does this person hold the switch in all of
them" as that person gets a wrong yes, in Cedar and in SQL. `access.Subject.Courses` therefore has all of them, and the
database answers through functions that see all. What reaches the page has only those the person may see.

Cedar: a new entity `Subject` with its courses, and the actions `readSubject` and `editSyllabus`. A subject without a course is
the owner's alone.

### One syllabus for everybody

- **Versions.** Every change carries `baseVersion`, and is refused with `CONFLICT` when it is not the present one. The number
  goes on over a removal: `baseVersion` is 0 when there is no syllabus, and the next version is one more than the highest.
- **Reading a text** is `legacy/src/lib/syllabusParser.ts`, line for line, with codes for its sentences. Its two regular
  expressions with a look-ahead or look-behind need code in Go. Raw text is kept exactly.
- **Replacing** is `legacy/src/lib/reconcile.ts` against the present syllabus first. A topic that finds nothing there then
  takes the id of a removed one with the same title and group, compared as `reconcile` compares, if exactly one fits. The same
  goes for a topic that is added by hand, so whatever students wrote about it is there again.
- **Received documents** keep the old app's ids when the subject never had a syllabus. That is how the five are loaded. Later
  they are matched like any other text, and ids that are taken are replaced.
- **Changing by hand** is `syllabusEdit` in `legacy/src/store/actions.ts`. Line breaks and double spaces become one space.
- **Merging** makes all copies of `repeatedTopics` in `legacy/src/lib/topicWork.ts` into the first, as `mergeTopics` does, in
  one change. A copy is not deleted: it remembers what it became, so part B can show its ticks and notes with the topic that
  stayed. Undo puts the syllabus back as it was, with a new version. Any change in between ends the chance to undo.
- **A topic is never deleted from the database.** It is marked as removed.
- **Limits:** 100 units, 2,000 topics and 10,000 subtopics for each syllabus, and 300,000 characters in all its texts together. A change over them is refused with `max` on
  `change`.

### Material

| Topic              | Rule                                                                                                                                                                                                                                    |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Notes              | Markdown, to 100,000 characters, written on the page or read from a `.md`, `.markdown` or `.txt` file in the browser. Shown as the old app shows study material, with maths                                                             |
| Links              | Only `https://`, with a host and without a name or password in it. They open in a new tab with `noopener noreferrer`. The API never opens one                                                                                           |
| What the form says | "Whoever has this link may be able to open the file. Its sharing setting, for example in Google Drive, decides that, not CourseFlow."                                                                                                   |
| Pictures in notes  | A picture from another site loads only when the reader asks, as in the old app                                                                                                                                                          |
| HTML in notes      | Cleaned with DOMPurify and the settings of `legacy/src/lib/markdown.ts`. Somebody else wrote these notes, so `style`, `class`, `id` and `name` are taken out as well: with them a note could cover the page or pretend to be part of it |
| Links in notes     | Somebody else's note keeps only links with `https://`. Any other link stays as plain text. Labels, form fields, landmarks and `aria-*` are taken out too: a note must not press or name anything on the page                            |
| Order              | New ones go to the end. Restored ones too, as drafts                                                                                                                                                                                    |
| Deleted            | Gone from the Library at once. 30 days to bring it back. Older ones are purged when something in that course is deleted or its deleted list is opened                                                                                   |
| Progress           | Each student's own. It stays when the material is taken back, or the course is, and is there again afterwards                                                                                                                           |
| Switch             | With `course_material` off, students see none of it (`FEATURE_OFF`). Admin still works                                                                                                                                                  |

### Audit log

Ids and fixed words only, in the transaction of the change: `course.create`, `course.update`, `subject.create`,
`subject.update`, `course.give` and `course.take` (one entry for each person: target is the course, `person` the id),
`course.set_editor` (`person`, and each switch as `true` or `false`), `syllabus.import` (`kind`), `syllabus.change` (`change`,
such as `add_topic`), `syllabus.remove`, `syllabus.merge`, `syllabus.undo_merge`, `material.add`, `material.update`,
`material.publish`, `material.unpublish`, `material.move`, `material.delete`, `material.restore`. Never a title, a link or a text.

## Pages of part A

| Address                                      | What it is                                                                                                     |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `/admin/courses`                             | The courses, and "New course" for the owner                                                                    |
| `/admin/courses/view?id=…`                   | One course. Tabs: Details and People (owner), Syllabus and Material. The open tab is in the address (`&tab=…`) |
| `/admin/courses/syllabus?subject=…&course=…` | Import or replace, as `legacy/src/pages/SyllabusImport.tsx`. `course` is only the way back                     |
| `/classroom?tab=library`                     | The Classroom with its header and tabs. Only Library works; the others say that they are coming                |
| `/classroom/material?id=…`                   | One note to read                                                                                               |

`/admin` opens People for the owner and Courses for an editor. An editor sees no other section.

The syllabus screens carry the line "Changes reach everyone who has this subject." They take the subject's id and nothing of
Admin, because part B uses them for the subjects that students add themselves.

A field that is being saved cannot be typed in, or what was typed meanwhile is kept and offered for saving. Leaving with unsaved
work asks first.

A topic that was removed comes back with its id when an import or a new topic has the same name. The API looks at the 5,000
that were removed last. The id of a topic that was removed or merged never goes to another topic.

After `CONFLICT` the page keeps what was typed, says that somebody else changed it, and offers to load the newer version. After
a lost answer it asks for the present state before it lets anybody try again.

## Database

- `00003_courses.sql`: subjects, `catalog_courses.subject_id`, the syllabus tables, material and progress. `00002` was merged and
  is never touched again. `catalog_courses.position` gets the next number for a new course.
- `00004`: a migration in Go that loads the five received syllabi from the file in `internal/adapters/outbound/received`. It
  runs once, so it never overwrites an edit. The same package is the `ReceivedSyllabi` port. `tools/legacy-export` writes the
  file; do not edit it.
- Everything has row level security, forced where the owner of the tables has no reason to read. Students read published,
  undeleted material of courses they may see, and only their own progress. Editors write only where their switch is.
- Locks, always in this order: catalogue, people by id, course, subject, material.
- Removing a person removes their progress and their switches. What they made stays.

## Who builds what in part A

`api-builder-core` and `api-builder-platform` start together. Transport and wiring come second, when the use cases are there.

| Agent                  | First                                                                                                                    | Then                                                           |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------- |
| `api-builder-core`     | `domain/syllabus`, `domain/material`, use cases in `app/{courses,syllabuses,materials}`, the fakes, `people.Permissions` | Fixes                                                          |
| `api-builder-platform` | Migrations, queries, stores, Cedar, `received`, the new constraint formats                                               | Resolvers, wiring, the permission grid in `internal/bootstrap` |
| `web-builder-ui`       | Admin → Courses: list, details, people, material; Markdown with maths in `shared/ui`; the new formats in `codegen`       | Fixes                                                          |
| `web-builder-app`      | `features/syllabus`: import, preview, editor. `features/classroom`: header, tabs, Library, one note                      | Fixes                                                          |

`web-builder-ui` puts the syllabus tab's place in the course page, and shows there what `web-builder-app` exports from
`features/syllabus/view/subject-syllabus.tsx`: `<SubjectSyllabus subjectId importHref />`. Until that is merged it stands empty.

Working at the same time: as in [milestone 1](1-accounts.md#working-at-the-same-time).
