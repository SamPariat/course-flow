# CourseFlow

A minimal academic workspace in the style of a code editor: subjects, units and topics with reading-hour estimates, the learning resources you add yourself, and study plans that schedule the workload across the days you have. Time you actually study is tracked separately from the estimated workload, so progress is always counted in hours of work completed, never twice.

React 19, Vite 7, TypeScript, Tailwind CSS 4, React Router 7 (hash routing), Lucide icons, Recharts, KaTeX and Markdown. Optional account sync with Supabase (PostgreSQL with Row Level Security); without it, data stays in the browser.

## Run it

```bash
npm ci
npm run dev        # development server
npm run build      # type-check and build to dist/
npm run preview    # serve the built app on http://localhost:4173
```

`dist/` is plain static files with relative paths and hash routes, so it runs from any static host or folder.

- **This device only:** build without the Supabase variables. Everything is saved in the browser; Settings → Your data exports and restores JSON backups.
- **Private, on several devices (Vercel + Supabase):** see [SETUP.md](SETUP.md). You and the friends you add sign in; each account's data is private to it and enforced by the database, not just the sign-in screen.

## What is where

| Section | What it does |
|---|---|
| Dashboard (start page) | The next lecture with **Play lecture**; one line of figures (hours watched, studied this week, days in a row, what there is to catch up); **Today’s lectures**, each with **Mark done** and Undo; what is coming up, with exams and deadlines; the week; where you left off; your courses; what is due for review; study time and a month calendar. A warning shows when a course would finish after its exam. With nothing set up it shows one step: set up your courses. |
| Course Classroom | One lecture at a time from your playlists: the player (on a copy you host yourself) or a link that opens YouTube at your place; a **lecture clock** that follows the player where it plays on the page and otherwise runs alongside the video; a timeline with your notes, bookmarks and checkpoints; **timestamped notes**, **bookmarks** (`B`) and **recall checkpoints**, questions you set yourself that appear when the clock reaches them (Reveal, then I recalled it or I missed it); the playlist's outline by unit or in order; previous, mark watched, next; course progress; focus mode. It reopens the lecture you were last in, at your place. Nothing in it is written for you: notes, bookmarks and checkpoints are yours. |
| Course Planner | Three tabs. **Day**: today’s lectures, homework, and the hours of the day to place them in; missed days and late exams are asked about here only. **Weeks**: day by day, a month, or by book section (time from your primary book’s pages, at a depth you pick). **Setup**: courses, speeds, hours, exam dates, days off, and whether each day follows lectures or book sections. A course can be cut to **Syllabus only** (off to begin with; it shows what it would leave out and save first). The plan is part of the full backup (More → Download a full backup, or Settings) and syncs with your account. |
| Subjects | A card per subject with the hours of lectures left. A subject opens on its next lecture, then its units and topics, each with **Mark done**. A topic’s page finds the lectures, book questions and homework that carry its name. Topics listed twice can be merged, keeping ticks and notes. |
| Subjects → All topics | Every topic, filterable by subject, status and priority, with its workload. |
| Course Classroom | One page for everything you learn from, with four tabs: **Watch** (the lecture player: outline, timestamped notes, bookmarks, recall checkpoints), **Playlists** (a subject dropdown; each playlist's lectures grouped by syllabus unit or in playlist order, with length, topics, a tick box, **Play** and a link to YouTube; topics can be changed), the **Library** of every resource (lectures, playlists, books, PDFs, question sets, revision and custom items) and **Bookmarks**. The ADC playlist you sent (Communication Systems \| Crash course, 31 lectures) is added once; everything else is added by you. Learning Resources is no longer a page: `/resources` and `/bookmarks` redirect here. |
| Study Planner (retired) | No longer in the top bar, command menu, dashboard or search results. **Course Planner** is the only planner. The old `/planner` pages and their code still exist, reachable by address only, so earlier plans and the tests are intact (each page says it is the older planner and links to Course Planner); delete `src/pages/Planner.tsx`, `PlanNew.tsx` and `src/components/planner/` to remove them for good. |
| Question Bank (Questions and Practice tabs) | Your own questions and attempts. Every question printed in your OS, CN, DAA, ADC and SE books (7,443 in 15 books) is added once, on first opening; **From your books** takes a book's questions out or puts them back (whole book or syllabus sections). The bank opens **By section**: a tab per subject, then each book, its chapters and their sections in reading order, with counts and how many you have tried; a section opens its questions, and **← Back to sections** returns to the same place. Your own questions are a group of their own. Every question, section and chapter has a tick box: one click marks it done, another marks it not done again (a section's box is half-ticked when some of its questions are done). Ticks are kept in the question's history as "Marked done" / "Marked not done" (attempt modes `mark` and `unmark`), so answers are never deleted and nothing changes in the database schema; they count as done in plans and progress but not in answer accuracy. **All questions** is the full list with filters, sorted **As in your books**: book by book, section by section, in reading order. On a book question's page: Previous / Next question (← → keys), a Section list to jump to, **Got it** and **Missed it** (a miss comes back for review), and in the PDF a Go to page box; the PDF follows the question. |
| Progress | One line of figures, study time for the last 14 days (press a day to see it), hours planned and studied by week, what to study next, and one row per subject. Suggestions from your timed work are under **Estimates and actual time**. |
| Settings | A search box for settings; your name, when your study day ends, reminders, animations, reading, syllabi, YouTube speed, backup and restore, spreadsheet export (lectures and homework too), reset. |

## Study tools

| Tool | Where | What it does, and its limits |
|---|---|---|
| Marks and deadlines | A subject's page | Assignments and tests with due dates and marks. Due dates show on the Dashboard. |
| Exam rescue plan | A subject's Marks tab, or search "rescue" | From the exam date, hours a day and unit marks: what to study deeply, normally, skim or leave out, day by day. The hours are estimates, and the choice is only as good as the marks you enter. |
| Study next | Progress | Three things to revisit, from wrong answers, missed recall checkpoints and skipped units. |
| For this lecture | Course Classroom | The book pages and questions that go with the lecture, where the course lists them. |
| Your pace | Course Planner → Sections | **Time it** on a section. After three finished, timed sections in a course it offers your pace; estimates change only if you accept. |
| Answer check | Question Bank | Lists points of the model answer (or your topic notes) your written answer may have missed. It compares words, not meaning, and is not a grade. Nothing is sent anywhere. |
| Daily reminder | Settings → Reminders | A notification while the app is open, and a calendar file for when it is not. There is no e-mail or push reminder: both need a server. |
| Offline and install | Automatic in the built site over https or localhost | After one visit the site opens without a connection and can be installed from the browser's menu. Videos still need the internet. A new version is picked up once every tab is closed or the page is reloaded online. Not active inside the Claude preview or in `npm run dev`. |
| Your own files | Classroom → Library, when adding a resource | A chosen file (up to 25 MB) is kept in this browser and can be opened from the library. Not synced or backed up; removed on sign-out. Web pages and SVG files download instead of opening. |
| Storage meter | Settings → Your data | How full this browser's storage is, with a warning from 80%. The book questions are most of it. |
| Account safety | Settings → Account | Changing the password needs the current one or an e-mailed code; sign out everywhere; delete your account (needs the group migration). |
| Pictures in notes | Notes and question text | A picture hosted elsewhere loads only when you press **Show picture**, so its host does not see you just by opening the page. |
| Problem report | Settings → About | The last 20 errors, kept on this device with study text removed, to copy and send. Nothing is sent by itself. |
| Group (optional) | **Group** in the top bar, after running `supabase/migrations/001_group.sql` | Owner and students: invitations list, announcements, shared courses, multiple-choice tests marked by the database. The owner never sees anyone's study data. |

Keyboard: `Ctrl/⌘ K` search, `Ctrl/⌘ Shift P` quick actions, `Alt T` start or pause the timer, `G` then a letter to go to a section, `?` for all shortcuts.

## How the numbers work

- **Workload** is estimated minutes of academic work: a topic's reading estimate (the one already stored, or 30 minutes plus 10 per subtopic for topics without one), plus the length of each resource you add. Every change of a topic's estimate is kept, the first one as the original.
- **Schedule:** a plan spreads its workload over study days in whole sessions, alternating subjects, respecting priority, difficulty and prerequisites, leaving buffer and break days free. Approved calibration (a planning pace per activity) scales planned time without touching the estimates.
- **Performance:** study time comes from the timer or from time you enter. Finishing a task records its workload once, whatever the time spent. Analytics and reviews compare the two.
- **Linked sections:** a topic, lecture, resource or book section is one piece of work wherever you tick it. Completing it on its page, in Playlists, in the Classroom or by ticking every question of a section in the Question Bank ticks off its sessions in running plans (marked "done elsewhere in the app"); setting it back reopens them. Finishing a session in the planner completes the topic, marks the lecture watched or ticks the section's questions; reopening it undoes that, keeping questions you answered. The work is counted once either way. Archived plans and older versions of a plan are not changed.

## Structure

```
src/
  types/models.ts        Data model: subjects, syllabi, topic details and estimates, resources, plans, versions, tasks,
                         sessions, timer, reviews, calibration, missed-day records, activity, preferences
  store/                 store.ts (one slice per kind of data), actions.ts, planActions.ts (plans and their lifecycle),
                         reviewActions.ts (weekly reviews, calibration), timer.ts, migrate.ts (from version 1), seed.ts
  lib/                   workload.ts, schedule.ts (the scheduling engine, pure), planStats.ts, progress.ts (analytics),
                         calibration.ts, csv.ts, search.ts, dates.ts, duration.ts …
  sync/                  tables.ts (data ↔ database records), schemaSql.ts (generates supabase/schema.sql),
                         engine.ts (push and pull), sync.ts (sign-in and sync), client.ts (Supabase client)
  components/, pages/    The interface
supabase/schema.sql      Database schema with Row Level Security (generated: npm run schema)
vercel.json              Vercel build settings and security headers
```

## Content rules

- Units, topics and subtopics exist only once a syllabus is imported; imports are reviewed before they are added and titles are never reworded. Each imported item keeps the exact source text it came from.
- The syllabi supplied for OS, CN, DAA and ADC are bundled in `src/data/receivedSyllabi.ts`, word for word, and imported the first time the app opens in a browser (or for a new account). Check them with `node --experimental-strip-types scripts/verify-syllabi.ts`.
- Resources, questions and study material are only what you add.
- Questions from your books are references, not copies: book, number, chapter, section and PDF page, so you open each one in your own PDF (the text is the publisher's). They come from `src/data/bookQuestions.json`, built by `scripts/extract-book-questions.py` from the read-and-try plans, which assigned every question to the section it practises and every section to the syllabus; a question is linked to the unit of its syllabus section. You asked for them, so they are added once per account (`addBookQuestionsOnce` in `src/store/seed.ts`; the mark is kept in the account's preferences, so a book you remove stays removed on every device). If a browser cannot store all of them, the syllabus questions are added instead and the bank says so. They are not rated for difficulty.
- Lecture playlists you sent are in `src/data/lectures.ts` (titles, lengths and links from your export; each lecture placed under the syllabus topics its title names, practice-question lectures under their unit, the rest with no topic). `addLecturesOnce` in `src/store/seed.ts` adds each once per account; a playlist you delete is not added back. A video's topics (`topicIds`, `unitId`) decide where it is planned and which topic pages list it; they sync as `playlist_videos.topic_ids` and `unit_id` (the schema adds missing columns with `add column if not exists`).
- Playing lectures in place (`src/lib/embed.ts`, `VideoPlayer.tsx`): Claude's artifact pages block other sites' players, so there the page only links to YouTube. On your own copy (Vercel, `npm run dev`) each lecture has **Play**: the privacy-enhanced YouTube player (youtube-nocookie.com) opens under it, with Watched and Watched, next lecture. `vercel.json` allows that player (`frame-src`). The Claude page is built with `VITE_EMBED_VIDEOS=0`; without the flag the page decides by its host and the pages framing it.
- An audit (11 Dec 2026) compared each book's numbering in the catalogue and in its PDF and added 11 questions that were missing (`scripts/add-missed-book-questions.py`): Haykin 4.29, 9.33, 9.34 (printed), Horowitz-Sahni §1.4 Exercises 1-4 (the scan lacks printed pages 64-65) and Silberschatz 17.7-17.10 (not in the PDF). A bank filled before then gets them once, for the books still in it (`addMissedOnce` in `src/store/seed.ts`).
- Reading order: each book in the catalogue carries `ord`, the position of each question when the book is read section by section (`scripts/order-book-questions.py`; in Stallings a section's review questions come before its problems, in Cormen a section's exercises before the chapter's problems, and questions on no section after their chapter's last section). The bank, subject pages and practice sort by it (`byBook` in `src/lib/bookQuestions.ts`).
- Planning book questions: `planningItems` in `src/lib/workload.ts` adds one practice item per book section (`bq:<subject>-<book>:<section>`, `~` for the part outside the syllabus), estimated at the minutes per question you set (10 by default) times its questions, with tried questions counted as done. They are placed after the topics of their unit and never before the section before them in the same book. A plan takes them only for the books chosen in `scope.books`; the dashboard and analytics workload (`workItems`) leaves them out. A planned task links to `#/questions?section=…`.
- To read a book question in the app, link your PDF of that book once (on the question, or in **From your books**). The file is checked against the copy the questions were mapped to (same page count), kept in this browser's IndexedDB only (never uploaded, synced or backed up, removed on sign-out), and drawn with pdf.js (`src/lib/pdfView.ts`, `src/components/questions/BookPdf.tsx`) at the question's page, with the question outlined. Where each question sits on its page (a box, no text) comes from `scripts/locate-book-questions.py`; 6,928 of the 7,058 are located, the rest open at their page without an outline. pdf.js's decoders for scanned books and its standard fonts are copied into `public/pdfjs/` before every dev run and build (`scripts/copy-pdfjs-assets.mjs`).


## Welcome page
`#/welcome` is a public-style landing page for CourseFlow (`src/pages/Landing.tsx`). It sits outside the app shell and links into the app. Test: `tests/e2e/e2e_landing.py`.

### Web Dev track
The Course Planner's Web Dev track is hidden behind `WEB_ENABLED = false` at the top of the track config in `src/courseplanner/CourseFlow.tsx`. Saved Web Dev progress is kept; flip the flag to `true` to restore it.

### Videos of the lectures
Each free lecture opens its own YouTube video. The ids are in `src/courseplanner/videoIds.json`, matched to the lectures by title and length (`src/lib/videoMatch.ts`). When a channel changes its playlist, run `npm run videos` with a free YouTube API key, or `npm run videos -- links.csv` with a sheet of links (SETUP.md). A lecture without an id plays from its place in its playlist.

When YouTube does not play a lecture, the player says why (`src/lib/playerErrors.ts`) and offers YouTube or your own file. Tests: `tests/e2e/e2e_player.py`, `tests/e2e/e2e_speed.py`, `tests/unit/videoids.test.ts`.

### Damaged data
If something saved in the browser cannot be read, it is set aside under its own key, never treated as empty and overwritten; a card says so and offers a download (`src/components/data/DamagedCard.tsx`, `tests/unit/damaged.test.ts`). With an account, the part is filled in again from there.

### Accessibility
`tests/e2e/e2e_a11y.py` runs axe-core (WCAG 2.1 A and AA) on every page at computer and phone width.
