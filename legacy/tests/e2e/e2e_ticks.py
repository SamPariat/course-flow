"""One tick counts everywhere in the Course Planner, and Today can follow either schedule. Build served on :4173."""
import re
import sys

from playwright.sync_api import sync_playwright

LOCAL = "http://localhost:4173/"
FAILS, ERRORS = [], []


def check(cond, msg):
    print(("ok   " if cond else "FAIL ") + msg)
    if not cond:
        FAILS.append(msg)


with sync_playwright() as pw:
    b = pw.chromium.launch(args=["--no-sandbox"])
    p = b.new_page(viewport={"width": 1280, "height": 900})
    p.on("pageerror", lambda e: ERRORS.append(str(e)))
    main = p.locator("main#main")
    nav = p.get_by_role("navigation", name="Course planner sections")

    def tab(name):
        nav.get_by_role("button", name=name, exact=True).click()
        p.wait_for_timeout(700)

    def study_minutes():
        p.wait_for_timeout(900)
        return p.evaluate("JSON.parse(localStorage.getItem('studyhub.v1.sessions') || '[]').filter(s => s.id.startsWith('cp:')).reduce((n, s) => n + s.minutes, 0)")

    p.goto(LOCAL + "#/course-planner")
    wizard = main.get_by_test_id("setup-wizard")
    wizard.wait_for(timeout=60000)
    check(wizard.locator("li input[type=checkbox]:checked").count() == 0, "a new user starts with nothing chosen")
    wizard.get_by_role("button", name="Create my plan").click()
    p.wait_for_timeout(300)
    check("Choose at least one course" in wizard.inner_text(), "creating an empty plan says what is missing")
    wizard.get_by_role("button", name="Use the example plan").click()
    nav.get_by_role("button", name="Day", exact=True).wait_for(timeout=60000)
    check(" missed, " not in main.inner_text(), "the example plan starts today, not behind")
    check(study_minutes() == 0, "nothing logged to start with")

    # tick everything in the lecture timeline's focus day
    tab("Weeks")
    tab("Day")
    boxes = main.locator("label:has(input[type=checkbox]) strong")
    check(boxes.count() > 0, f"today's lecture blocks are listed ({boxes.count()})")
    first = main.locator("label:has(strong) input[type=checkbox]").first
    first.click()
    p.wait_for_timeout(900)
    check(first.is_checked(), "the lecture block is ticked")
    logged = study_minutes()
    check(logged > 0, f"its time is in the study log ({logged} min)")
    p.reload()
    nav.get_by_role("button", name="Day", exact=True).wait_for(timeout=60000)
    p.wait_for_timeout(700)
    check(main.locator("label:has(strong) input[type=checkbox]").first.is_checked(), "still ticked after a reload")

    # switch Today to the section plan
    tab("Setup")
    main.get_by_test_id("plan-switch").get_by_text("Book sections", exact=True).click()
    tab("Day")
    p.wait_for_timeout(900)
    card = main.get_by_test_id("sections-today")
    check(card.count() == 1, "Today now lists sections")
    check(" missed, " not in main.inner_text(), "no missed-days warning from the lecture timeline")
    rows = card.locator("li")
    n = rows.count()
    check(n > 0, f"{n} section(s) planned today")
    names = card.locator("li span.font-medium").all_inner_texts()
    rows.first.locator("input[type=checkbox]").click()
    p.wait_for_timeout(1200)
    check(card.locator("li span.font-medium").all_inner_texts() == names, "ticking does not reshuffle the list")
    check(rows.first.locator("input[type=checkbox]").is_checked(), "the ticked section stays, ticked")
    title = names[0]

    # the Sections tab agrees
    card.get_by_role("button", name="Open Sections").click()
    p.wait_for_timeout(900)
    main.get_by_text(re.compile("Show finished")).first.click()
    p.wait_for_timeout(600)
    box = main.get_by_role("checkbox", name=f"Mark {title} finished").first
    check(box.is_checked(), "the Sections tab shows it finished")

    # and the dashboard shows the same list
    p.goto(LOCAL + "#/")
    p.get_by_role("heading", name="Today's sections").wait_for(timeout=30000)
    check(p.locator("main#main").get_by_text(title, exact=True).count() >= 1, "the dashboard lists today's sections")

    # untick on the Sections tab: Today follows
    p.goto(LOCAL + "#/course-planner")
    nav.get_by_role("button", name="Day", exact=True).wait_for(timeout=60000)
    tab("Weeks")
    main.get_by_role("button", name="By book section", exact=True).click()
    main.get_by_text(re.compile("Show finished")).first.click()
    p.wait_for_timeout(600)
    main.get_by_role("checkbox", name=f"Mark {title} finished").first.click()
    p.wait_for_timeout(900)
    tab("Day")
    check(not main.get_by_test_id("sections-today").locator("li input[type=checkbox]").first.is_checked(), "unticking there unticks Today")

    # a new user picking their own course, on a phone
    q = b.new_context(viewport={"width": 390, "height": 800}).new_page()
    q.on("pageerror", lambda e: ERRORS.append(str(e)))
    q.goto(LOCAL + "#/course-planner")
    wiz = q.get_by_test_id("setup-wizard")
    wiz.wait_for(timeout=60000)
    wiz.locator("li", has_text="Neso Full - 8 Ch").locator("input[type=checkbox]").check()
    wiz.get_by_label("Hours of lectures a day").fill("2")
    check(q.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth") <= 1, "setup fits a phone")
    q.screenshot(path="/home/claude/setup-phone.png")
    wiz.get_by_role("button", name="Create my plan").click()
    q.wait_for_timeout(1200)
    text = q.locator("main#main").inner_text()
    check("Computer Networks" in text and "Operating System" not in text, "the plan holds only the chosen course")
    q.reload(); q.wait_for_timeout(1500)
    check(q.get_by_test_id("setup-wizard").count() == 0, "setup is not asked again")

    # phone width: no sideways scroll on Today in section mode
    p.set_viewport_size({"width": 390, "height": 800})
    p.wait_for_timeout(700)
    wide = p.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
    check(wide <= 1, f"no sideways scroll on a phone ({wide}px)")
    p.screenshot(path="/home/claude/today-sections-phone.png")
    b.close()

check(not ERRORS, f"no page errors: {ERRORS[:3]}")
print("ALL PASSED" if not FAILS else f"{len(FAILS)} FAILED")
raise SystemExit(1 if FAILS else 0)
