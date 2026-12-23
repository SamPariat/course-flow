"""The planner's courses play in the Course Classroom, and "watched" is one tick. Build served on :4173."""
import json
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

    def watched(course):
        p.wait_for_timeout(900)
        plan = p.evaluate("JSON.parse(localStorage.getItem('studyhub.v1.coursePlan') || 'null')")
        return len(((plan or {}).get("watched") or {}).get(course) or {})

    p.goto(LOCAL + "#/classroom?view=watch&r=res-adc-gate-academy-comm")
    main.get_by_role("button", name="Mark watched").wait_for(timeout=60000)
    check("of 31" in main.inner_text(), "before setup, Watch has the built-in playlist")

    p.goto(LOCAL + "#/course-planner")
    wizard = main.get_by_test_id("setup-wizard")
    wizard.wait_for(timeout=60000)
    wizard.locator("li", has_text="NPTEL").locator("input[type=checkbox]").check()
    wizard.get_by_role("button", name="Create my plan").click()
    nav = p.get_by_role("navigation", name="Course planner sections")
    nav.get_by_role("button", name="Day", exact=True).wait_for(timeout=60000)
    p.wait_for_timeout(900)

    link = main.locator("a[title='Watch this lecture in the Course Classroom']").first
    if not link.count():
        main.locator("button[title='Show the lecture lists on every day']").first.click()
    check(link.count() == 1, "today's lectures link to the Classroom")
    link.click()
    heading = main.locator("h1", has_text="Software").first
    main.get_by_role("button", name="Mark watched").wait_for(timeout=30000)
    check("r=plan%3Ase_nptel" in p.url or "r=plan:se_nptel" in p.url, f"opens that lecture ({p.url.split('#')[1]})")
    check("0 of 60" in main.inner_text(), "the course is there with all its lectures")

    main.get_by_role("button", name="Mark watched").click()
    main.get_by_role("button", name="Watched", exact=True).wait_for(timeout=10000)
    check("1 of 60" in main.inner_text(), "ticked in the Classroom")
    check(watched("se_nptel") == 1, "and saved in the plan")
    p.screenshot(path="/home/claude/watch.png")
    main.get_by_role("button", name="Watched", exact=True).click()
    p.wait_for_timeout(900)
    check("0 of 60" in main.inner_text() and watched("se_nptel") == 0, "and unticked")

    # the other way: tick the day's block in the planner
    p.goto(LOCAL + "#/course-planner")
    nav.get_by_role("button", name="Day", exact=True).wait_for(timeout=60000)
    p.wait_for_timeout(700)
    main.locator("label:has(strong) input[type=checkbox]").first.click()
    n = watched("se_nptel")
    check(n >= 1, f"the block's lectures are recorded ({n})")
    p.goto(LOCAL + "#/classroom")
    main.get_by_text("of 60").first.wait_for(timeout=30000)
    check("0 of 60" not in main.inner_text(), "the Classroom shows them watched")

    # search reaches the planner
    p.goto(LOCAL + "#/search?q=Waterfall")
    main.get_by_role("heading", name="Planner lectures").or_(main.get_by_text("Planner lectures (")).first.wait_for(timeout=30000)
    check(main.locator("a[href*='classroom?r=plan']").count() >= 1, "a lecture result opens in the Classroom")
    p.goto(LOCAL + "#/search?q=Software")
    main.get_by_text("Planner sections (").wait_for(timeout=30000)
    main.locator("a[href*='course-planner?tab=sections']").first.click()
    views = p.get_by_role("navigation", name="Ways to see the weeks")
    views.get_by_role("button", name="By book section", exact=True).wait_for(timeout=30000)
    check(views.get_by_role("button", name="By book section", exact=True).get_attribute("aria-current") == "page", "a section result opens By book section")
    p.keyboard.press("Control+k")
    p.keyboard.type("COCOMO")
    p.wait_for_timeout(900)
    check(p.locator("dialog[open]").get_by_text("Planner homework").count() >= 1, "the command palette finds planner homework")
    p.keyboard.press("Escape")

    p.set_viewport_size({"width": 390, "height": 800})
    p.wait_for_timeout(700)
    check(p.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"), "no sideways scroll on a phone")
    b.close()

check(not ERRORS, f"no page errors ({ERRORS[:3]})")
print(f"\n{len(FAILS)} FAILED" if FAILS else "\nALL PASSED")
sys.exit(1 if FAILS else 0)
