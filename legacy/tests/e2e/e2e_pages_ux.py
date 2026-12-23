"""Dashboard, subject and topic pages: today's work first, one progress number, a readable calendar,
topics that open unit by unit, a progress control where you read a topic, and a title per page.

Run against a preview build:  APP_URL=http://localhost:4173/ python3 tests/e2e/e2e_pages_ux.py
"""
import datetime as dt
import json
import re
import os
import sys

from playwright.sync_api import sync_playwright

B = os.environ.get("APP_URL", "http://localhost:4173/")
fails = []


def ok(cond, name):
    print(("ok   " if cond else "FAIL ") + name)
    if not cond:
        fails.append(name)


def stored(p, key):
    return json.loads(p.evaluate(f"localStorage.getItem('studyhub.v1.{key}')") or "null")


CLIPPED = """() => [...document.querySelectorAll('ul[aria-label="Where you stand"] *')]
  .filter(e => e.childElementCount === 0 && e.textContent.trim() && e.getClientRects().length && e.scrollWidth > e.clientWidth + 1
    && getComputedStyle(e).overflow !== 'visible')
  .map(e => e.textContent)"""

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = browser.new_context(viewport={"width": 1366, "height": 900}, timezone_id="UTC", locale="en-US")
    p = ctx.new_page()
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)[:200]))
    p.clock.install(time=dt.datetime(2027, 1, 4, 9, tzinfo=dt.timezone.utc))
    p.clock.resume()

    def go(route, wait=1200):
        p.goto(B + route)
        p.wait_for_timeout(wait)

    # Before setup there is no course progress, so the one number is the syllabus workload.
    go("#/", 2500)
    totals = p.get_by_role("list", name="Where you stand")
    ok(totals.count() == 0 and p.locator("main").get_by_role("link", name=re.compile("Course Planner|Set up")).count() >= 1, "new user: one step to take, no numbers")

    go("#/course-planner", 500)
    wizard = p.get_by_test_id("setup-wizard")
    wizard.wait_for(timeout=60000)
    wizard.get_by_role("button", name="Use the example plan").click()
    p.wait_for_timeout(2500)
    p.clock.set_system_time(dt.datetime(2027, 1, 18, 9, tzinfo=dt.timezone.utc))
    p.reload()
    p.wait_for_timeout(1000)
    go("#/", 2500)
    main = p.locator("main")

    # D7
    ok("0 h of 237 h watched" in totals.inner_text() and "14 missed days" in totals.inner_text(), "with courses: hours watched, and the days to catch up")
    # D8
    ok(main.get_by_role("link", name="See the welcome page").count() == 0 and p.get_by_role("region", name="Tagline").count() == 0,
       "no welcome-page link or quote card among the study panels")
    y = lambda name: main.get_by_role("heading", name=name).first.bounding_box()["y"]
    ok(y("Today") < y("Your courses") and y("Today") < y("Study calendar") and y("Today") < 760,
       f"today's work comes first (Today at {y('Today'):.0f}px, courses at {y('Your courses'):.0f}px)")
    # D9
    cal = main.get_by_role("table", name="Study calendar")
    ok(cal.count() == 1 and cal.get_by_role("columnheader").count() == 7 and main.get_by_role("grid").count() == 0,
       "the calendar is a table with seven day columns")
    ok(cal.count() == 1 and cal.get_by_role("link", name="Jan 18", exact=False).count() == 1
       and "today" in (cal.get_by_role("link", name="Jan 18", exact=False).get_attribute("aria-label") or ""),
       "each day is a link that says its date")

    # D12
    seen = {}
    for route, want in [("#/", "Dashboard"), ("#/course-planner", "Course Planner"), ("#/subjects", "Subjects"),
                        ("#/topics", "All topics"), ("#/subjects/os", "Operating Systems"), ("#/classroom", "Course Classroom"),
                        ("#/questions", "Question Bank"), ("#/practice", "Practice"), ("#/mock", "Mock test"),
                        ("#/analytics", "Progress"), ("#/settings", "Settings")]:
        go(route, 900)
        seen[route] = p.title()
        ok(p.title() == f"{want} · CourseFlow", f"{route} is titled '{want} · CourseFlow' (got '{p.title()}')")

    # D11: a progress control on the subject page and on the topic page.
    syl = stored(p, "syllabi")
    topic = syl["os"]["units"][0]["topics"][0]
    go("#/subjects/os", 1500)
    mark = main.get_by_role("button", name=re.compile(r"^Mark done: .*" + re.escape(topic["title"]), re.I)).first
    ok(mark.count() == 1, "the subject page has a status button on each topic")
    if mark.count():
        box = mark.bounding_box()
        ok(box["width"] >= 28 and box["height"] >= 28, f"it is big enough to tap ({box['width']:.0f}x{box['height']:.0f})")
        mark.click()
        p.wait_for_timeout(500)
        ok((stored(p, "progress") or {}).get(topic["id"], {}).get("status") == "completed", "pressing it saves the topic as completed")

    go(f"#/topics/{topic['id']}", 1500)
    ok(p.title().lower().endswith(f"{topic['title']} · CourseFlow".lower()), f"a topic page is titled with the topic ('{p.title()}')")
    group = main.get_by_role("radiogroup", name="Progress on this topic")
    ok(group.count() == 1 and group.get_by_role("radio").count() == 3, "the topic page has Not started / In progress / Completed")
    if group.count():
        ok(group.get_by_role("radio", name="Completed").is_checked(), "it shows the saved status")
        group.get_by_text("In progress", exact=True).click()
        p.wait_for_timeout(500)
        ok((stored(p, "progress") or {}).get(topic["id"], {}).get("status") == "in-progress", "choosing In progress saves it")

    # D10: All topics opens unit by unit.
    go("#/topics", 1500)
    units = main.locator("button[data-unit-toggle]")
    topic_links = main.locator("tbody a[href*='#/topics/']")
    n_elements = p.evaluate("document.querySelectorAll('main *').length")
    n_units = sum(len(s["units"]) for s in syl.values())
    ok(units.count() == n_units, f"one row per unit ({units.count()} of {n_units})")
    ok(topic_links.count() < 30 and n_elements < 1800, f"only one unit is open at first ({topic_links.count()} topics, {n_elements} elements)")
    closed = main.locator("button[data-unit-toggle][aria-expanded=false]").first
    before = topic_links.count()
    closed.click()
    p.wait_for_timeout(500)
    ok(topic_links.count() > before, "opening a unit shows its topics")
    sizes = p.evaluate("() => [...document.querySelectorAll('main tbody button[aria-label*=\"Mark done\"]')].map(b => Math.min(b.offsetWidth, b.offsetHeight))")
    ok(sizes and min(sizes) >= 28, f"status buttons are at least 28px ({min(sizes) if sizes else 'none'})")
    main.get_by_role("textbox", name="Search topics").fill(topic["title"])
    p.wait_for_timeout(700)
    ok(topic_links.count() >= 1 and main.locator("button[data-unit-toggle]").count() == 0, "a search lists the matching topics directly")

    # Phone width: nothing cut off or scrolling sideways on the dashboard.
    m = browser.new_context(viewport={"width": 390, "height": 844}, timezone_id="UTC", locale="en-US", storage_state=ctx.storage_state())
    mp = m.new_page()
    mp.on("pageerror", lambda e: errors.append(str(e)[:200]))
    mp.clock.install(time=dt.datetime(2027, 1, 18, 9, tzinfo=dt.timezone.utc))
    mp.clock.resume()
    mp.goto(B + "#/")
    mp.wait_for_timeout(3000)
    ok("missed day" in mp.get_by_role("list", name="Where you stand").inner_text(), "phone: there are missed days to show")
    ok(not mp.evaluate(CLIPPED), f"phone: no total is cut off {mp.evaluate(CLIPPED)}")
    ok(mp.evaluate("document.documentElement.scrollWidth") <= 392, "phone: no sideways scrolling")
    m.close()
    # E3: a later visit to the dashboard fetches neither the question catalogue nor the charting code, and a small logo.
    v = ctx.new_page()
    v.on("pageerror", lambda e: errors.append(str(e)[:200]))
    got = {}

    def seen_response(r):
        if r.url.startswith(B):
            try:
                got[r.url[len(B):]] = len(r.body())
            except Exception:
                pass

    v.on("response", seen_response)
    v.goto(B + "#/")
    v.wait_for_timeout(3500)
    ok(not any("bookQuestions" in k for k in got), "dashboard: the question catalogue is not downloaded again")
    ok(not any("CartesianChart" in k or "PlanCharts" in k for k in got), "dashboard: no charting code")
    logo = [n for k, n in got.items() if "courseflow-mark" in k]
    ok(sum(logo) < 40_000, f"the logo is small ({sum(logo) // 1024} KB)")
    total = sum(got.values())
    ok(total < 1_500_000, f"dashboard downloads {total // 1024} KB before compression")
    # The pages that need those still get them.
    v.goto(B + "#/course-planner")
    cnav = v.get_by_role("navigation", name="Course planner sections")
    cnav.wait_for(timeout=60000)
    v.goto(B + "#/course-planner?tab=analytics")
    v.wait_for_timeout(1500)
    ok(v.url.endswith("#/analytics") and v.get_by_role("region", name="Planned and studied, by week").get_by_role("listitem").count() >= 5, "the planner's old Analytics address opens Progress, with the weeks")
    v.goto(B + "#/questions?subject=os&book=os-S&chapter=1")
    v.wait_for_timeout(3500)
    ok(any("bookQuestions" in k for k in got), "the question bank loads the catalogue")
    ok(v.locator("main").get_by_text("Silberschatz").count() > 0, "and shows the book's questions")
    v.close()
    ok(not errors, f"no page errors {errors[:3]}")
    browser.close()

print("\nFAILED:\n" + "\n".join(fails) if fails else "\nALL PASSED")
sys.exit(1 if fails else 0)
