> Original PRD, unchanged. Where `AGENTS.md` or `docs/plan.md` ("Changes this forces to the PRD") differ, they win.

Semester Garden: Product Requirements Document
Status: Living document. Pass 1 of the design alignment is complete. Pass 2 is pending.
Owner: Jayden Hunlang Pariat (single user, B.Tech IT student)
Purpose: Specification for rebuilding the product from scratch. It describes what the product must do and how it must feel, and it does not prescribe implementation.
1. Summary
Semester Garden is a personal study planner for a university semester. It turns a pile of subjects, lectures, textbooks and practice questions into a dated plan, tracks progress against that plan, and presents progress as a garden: each subject is a plant that grows as its work gets done.
The product is built for one student working through a dense syllabus within a fixed time. It must work offline in a browser, keep the student's data private by default, and optionally sync to an account.
2. Problem

* A student has several subjects, each with many topics, lectures, reference books and question sets, and no single view of what must happen this week.
* Plans made in a spreadsheet or on paper do not adjust when a day is missed or a subject turns out to need more time.
* Watching a recorded lecture gives no record of where the student stopped, what they noted, or whether they could recall the material afterwards.
* Progress is hard to read at a glance. Workload totals alone do not show whether the semester is on track.

3. Goals

1. Show, at a glance, what to study today and whether the semester is on track.
2. Turn workload into a realistic, dated schedule based on available study hours.
3. Keep lecture study, notes, reading and practice questions in one place, linked to the topics they cover.
4. Make progress visible in a way that motivates without being noisy or gamified to the point of distraction.
5. Keep the student's data under their control, with clear backup and restore.

4. Non-goals

* Multi-user collaboration, teacher accounts, or sharing progress with others.
* Hosting or redistributing course content. The product stores links and references, not copyrighted material.
* Generating, guessing or suggesting a syllabus for any subject. The student enters or imports syllabi. The product never invents them.
* Generating resource links, book editions, lecture references or statistics. Only what the student enters or what the product can verify is shown.
* Mobile native apps. The product is a responsive web application.

5. Users
Primary user: one university student (Jayden) preparing for end-semester exams while covering a broader syllabus over a year. Uses a desktop browser most of the time and a phone for quick checks.
Characteristics the product must respect:

* Comfortable with keyboard shortcuts and dense information.
* Studies in long blocks, so timers and progress must be easy to start and stop.
* Keeps personal data private and expects to control it.

6. Core principles

* The student's data is theirs. It stays in the browser by default. Account sync is optional and opt-in. Backups are downloadable files that the student can restore.
* Honest data only. The product does not fabricate syllabi, URLs, references, editions, or statistics. Empty states say what is missing and how to add it.
* Copyright respect. Books and course videos are referenced, never reproduced. A book's content is kept as a reference (title, edition as entered, chapters or pages the student names), not as copied text.
* Plans adapt. The schedule is recomputed from remaining work and available hours. Missed sessions move forward, they do not disappear.
* Calm density. Information-rich screens with clear hierarchy, not decoration for its own sake.

7. Information model (conceptual)

* Subject: a course with a name, a short name, a flower colour, and a set of topics.
* Topic: a unit of study within a subject. It has a workload estimate, a completion state, and optional dependencies on other topics.
* Dependency: a "must come before" relation between topics. Used to order plans and show what is blocked.
* Plan: a dated schedule of sessions drawn from topics, built from a workload and a set of study hours per day.
* Session: a planned or logged block of study time for a topic. Can be started with a timer.
* Task: a one-off item to do, with an optional date and subject.
* Resource: a learning source attached to a subject. Types include video playlists (lectures), books (references), and question sets.
* Lecture: one video within a playlist resource. Holds the student's place, notes, bookmarks and recall checkpoints.
* Question set: practice questions, with difficulty and completion status.
* Preferences: name, reading options, study-hour settings, and backup and sync settings.

8. Functional requirements
8.1 Dashboard (home)
Purpose: answer "what do I do now, and am I on track?" in one screen.

* Greets the student by name (set in Settings), with the time of day, a one-line summary of today's plan, and the count of tasks or sessions due.
* Primary actions: create a new plan, and start the next session.
* Shortcuts to each main area, with counts, and keyboard hints on wide screens.
* A "Continue" list: the last lecture the student was in (with place), and recent study sessions.
* Today's tasks, with the ability to add a task and log study time.
* Garden panel: one plant per subject. The stem height and bloom reflect the share of that subject's workload completed. Each plant links to the subject. Subjects with no workload show an empty seed state with a clear label.
* Current running session, if any.
* This week's study time and what is coming up next.
* Summary totals: workload completed, workload remaining, studied this week, and the study time needed per study day to finish on schedule.
* If more than one plan exists, a list of plans with progress.

8.2 Study planner and plan creation

* Create a plan through a four-step wizard: (1) choose the subjects and books or resources it covers, (2) set the period and study hours per day, (3) review the generated workload and schedule, (4) confirm and save. Each step can be revisited before saving. Cancel discards the draft.
* Tasks can be added manually to the plan.
* Generate a plan from the entered workload. Show what fits and what does not, with the shortfall stated in hours.
* Plans show the schedule as a timeline, with sessions per day, what is overdue, and what can slide.
* Missed sessions shift forward and the schedule recalculates. The student sees the effect before accepting it.
* Plans can be marked complete or archived.

8.3 Read-and-try study plans (textbook plans)

* For a textbook-based study plan, the product produces two separate PDF documents:
   1. A syllabus-only plan covering only the material in the student's syllabus.
   2. A total plan covering the whole book or books, every section included, with no "main" or "optional" tags and no syllabus framing. It is not a beyond-the-syllabus-only file.
* The "Take the text from my PDF" action is a fixed part of the existing workflow. It is not to be changed, moved or re-labelled in future rebuilds.
* Plans are generated only from the sections the student has entered or imported. No sections are invented.

8.4 Subjects and topics

* List all subjects with progress, flower colour, and workload.
* Subject detail shows topics in their order, with completion, workload, and dependency status.
* Topic explorer (pass 2): a view of topics and their dependencies. The student can see what each topic needs first, what it unlocks, and what is blocked. Dependencies can be added or removed. Cycles are rejected with a clear message.
* Topic completion can be set manually or by logging a session.
* Linked sections: a topic can be linked to a section of a lecture, a book chapter, or a question set, so opening the topic opens the right material.

8.5 Course Classroom
Purpose: study a lecture with the student's own notes, bookmarks and recall checks, all tied to the lecture's timeline.

* Shows one lecture at a time, from the student's video playlists. The outline is grouped by unit or can be shown in order. The current lecture is marked.
* Resume: reopens the lecture the student last left, at the point they stopped. If nothing has been opened, it starts at the first unwatched lecture.
* Player: plays the lecture where the environment allows embedded video. Where embedding is not allowed, the lecture opens in its original video site at the same moment, and a manual clock stands in for the player's time.
* Lecture clock: shows the current time in the lecture. Follows the player when embedded; otherwise the student can start, stop and set it by hand.
* Notes: timestamped notes, listed in lecture order. Each can be edited or deleted. Notes are pinned to a point in time, and the student can jump to that point.
* Bookmarks: named or unnamed moments in the lecture, jumpable from a list.
* Recall checkpoints: the student writes a question at a moment in the lecture. When playback reaches that moment, a recall card appears. The student can reveal the answer, then mark it as recalled or missed, or skip. Results are kept.
* Timeline: a scrub bar showing notes, bookmarks and checkpoints as markers. A range control for jumping across the lecture.
* Progress: course progress across all its lectures, with mark-watched and previous/next controls.
* Focus mode: hides the navigation and outline so only the lecture and its tools remain. Must be easy to leave.
* Keyboard shortcuts: add a note, add a bookmark, and toggle the clock. Shown in the interface.
* Mark-watched and the lecture's state persist per lecture.

8.6 Learning resources

* Add resources of each type to a subject: lecture playlists, books, and question sets.
* For playlists: the student pastes the playlist link. The product lists the lectures it can read. It does not invent lecture names or counts.
* For books: the student enters the title, edition, and the chapters or pages they will use. The product stores these as references only. No book text is stored or shown.
* Resources can be edited or removed. Removing a resource also removes its lecture progress, notes, bookmarks and checkpoints after a clear confirmation.
* Resource reset clears resource data and lecture data together.

8.7 Question bank

* Lists question sets by subject and by difficulty.
* Filters (pass 2): filter by difficulty and by completion status, combinable with subject.
* Mark questions as attempted, completed, or needing review.
* Question content is entered or referenced by the student. The product does not generate questions.

8.8 Progress (analytics)

* Charts (pass 2):
   * Cumulative completed vs studied: the running total of workload completed against the total time studied, over time.
   * Projection: whether the current pace finishes the remaining workload by the target date, with the gap stated.
   * Heatmap: study time by day, to show consistency.
   * Topic completion: completion per subject and per topic group.
* All statistics are calculated from logged data. No estimated or benchmark figures are shown.

8.9 Settings

* Layout (pass 2): a left-hand section list, with groups for Account, You (name), Reading, Data (backup, restore, sync), and any other areas.
* You: the student's name, used on the dashboard. Saved when the field loses focus or Enter is pressed.
* Data:
   * Export a full backup file.
   * Restore from a backup file, with a check that the file is valid and a warning that restore replaces current data.
   * Reset parts of the data (resources, notes) with confirmation.
   * The last backup time is recorded and shown.
* Sync (optional): the student can sign in and turn on account sync. Sync is off by default. When off, the product says data is saved in this browser only.
* Reading and display preferences.

8.10 Command palette and search

* Global search (keyboard shortcut and visible button in the top bar) across topics, lectures, questions and plans.
* Command palette with actions such as new plan, new task, log time, and export backup.
* The top bar shows "where you are" as a trail: section, plan, subject, and lecture title where relevant.

8.11 Navigation and layout

* Wide screens: a full-height sidebar with grouped navigation:
   * Plan: Dashboard, Study Planner.
   * Study: Subjects, Learning Resources, Course Classroom, Question Bank.
   * Track: Progress, Settings.
* The sidebar shows a storage card: whether data is saved in this browser, and when the last backup happened.
* Tablet: a narrow icon rail instead of the full sidebar.
* Phone: a bottom tab bar with Today, Planner, Study, Questions and More. The bar must not cover page content or the status line.
* Keyboard shortcuts: "G" then a letter to jump to a section, shown as hints beside the nav items on wide screens.
* A status line at the foot of the page, hidden where it would collide with the phone tab bar.

9. Visual and experience requirements
9.1 Theme

* Base: near-black surfaces with a dark, slightly cool tone, for a developer-tool feel.
* Actions: electric blue for primary buttons, links, focus rings and selections. Blue is the single interactive colour.
* Garden accents:
   * Sprout green means done or complete. It is never used for anything else.
   * Each subject has its own flower colour, chosen from a fixed palette, and keeps that colour across every screen.
   * Warm accents such as marigold and violet are used sparingly for highlights and status.
* Text contrast must meet WCAG AA on all surfaces.
* A dark theme is the default. A light theme is not required in this version.

9.2 Garden visual

* The background sky is quiet: an ink gradient with soft blue glows, and faint stars and fireflies that do not compete with content.
* Plants grow and bloom with gentle motion. Motion must respect the reduced-motion setting.
* Empty subjects show a seed, with a short label. No plant is shown as a placeholder for real progress.

9.3 Interaction

* One orchestrated load sequence on the dashboard. No scattered animations on every card.
* Motion that answers an action (opening, confirming, a sliding marker) is welcome. Decorative motion is not.
* Hover and focus states are visible on every control. Keyboard focus is always visible.

9.4 Writing

* Plain, direct labels. Buttons name the action ("Save changes", "Start session").
* Errors say what went wrong and what to do next.
* Empty states are invitations to act, and say exactly what is missing.
* Sentence case throughout.

9.5 Typography

* One or two typefaces, clearly distinct, with a set type scale.
* Small uppercase labels and decorative eyebrow text are avoided.

10. Data, privacy and sync

* Data is saved in the browser by default. The product must say so clearly.
* Backup: a full export as a single file. Restore validates the file before applying. Backups record a schema version, and older backups must be upgraded on restore.
* Sync (optional): when signed in and enabled, the student's data syncs to their account. Data is private to that account. Access is restricted so that no other account can read it. Sync must be explicit to turn on and easy to turn off.
* No secrets, keys or credentials appear in the product's client-side code. Access control rules protect stored data.
* Notes, bookmarks, checkpoints and lecture positions sync along with the rest of the data when sync is on.
* The product never sends the student's data to third parties beyond the chosen sync service.

11. Accessibility

* Every interactive element is reachable by keyboard, with visible focus.
* Charts and the garden have text equivalents: each plant's subject name and percentage are readable, and charts have a table or list alternative.
* Colour is never the only signal. Done, blocked and missed states use icons or labels as well.
* Reduced-motion preference is respected throughout.
* Touch targets on phones are large enough to use with a thumb.
* Screen-reader labels are provided for the search button, navigation, tab bar, and recall cards.

12. Responsiveness

* The app works from about 360 px wide upward.
* No horizontal scrolling on phones. Long names truncate rather than push the layout wider.
* Each major screen is checked at phone, tablet and desktop widths.

13. Performance

* The first screen loads quickly on a typical laptop. Heavy screens (classroom, analytics) load on demand.
* Lecture playback and note entry never lag while typing.
* Data stays usable with a full semester's worth of subjects, topics, lectures and logged sessions.

14. Design reference

* The design was produced in a design file in stages: a design system (colours, type, spacing, components), then the screens.
* The app is being aligned to that design in passes:
   * Pass 1 (done): theme, navigation shell, dashboard, garden chart, and course classroom.
   * Pass 2 (pending): topic explorer, progress charts, four-step plan wizard, settings with a left section list, and question bank filters.
* Where the design and this document disagree, this document wins on behaviour and the design wins on look.

15. Quality bar and testing expectations
The rebuild must pass checks that prove the following:

* Data integrity: all data types round-trip through sync and backup. Restore rejects invalid files.
* Classroom: lecture state (place, notes, bookmarks, checkpoints) is kept in lecture order and survives reload and sync.
* Plans: schedules recompute correctly when a session is missed.
* Dependencies: cycles are rejected, and blocked topics show as blocked.
* Privacy: a signed-out user has no sync. A signed-in user cannot read another account's data.
* Layout: no horizontal overflow on phone widths, on every main screen.
* Navigation: every section is reachable from the sidebar, the phone tab bar and keyboard shortcuts.
* Copyright: no book text is stored or displayed. Only references are kept.
* Honesty: no screen shows invented syllabus content, invented links, invented editions, or statistics with no source.

16. Acceptance criteria for the rebuild

1. A new user can create a subject, add a topic, add a lecture playlist, and create a plan in under five minutes.
2. The dashboard tells the student today's work and whether they are on track, without opening another screen.
3. A lecture can be left and reopened at the same point, with notes, bookmarks and recall checks intact.
4. A missed session moves forward and the plan recalculates.
5. A backup can be exported, then restored on a clean browser to give the same data.
6. Sync can be turned on and off, and off means data stays in the browser.
7. All screens work at phone, tablet and desktop widths.
8. The garden, navigation and colours match the design reference.
9. The textbook plan workflow produces both PDFs described in section 8.3, and the "Take the text from my PDF" action is unchanged.

17. Open items and known gaps

* Lecture clock on an embedded-restricted host: the automatic clock-following behaviour could not be verified in the environment where it was built, because video embedding was blocked. Verify on a host that allows embedding.
* A phone-width navigation test was flaky once in the existing test set, on a book-plan scroll. Treat as a stability task.
* Pass 2 design work (topic explorer, progress charts, plan wizard, settings layout, question bank filters) is specified in section 8 and the design reference, but not yet built.
* Earlier-feature detail: this document is reconstructed from the working record of the build. Details of linked sections, the exact backup format, and the full set of resource types should be checked against the live product before rebuilding.
* Subjects in use: the product currently tracks the student's own subjects. Subject data is the student's to enter. It is not part of the product definition.

18. Glossary

* Garden: the dashboard visual where each subject is a plant that grows with completed work.
* Sprout green: the "done" colour.
* Recall checkpoint: a question the student writes for a moment in a lecture, answered from memory when playback reaches it.
* Read-and-try plan: a textbook-based study plan delivered as two PDFs (syllabus-only, and total).
* Focus mode: the classroom view with navigation hidden.
* Dependency: a must-come-before relation between two topics.
