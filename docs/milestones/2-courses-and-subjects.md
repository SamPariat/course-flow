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
- **Limits:** 100 units, 2,000 topics and 10,000 subtopics for each syllabus, and 400,000 characters in all titles together. A change over them is refused with `max` on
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

## Part B is done when

- A student sees the subjects of their courses without doing anything, ticks topics, writes notes and study material, keeps marks
  and a library of their own, and finds all of it again on another device.
- They add a subject of their own, import its syllabus and change it, and nobody else can read or change any of it, the owner
  included.
- The owner edits, removes, merges, undoes and replaces the shared syllabus under 100 students, and nothing they wrote is lost.
- Each page below looks like the old one at all three sizes, filled, empty and with errors.

The contract is `contracts/graphql/{study,resources}.graphqls`, `internal/domain/study` and `internal/ports/study.go`.

## Rules of part B

### Subjects of a student

| Topic               | Rule                                                                                                                                                                                                           |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Which               | Those of every course the person may see, as student, as editor, or because it is open to everyone, and those they added. Worked out each time, never copied. The owner has every subject with a course        |
| Rename, order       | For themselves only. A shared subject has its own name in Admin and for everybody else                                                                                                                         |
| Delete a shared one | Everything they recorded, wrote and added in it is gone, and it stays hidden. Adding its short code again (their name for it or the shared one, whatever the case) brings it back empty, under its shared name |
| Delete their own    | With its syllabus                                                                                                                                                                                              |
| Lose the course     | The subject and all in it disappear from the pages, and are kept. They are there again with the course                                                                                                         |
| Their own           | `access.Subject.OwnerID` is set. The id is random, `my_` and 20 characters. Two may have the same short code, also that of a shared one                                                                        |
| Its syllabus        | The same use cases as for a shared one: import, change, merge, undo, remove. No received documents. **No audit entry:** the audit log is for Admin                                                             |

**The owner's rule in Cedar allows everything**, so a `forbid` has to keep everybody but the person from a subject with
`OwnerID`, with every action. In SQL the owner has no way to them either: `is_owner()` may only open rows without an owner.
Admin's lists and `HoldCatalogue` never show one.

### What hangs on a topic

Status, priority, estimate, review and bookmark are one row for each person and topic; note and study material are one row each,
with a version that never goes back.

- **A removed topic** is in no list, and `studyTopic` answers `NOT_FOUND`. Its rows stay, and are there again when it comes back.
- **A merged topic** answers as the one it became, over every step of a chain (A became B, B became C). Nothing is copied when an
  editor merges, so Undo has nothing to put back.
- **What the kept topic shows** is worked out when it is read, by one rule for each part: a copy counts as long as the part was
  not written under the kept topic **after** the merge. Whoever writes after the merge has seen both, and writes the whole.
  Parts are joined as `mergeTopics` in `legacy/src/store/actions.ts` does: the furthest status, both notes with an empty line
  between them, and for the rest the kept topic's, or else the first copy's that has one. The version of a note or of study
  material is the sum of those that count, and a change saves that sum plus one.
- **Estimate:** 30 minutes and 10 for each subtopic, from today's syllabus, until the person sets one. Setting the same again
  changes nothing.
- **Review** is `topicReview` in `legacy/src/lib/review.ts`. A day is the person's: their time zone, and the hour their day ends.
- **Study material:** parts that are empty are dropped as `save` in `legacy/src/pages/TopicEdit.tsx` does. A related topic that is
  not theirs is refused with `NOT_FOUND`.

### Marks, library and bookmarks

- Marks follow `legacy/src/lib/assessments.ts`, with two decimals.
- A resource's subject, unit and topic have to be the person's, and the unit and topic in that subject. A unit that is gone is
  forgotten. A topic that was removed is not shown, and one that was merged shows as the one it became.
- Which fields a type has is `TYPE_FIELDS` in `legacy/src/components/resources/resourceMeta.ts`. A playlist's status follows from
  its videos as in `patchVideos`.
- A text such as "Paging 14:32" is read in the browser (`legacy/src/lib/duration.ts`), because it shows what it read while
  somebody types. The API takes seconds.
- Ticking a video of a playlist here ticks nothing else. The planner and the player come later.

### On the person's device

A file of theirs for a resource (up to 25 MB) and a picture of a diagram stay in the browser (IndexedDB), under the id of the
resource or diagram **and of the person**, as `legacy/src/lib/ownFiles.ts` does. Signing out removes them. HTML and SVG are
downloaded, never opened inside the app. On another device a line says that the picture is on the device it was added on, and
the file's name is shown without a link.

### Logs and audit

Nothing of a student goes to the audit log. Names, titles, notes, file names and links never go to a log.

## Pages of part B

| Address                                        | What it is                                                                                                           |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `/subjects`                                    | The subjects as cards. `?new=1` opens the window to add one                                                          |
| `/subjects/view?id=…`                          | One subject: Units and topics, Marks and deadlines (`&tab=marks`), Source (`&tab=source`). `&unit=…` opens that unit |
| `/subjects/import?id=…`                        | The import page of part A, with the student's way back. `&doc=…` and `&source=paste` as in the old app               |
| `/topics`                                      | All topics, with the old app's filters in the address                                                                |
| `/topics/view?id=…`                            | One topic. `&notes=1` puts the cursor in the note                                                                    |
| `/topics/edit?id=…`                            | Write study material                                                                                                 |
| `/classroom?tab=notes`, `library`, `bookmarks` | Notes, the library with the person's own things beside the course's, and bookmarks                                   |

**What stands there until later**

| Part                                                                          | Until then                                                                                                 |
| ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Hours, the next lecture, play buttons                                         | "No lectures are set up for this subject", as in the old app before courses are set up. Milestones 3 and 4 |
| A topic's lectures and homework, notes on a lecture                           | Left out. Milestone 4                                                                                      |
| Questions of a topic and a unit, bookmarked questions, the exam rescue button | Left out. Milestone 5                                                                                      |
| Date of an exam from the planner                                              | "Add your exam date", as in the old app without one. Milestone 3                                           |
| Description, difficulty and "study after" of a topic                          | The old app has no screen left that sets them. They come with the backup file in milestone 6               |

**Different on purpose**

- Edit syllabus, Replace, Remove, Merge and "Review and import" are there only for whoever may edit the syllabus. For a shared
  subject the line "Changes reach everyone who has this subject." stands with them.
- The question before deleting a shared subject says that the subject stays for the others, and how to get it back.
- A topic can be bookmarked nowhere in the old app any more; those that are can be removed. The same here.

**Notes** are saved 0.6 seconds after typing stops, and when the page is left. After `CONFLICT` nothing is lost: the page shows both
texts, and the person takes one or both. After a lost answer it asks for the present state before it tries again.

**A tick shows at once** and goes back if the API refuses it.

## Database of part B

`00005_subjects.sql`. `subjects` gets `owner_id` (deleted with the person), and short codes are unique among shared ones only.
`topics` gets `source`, `syllabuses` gets `received_id`; the five that are seeded get both, also when they were changed since.
New: `my_subjects` (name, short, position, hidden), `topic_states`, `topic_notes`, `study_material`, `work`, `resources`,
`playlist_videos` and `material_bookmarks`.

- All of them: forced row level security, `user_id = uid()`, for active people. Writing needs a subject that is theirs now.
- The functions `readable_subjects` and `editable_subjects` know own subjects. Look at everything that uses them, above all
  `subject_courses`, `taken_topics` (now everybody may ask it: look whether it says too much) and the audit policy.
- `HoldStudy` takes the person's own row where people come in the order of locks.
- Removing a person removes all of it. Lists read everything of a person with a fixed number of statements.

## Who builds what in part B

Contracts are the lead's. Everybody starts together; the website builds on made-up answers until the API is there.

| Agent                  | What                                                                                                                                           |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `api-builder-core`     | `domain/study`, the use cases in `app/study` and `app/resources`, fakes, own subjects in `app/syllabuses`, `source` in the parser              |
| `api-builder-platform` | `00005`, stores, Cedar, resolvers with one load for each list, limits and cost, the formats `WEB_URL` and `DAY`, wiring, the permission grid   |
| `web-builder-app`      | `/subjects`, `/topics` and what is under them                                                                                                  |
| `web-builder-ui`       | The Classroom's Notes, Library and Bookmarks, files on the device in `shared/`, the new formats in `codegen`, the question of `provider` below |

**The structured data of a public course** names its teacher or channel as `provider` where the catalogue has one, and nothing
where it does not. CourseFlow does not offer those courses, so it never names itself.
