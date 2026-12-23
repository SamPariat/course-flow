"""Browser check of the bank browsed by section and the simpler plan buttons (local build at :4173): subject tabs, books,
chapters and sections in reading order with counts; opening a section and coming back to the same place; keyboard
use; your own questions as their own group; a plan with three buttons and one Change plan menu; phone width."""
import datetime as dt, os, re
from playwright.sync_api import sync_playwright

B = "http://localhost:4173/"
HERE = os.path.dirname(os.path.abspath(__file__))
SHOTS = os.path.join(HERE, "shots") + "/"
os.makedirs(SHOTS, exist_ok=True)
fails, errs = [], []


def ok(c, m):
    print(f"{'ok  ' if c else 'FAIL'} {m}")
    if not c:
        fails.append(m)


def att(p, tag):
    p.on("pageerror", lambda e: errs.append(f"{tag} pageerror: {e}"))
    p.on("console", lambda m: m.type == "error" and "ERR_TUNNEL" not in m.text and errs.append(f"{tag}: {m.text}"))


def S(p, k):
    p.wait_for_timeout(350)
    return p.evaluate(f"() => JSON.parse(localStorage.getItem('studyhub.v1.{k}') || 'null')")


def dlg(p):
    return p.locator("dialog[open]").last


with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1366, "height": 900}, timezone_id="UTC", locale="en-US")
    p = ctx.new_page()
    att(p, "desk")
    p.clock.install(time=dt.datetime(2027, 1, 4, 9, tzinfo=dt.timezone.utc))
    p.clock.resume()

    p.goto(B + "#/questions")
    p.get_by_text("0 of 3,825 questions in your syllabus done, 3,618 more in your books.").wait_for(timeout=20000)
    p.wait_for_timeout(800)
    tabs = p.get_by_role("tablist", name="Subject").get_by_role("tab")
    names = [re.sub(r"[\d,]+$", "", t.inner_text()).strip() for t in tabs.all()]
    ok(names == ["DAA", "OS", "ADC", "SE", "CN"], f"the bank opens by section, one tab per subject with questions: {names}")
    ok(tabs.nth(0).get_attribute("aria-selected") == "true", "the first subject is selected")
    books = p.locator("main section h2 button")
    ok([x.inner_text().split("\n")[1][:20] for x in books.all()] == ["Fundamentals of Comp", "Introduction to Algo", "Algorithm Design: Fo", "Algorithm Design (Kl"], "DAA lists its four books in the order received")
    p.screenshot(path=SHOTS + "sec-01-daa.png")

    tabs.nth(1).click(); p.wait_for_timeout(500)
    sil = p.get_by_role("button", name=re.compile(r"^Operating System Concepts"))
    ok(sil.count() == 1 and "of 420 questions in your syllabus done, 93 more in the book" in sil.inner_text() and sil.get_attribute("aria-expanded") == "false", f"OS: Silberschatz with its 513 questions, closed ('{sil.inner_text().splitlines()[-1]}')")
    sil.focus(); p.keyboard.press("Enter"); p.wait_for_timeout(400)
    ok(sil.get_attribute("aria-expanded") == "true", "a book opens from the keyboard (Enter)")
    chapters = p.locator(f"#{sil.get_attribute('aria-controls')} > li h3 button")
    ok(chapters.count() >= 15 and chapters.nth(0).inner_text().startswith("Chapter 1"), f"its {chapters.count()} chapters, in order, starting with '{chapters.nth(0).inner_text().splitlines()[0]}'")
    chapters.nth(0).click(); p.wait_for_timeout(400)
    secs = p.locator(f"#{chapters.nth(0).get_attribute('aria-controls')} li > button")
    first = secs.nth(0).inner_text().replace("\n", " ")
    ok(secs.count() >= 5 and first.startswith("§1.1 What Operating Systems Do") and "3 questions" in first, f"chapter 1's sections, in order: '{first}'")
    p.screenshot(path=SHOTS + "sec-02-os-open.png")
    secs.nth(0).click(); p.wait_for_timeout(900)
    rows = p.locator("main ul.card > li")
    ok("section=os-S" in p.url and rows.count() == 3 and "Practice exercise 1.1" in rows.nth(0).inner_text(), f"the section's 3 questions are listed ({rows.count()})")
    ok(p.get_by_text("Silberschatz 10e · §1.1 What Operating Systems Do", exact=True).count() == 1, "with the section named")
    p.screenshot(path=SHOTS + "sec-03-section.png")
    p.get_by_role("button", name="← Back to sections").click(); p.wait_for_timeout(600)
    ok(p.get_by_role("button", name=re.compile(r"^Operating System Concepts")).get_attribute("aria-expanded") == "true" and p.get_by_role("button", name=re.compile(r"^Chapter 1: ")).first.get_attribute("aria-expanded") == "true",
       "back to sections: the same book and chapter are still open")
    p.go_back(); p.wait_for_timeout(600)
    ok("section=os-S" in p.url, "the browser's Back button returns to the section's list")
    p.go_forward(); p.wait_for_timeout(400)

    # Tick boxes: a question, a whole section, the question's own page; all undo with one click.
    p.get_by_role("button", name=re.compile(r"^Chapter 1: ")).first  # still open
    secs.nth(0).click(); p.wait_for_timeout(800)
    boxes = p.locator("main ul.card > li input[type=checkbox]")
    ok(boxes.count() == 3 and boxes.nth(0).get_attribute("aria-label").startswith("Done: "), "each question has a tick box")
    boxes.nth(0).click(); p.wait_for_timeout(300)
    ok(boxes.nth(0).is_checked(), "one click marks a question done")
    boxes.nth(0).click(); p.wait_for_timeout(300)
    ok(not boxes.nth(0).is_checked(), "and one click marks it not done again")
    boxes.nth(1).click(); p.wait_for_timeout(300)
    p.get_by_role("button", name="← Back to sections").click(); p.wait_for_timeout(600)
    stick = p.get_by_label("Done: §1.1 What Operating Systems Do", exact=True)
    ok(stick.evaluate("e => e.indeterminate") and "1 done" in secs.nth(0).inner_text(), "the section's tick box shows part done (1 of 3)")
    stick.click(); p.wait_for_timeout(400)
    ok(stick.is_checked() and "All 3 done" in secs.nth(0).inner_text(), "ticking the section marks all its questions done")
    ok(p.get_by_text("2 questions marked done", exact=True).count() == 1, "with a short confirmation")
    p.reload(); p.wait_for_timeout(1500)
    stick = p.get_by_label("Done: §1.1 What Operating Systems Do", exact=True)
    ok(stick.is_checked(), "still done after reloading")
    stick.click(); p.wait_for_timeout(400)
    ok(not stick.is_checked() and not stick.evaluate("e => e.indeterminate"), "one click marks the whole section not done again")
    ch1 = p.get_by_label(re.compile(r"^Done: Chapter 1: ")).first
    ch1.click(); p.wait_for_timeout(400)
    ok(ch1.is_checked() and stick.is_checked(), "a chapter's tick box marks every section in it done")
    ch1.click(); p.wait_for_timeout(400)
    p.goto(B + "#/questions/bk-os-S-1.1"); p.wait_for_timeout(1200)
    done = p.get_by_role("checkbox", name="Done", exact=True)
    ok(done.count() == 1 and not done.is_checked(), "the question's own page has a Done tick box")
    done.click(); p.wait_for_timeout(400)
    ok(done.is_checked() and p.get_by_text("Marked done", exact=True).count() >= 1, "ticking it marks the question done, shown in its history")
    p.screenshot(path=SHOTS + "sec-06-question-done.png")
    done.click(); p.wait_for_timeout(300)
    ok(not done.is_checked(), "and clearing it marks it not done")
    p.go_back(); p.wait_for_timeout(800)

    # Moving between a book's questions from a question's page.
    p.goto(B + "#/questions/bk-os-S-1.1"); p.wait_for_timeout(1500)
    nav = p.get_by_role("navigation", name="Questions in this book")
    ok(nav.get_by_text("Question 1 of 513 in Silberschatz 10e").count() == 1, "a question's page shows where it is in its book (1 of 513)")
    ok(nav.get_by_role("button", name="Previous").is_disabled(), "Previous is off on the first question")
    nav.get_by_role("button", name="Next", exact=True).click(); p.wait_for_timeout(800)
    ok(p.url.endswith("/questions/bk-os-S-1.2") and nav.get_by_text("Question 2 of 513").count() == 1, "Next opens the next question in reading order")
    p.locator("body").click(position={"x": 5, "y": 300}); p.keyboard.press("ArrowRight"); p.wait_for_timeout(800)
    ok(p.url.endswith("/questions/bk-os-S-1.4"), f"the → key moves on too ({p.url.rsplit('/', 1)[-1]})")
    p.keyboard.press("ArrowLeft"); p.wait_for_timeout(800)
    ok(p.url.endswith("/questions/bk-os-S-1.2"), "and ← moves back")
    sel = nav.get_by_label("Go to section")
    ok(sel.input_value() == "os-S:1.1" and sel.locator("option").count() > 100, f"the section list shows the current section among {sel.locator('option').count()}")
    sel.select_option("os-S:5.3"); p.wait_for_timeout(900)
    ok("bk-os-S-5." in p.url and sel.input_value() == "os-S:5.3" and p.get_by_text("§5.3", exact=False).count() > 0, f"choosing §5.3 jumps to its first question ({p.url.rsplit('/', 1)[-1]})")
    here = p.url
    p.get_by_role("button", name="Got it", exact=True).click(); p.wait_for_timeout(700)
    ok(p.url != here and here.rsplit("/", 1)[-1] in [x["questionId"] for x in S(p, "attempts")], "Got it records the question and opens the next one")
    crumbs = p.locator("main a", has_text="Silberschatz 10e").first
    crumbs.click(); p.wait_for_timeout(900)
    ok("book=os-S" in p.url and p.get_by_role("button", name=re.compile(r"^Operating System Concepts")).get_attribute("aria-expanded") == "true", "the breadcrumb opens the book in the bank's sections")

    # Searching shows the list; the switch goes back.
    p.get_by_label("Search questions").fill("deadlock"); p.wait_for_timeout(600)
    ok(p.locator("main ul.card > li").count() > 0 and p.get_by_role("radio", name="All questions").get_attribute("aria-checked") == "true", "typing a search shows matching questions")
    p.get_by_role("radio", name="By section").click(); p.wait_for_timeout(400)
    ok(p.get_by_role("tablist", name="Subject").count() == 1 and "q=" not in p.url, "By section goes back to the sections")

    # Your own questions are a group of their own.
    p.get_by_role("button", name="Add question").first.click(); p.wait_for_timeout(500)
    d = dlg(p)
    d.get_by_label("Subject", exact=True).select_option("os")
    d.get_by_label("Type").select_option("conceptual")
    d.get_by_role("textbox", name=re.compile("^Question")).first.fill("Why can a process not be in two states at once?")
    d.get_by_role("button", name="Add question").click(); p.wait_for_timeout(700)
    p.goto(B + "#/questions?subject=os"); p.wait_for_timeout(1200)
    own = p.get_by_role("button", name=re.compile(r"^Your own questions"))
    ok(own.count() == 1 and "1 question you added" in own.inner_text(), "your own questions appear as their own group")
    own.click(); p.wait_for_timeout(600)
    rows = p.locator("main ul.card > li")
    ok(rows.count() == 1 and "two states" in rows.nth(0).inner_text(), "opening it lists only the questions you added")

    # A plan: three buttons, the rest in one menu.
    p.goto(B + "#/planner/new?subject=os"); p.wait_for_timeout(1500)
    p.get_by_label("Plan name").fill("OS plan")
    p.get_by_label("Start date").fill("2027-01-04")
    p.get_by_role("radio", name="30 days").click()
    for dn in ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]:
        f = p.get_by_label(f"{dn} study time", exact=True); f.fill("2:00"); f.blur()
    p.wait_for_timeout(600)
    p.get_by_role("button", name="Generate plan").click(); p.wait_for_timeout(500)
    dlg(p).get_by_role("button", name=re.compile(r"^(Confirm and schedule|Schedule anyway)$")).click(); p.wait_for_timeout(1200)
    row = p.locator("main button", has_text="Change plan").first.locator("xpath=..").locator("xpath=..")
    labels = [x.strip() for x in row.locator(":scope > button, :scope > div > button").all_inner_texts()]
    ok(labels == ["Pause", "Change plan", "Delete plan"], f"a plan shows three buttons: {labels}")
    p.get_by_role("button", name="Change plan").click(); p.wait_for_timeout(300)
    items = [x.split("\n")[0] for x in p.get_by_role("menu", name="Change plan").get_by_role("menuitem").all_inner_texts()]
    ok(items == ["Breaks…", "Deadline…", "Settings…", "Restart or continue…", "Duplicate…", "Archive"], f"Change plan holds the rest, each with a line saying what it does: {items}")
    p.screenshot(path=SHOTS + "sec-04-change-plan.png")
    p.keyboard.press("Escape"); p.wait_for_timeout(200)
    ok(p.get_by_role("menu", name="Change plan").count() == 0, "Escape closes the menu")
    p.get_by_role("button", name="Change plan").click(); p.get_by_role("menuitem", name=re.compile("^Settings")).click(); p.wait_for_timeout(500)
    ok(dlg(p).count() == 1, "Settings… opens the plan's settings")
    dlg(p).get_by_role("button", name="Cancel").first.click(); p.wait_for_timeout(300)

    # Merged sections: one sidebar entry each, tabs inside.
    side = p.get_by_role("navigation", name="Sections").first.inner_text()
    print("   sidebar:", side.replace("\n", " | "))
    ok(all(x not in side for x in ["Home", "Topic Explorer", "Practice"]) and "Study Planner" not in side and "Learning Resources" not in side and all(x in side for x in ["Dashboard", "Course Planner", "Subjects", "Course Classroom", "Question Bank", "Progress", "Settings"]), "the top bar has seven sections, without the duplicates and without Learning Resources")
    p.goto(B + "#/topics"); p.wait_for_timeout(900)
    ok(p.get_by_role("navigation", name="Subjects").get_by_role("link", name="All topics").get_attribute("aria-current") == "page", "All topics is a tab of Subjects")
    p.goto(B + "#/practice"); p.wait_for_timeout(900)
    ok(p.get_by_role("navigation", name="Question bank").get_by_role("link", name="Practice").get_attribute("aria-current") == "page", "Practice is a tab of the Question Bank")
    p.goto(B + "#/dashboard"); p.wait_for_timeout(900)
    ok(p.url.endswith("#/") and p.title() == "Dashboard · CourseFlow", "the start page is the Dashboard")

    # Progress: short and complete. A new user has no courses until they set the planner up.
    p.goto(B + "#/analytics"); p.wait_for_timeout(1500)
    ok("0 h of 237 h watched" in p.locator("main").inner_text() and p.locator("main").get_by_text("Planned and studied, by week").count() == 0, "before setup, Progress shows nothing watched and no plan")
    p.goto(B + "#/course-planner")
    wizard = p.get_by_test_id("setup-wizard"); wizard.wait_for(timeout=60000)
    wizard.get_by_role("button", name="Use the example plan").click(); p.wait_for_timeout(2500)
    p.goto(B + "#/analytics"); p.wait_for_timeout(2500)
    heads = [h.strip() for h in p.locator("main h2").all_inner_texts()]
    ok(heads == ["Study time, last 14 days", "Planned and studied, by week", "Study next", "By subject"], f"Progress has its four parts: {heads}")
    summ = p.locator("main").inner_text()
    ok("h watched" in summ and "questions done" in summ and "studied this week" in summ, "a summary of lectures watched, questions done and study time")
    rows = p.locator("main table").first.locator("tbody tr")
    ok(rows.count() == 5, f"one row per subject ({rows.count()})")
    os_row = rows.filter(has_text="Operating Systems").inner_text()
    ok(re.search(r"of 1,1\d\d", os_row), f"OS row counts its questions: '{os_row.replace(chr(10), ' | ')}'")
    ok(p.get_by_role("list", name="Study time per day").locator("li").count() == 14, "14 days of study time, each labelled")
    ok(p.locator("main").get_by_role("progressbar", name=re.compile("^Lectures watched, ")).count() == 5, "a bar of lectures watched for each subject")
    ok(p.get_by_label("Period").count() == 0 and p.get_by_text("Heatmap").count() == 0, "no period switch, heatmap or detailed tables")
    p.screenshot(path=SHOTS + "sec-07-progress.png", full_page=True)

    # Phone width.
    m = b.new_context(viewport={"width": 390, "height": 844}, timezone_id="UTC", locale="en-US", storage_state=ctx.storage_state())
    mp = m.new_page(); att(mp, "phone")
    mp.goto(B + "#/questions?subject=os&book=os-S&chapter=1"); mp.wait_for_timeout(2500)
    wide = mp.evaluate("() => document.documentElement.scrollWidth")
    ok(wide <= 392, f"no sideways scrolling on a phone ({wide}px)")
    mp.screenshot(path=SHOTS + "sec-05-phone.png", full_page=False)
    m.close()
    b.close()

print("\nconsole errors:", errs or "none")
print("FAILED:\n" + "\n".join(fails) if fails or errs else "ALL PASSED")
raise SystemExit(1 if fails or errs else 0)
