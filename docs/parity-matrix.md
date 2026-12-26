# Old tests and what replaces them

The old app's tests, in [`legacy/tests`](../legacy/tests), say what it promises. None of that may be lost on the way, so
each of them is listed here under the milestone that has to answer for it. A milestone is not done while one of its rows
has nothing in the last column.

Pictures are compared by `mise run test:parity`. The rest is checked by the tests named here.

## Milestone 1: accounts, the welcome page and the shell

| Old test                 | What it checks                                                   | Now checked by                                                                                                                                          |
| ------------------------ | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `e2e/e2e_landing.py`     | The welcome page: its menu, links, cards and widths              | `welcome.spec.ts`, `public.spec.ts`, parity "Welcome". It is at `/` and the Dashboard at `/dashboard`, so nobody is sent there first any more           |
| `e2e/e2e_silver.py`      | Logo, light beams and waves                                      | `welcome.spec.ts`, parity "Welcome" and "Not found". The icons are the same files. Focus mode comes with the Classroom                                  |
| `e2e/e2e_motion.py`      | The three levels of animation, and the homepage's opening        | `welcome.spec.ts`, `motion.test.ts`. Ticks and growing cards come with the Classroom, the choice of a level with Settings                               |
| `e2e/e2e_a11y.py`        | axe-core on every page                                           | `checks.ts`, which every browser test uses, `quality/`, and `mise run test:seo`. Damaged data in the browser cannot happen: the data is in the database |
| `e2e/e2e_account.py`     | Safe changes to an account, and a way back in                    | `accounts.spec.ts`, `sign-in.spec.ts`, `flows/`, `offline.test.tsx`, `flows/passwords.spec.ts`, `api_signout_internal_test.go`                          |
| `e2e/e2e_sync.py`        | Sign-in, privacy and the same data on every device               | `accounts.spec.ts`, `api_access_security_test.go`. The data itself comes with each milestone                                                            |
| `unit/rls.test.mjs`      | The database's privacy rules                                     | `security_integration_test.go`, `sql_security_test.go`                                                                                                  |
| `unit/group.test.mjs`    | Owner and student roles, members, announcements, assigned tests  | Roles and members: `authorizer_test.go`, `api_access_security_test.go`. The rest is milestone 7                                                         |
| `unit/verify.test.mjs`   | A script for the owner to check the live database                | Not needed: the API applies its own migrations and checks the database when it starts (`database_integration_test.go`)                                  |
| `unit/errorlog.test.ts`  | Reports of problems hold nothing the person wrote                | `logger.test.ts`, `api_logs_security_test.go`. The list in Settings is milestone 6                                                                      |
| `unit/pagetitle.test.ts` | Every page has its own title                                     | `titles.spec.ts`                                                                                                                                        |
| `unit/logo.test.ts`      | The logo's shapes and colours, and that two of them share no ids | Parity "Welcome", which shows two logos, and `logo.test.tsx`                                                                                            |
| `unit/contrast.test.ts`  | The theme's colours can be read                                  | axe-core, on every page the browser tests open. The stylesheets are the old ones, unchanged; this test has to come over before `legacy/` is deleted     |

## Milestone 2: subjects, syllabuses, topics, notes and the library

It comes in two pull requests. What part A brought is checked; a row that says "Part B" is still open.

| Old test                                             | What it checks                                                              | Now checked by                                                                                                                                                                                            |
| ---------------------------------------------------- | --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `e2e/e2e_subjects.py`, `unit/subjectnumbers.test.ts` | Subjects show real numbers                                                  | Part B                                                                                                                                                                                                    |
| `e2e/e2e_pages_ux.py`                                | Subject and topic pages. The Dashboard's part is milestone 6                | Part B                                                                                                                                                                                                    |
| `e2e/e2e_topicnames.py`, `unit/topicnames.test.ts`   | A piece of a heading is shown with its heading                              | Part B                                                                                                                                                                                                    |
| `unit/topicwork.test.ts`                             | A topic finds its lectures and questions, and repeated topics can be merged | Repeated topics: `domain/syllabus/fixtures_test.go` against `syllabus-repeats`, `syllabus_series_resilience_test.go`, parity "Box about repeated topics". Lectures are milestone 4, questions milestone 5 |
| `e2e/e2e_marks.py`, `unit/assessments.test.ts`       | Marks and deadlines of a subject                                            | Part B                                                                                                                                                                                                    |
| `e2e/e2e_notes.py`, `e2e/e2e_noteimages.py`          | Notes in one place, which fetch nothing from elsewhere until asked          | Pictures from elsewhere, in the notes of a course: the Markdown tests in `shared/ui/markdown`. A person's own notes are part B                                                                            |
| `e2e/e2e_ownfiles.py`                                | A file of your own for something in the library                             | Part B                                                                                                                                                                                                    |
| `e2e/e2e_se.py`, `unit/se.test.ts`                   | Software Engineering is a whole subject                                     | Its syllabus: `received_test.go`. Its pages are part B, its questions milestone 5                                                                                                                         |

The old app had no test for reading, replacing and editing a syllabus. The new ones are `domain/syllabus` against the 678
recorded answers in `tests/fixtures/syllabus-*`, `courses.spec.ts`, `quality/courses-*.spec.ts` and `courses-pieces.spec.ts`.

## Milestone 3: the planner

`tests/fixtures` holds about 500 answers of the old planner, which the new one has to give exactly.

| Old test                                                          | What it checks                                                               |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `e2e/e2e_courseplanner.py`, `e2e/e2e_planner_ux.py`               | The planner's six sections, replanning, undo, and use on short screens       |
| `e2e/e2e_blank.py`, `unit/setup.test.ts`                          | Nothing is scheduled without the person                                      |
| `e2e/e2e_sectionplan.py`, `unit/sections.test.ts`                 | Planning by section                                                          |
| `e2e/e2e_pace.py`, `unit/pace.test.ts`                            | Your own pace, applied only when you say so                                  |
| `e2e/e2e_coursespeed.py`, `unit/coursespeed.test.ts`              | Every speed up to 4x, for all courses or for one                             |
| `e2e/e2e_ticks.py`, `unit/ticks.test.ts`, `unit/coverage.test.ts` | One record of what is done, whichever page ticked it                         |
| `unit/planchoices.test.ts`, `unit/summary.test.ts`                | The planner's choices, and the figures the Dashboard takes from it           |
| `unit/abdulbari.test.ts`, `unit/homework.test.mjs`                | The real lengths of a course, and homework beside the lectures that teach it |

## Milestone 4: the Classroom, ticks and the timer

| Old test                                                                  | What it checks                                                          |
| ------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `e2e/e2e_classroom.py`, `e2e/e2e_watch.py`, `unit/classroom.test.ts`      | The lecture player, its clock and notes, and one tick for "watched"     |
| `e2e/e2e_playlists.py`, `e2e/e2e_lectures.py`                             | Courses as playlists, and playlists of your own                         |
| `e2e/e2e_onetick.py`, `e2e/e2e_links.py`                                  | One tick counts everywhere                                              |
| `e2e/e2e_today.py`, `unit/today.test.ts`                                  | Today's lectures as one list to play                                    |
| `e2e/e2e_player.py`, `unit/playererrors.test.ts`, `unit/videoids.test.ts` | When YouTube does not simply play, and finding each lecture's own video |
| `e2e/e2e_speed.py`, `e2e/speeds.py`, `unit/playerspeed.test.ts`           | Faster than 2x, with the extension                                      |
| `e2e/e2e_myfiles.py`, `unit/lecturematch.test.ts`                         | Video files of your own, matched to lectures                            |
| `e2e/e2e_material.py`, `unit/material.test.ts`                            | The reading and the questions for a lecture                             |
| `e2e/e2e_timer.py`, `unit/studytimer.test.ts`, `unit/honest.test.ts`      | The study timer, and time that is counted once                          |

## Milestone 5: questions, practice, mock tests and exam rescue

| Old test                                                                   | What it checks                                         |
| -------------------------------------------------------------------------- | ------------------------------------------------------ |
| `e2e/e2e_books.py`, `e2e/e2e_sections.py`, `unit/books.test.ts`            | The 7,443 questions, by book, chapter and section      |
| `e2e/e2e_booktext.py`, `e2e/e2e_bookpdf.py`, `unit/booktext.test.ts`       | Questions read in your own copy of the book            |
| `e2e/e2e_bookplan.py`, `unit/homeworkbank.test.ts`                         | Book questions in reading order and in the planner     |
| `e2e/e2e_answercheck.py`, `unit/keyterms.test.ts`, `unit/practice.test.ts` | Practice, and an answer compared with the model answer |
| `e2e/e2e_mock.py`, `unit/mock.test.ts`                                     | Timed mock tests                                       |
| `e2e/e2e_rescue.py`, `unit/rescue.test.ts`                                 | The exam rescue plan                                   |
| `e2e/e2e_revision.py`, `unit/revision.test.ts`                             | What you missed comes back                             |

## Milestone 6: the Dashboard, progress, search and Settings

| Old test                                                           | What it checks                                         |
| ------------------------------------------------------------------ | ------------------------------------------------------ |
| `e2e/e2e_full.py`                                                  | The 35 workflows of the specification, from end to end |
| `e2e/e2e_icons.py`                                                 | The icons on the Dashboard's cards                     |
| `e2e/e2e_weak.py`, `unit/weak.test.ts`, `unit/studyseries.test.ts` | What to study next, and study time added up            |
| `unit/search.test.ts`                                              | Search finds what is in the planner                    |
| `e2e/e2e_backup.py`, `e2e/e2e_reset.py`, `unit/reset.test.ts`      | Backup, reset and undo                                 |
| `e2e/e2e_reminder.py`, `unit/reminder.test.ts`                     | The daily reminder                                     |
| `e2e/e2e_problems.py`, `e2e/e2e_space.py`                          | What went wrong on this device, and how full it is     |

## Milestone 7: groups and tests

| Old test           | What it checks                                            |
| ------------------ | --------------------------------------------------------- |
| `e2e/e2e_group.py` | Members, announcements, shared courses and assigned tests |

## Milestone 8: without a connection

| Old test                                                           | What it checks                                                 |
| ------------------------------------------------------------------ | -------------------------------------------------------------- |
| `e2e/e2e_offline.py`                                               | The site can be installed, and opens without a connection      |
| `e2e/e2e_datasafety.py`, `unit/merge.test.ts`, `unit/sync.test.ts` | Two tabs, two devices and signing out never lose work          |
| `e2e/e2e_reads.py`                                                 | The account is not read more often than it has to be           |
| `unit/damaged.test.ts`                                             | Saved data that cannot be read is said, and never written over |

## Left out on purpose

The older Study Planner does not come over, so neither do its tests: `e2e/e2e_oldplanner.py`, `unit/schedule.test.ts`,
`unit/lifecycle.test.ts`, `unit/links.test.ts` and `unit/review.test.ts`. `unit/fakeDate.ts` only helps the others.
