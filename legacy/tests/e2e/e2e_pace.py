"""Sections: time finished sections, get a pace suggestion, plan at that pace, and go back.

Run against a preview build:  APP_URL=http://localhost:4173/ python3 tests/e2e/e2e_pace.py
"""
import datetime as dt
import json
import os
import re
import sys

from playwright.sync_api import sync_playwright

B = os.environ.get("APP_URL", "http://localhost:4173/")
fails = []


def ok(cond, name):
    print(("ok   " if cond else "FAIL ") + name)
    if not cond:
        fails.append(name)


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = browser.new_context(viewport={"width": 1366, "height": 900}, timezone_id="UTC", locale="en-US")
    p = ctx.new_page()
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)[:200]))
    p.clock.install(time=dt.datetime(2027, 1, 4, 9, tzinfo=dt.timezone.utc))
    p.clock.resume()
    main = p.locator("main")

    def stored(key):
        return json.loads(p.evaluate(f"localStorage.getItem('studyhub.v1.{key}')") or "null")

    p.goto(B + "#/course-planner")
    wizard = p.get_by_test_id("setup-wizard")
    wizard.wait_for(timeout=60000)
    wizard.get_by_role("button", name="Use the example plan").click()
    p.wait_for_timeout(2500)
    p.goto(B + "#/course-planner?tab=sections")
    p.reload()
    p.get_by_test_id("sections-tab").wait_for(timeout=60000)
    course = p.locator("[data-testid^=sections-course-os_]").first
    toggle = course.locator("button[data-course-toggle]")
    if toggle.get_attribute("aria-expanded") == "false":
        toggle.click()
    cid = course.get_attribute("data-testid").replace("sections-course-", "")
    rows = course.locator("li[data-testid^=section-row-]")

    keys = [rows.nth(i).get_attribute("data-testid").replace("section-row-", "") for i in range(3)]
    hours_before = course.get_by_test_id(f"section-hours-{course.locator('li[data-testid^=section-row-]').nth(3).get_attribute('data-testid').replace('section-row-', '')}")
    later_id = hours_before.get_attribute("data-testid")
    before = hours_before.inner_text()
    ok(p.get_by_test_id(f"pace-{cid}").count() == 0, "nothing timed: no pace note")

    for n, key in enumerate(keys):
        row = p.get_by_test_id(f"section-row-{key}")
        row.get_by_role("button", name=re.compile("^Time ")).click()
        p.wait_for_timeout(300)
        if n == 0:
            t = stored("timer")
            ok(t and t.get("taskId") == f"section:{key}" and t.get("subjectId") == "os", "the timer is marked with the section and subject")
            ok(row.get_by_text("Timing…").count() == 1, "the row shows it is being timed")
        p.clock.fast_forward(10 * 60 * 60 * 1000)
        p.get_by_role("button", name="Finish session").click()
        ok("Still studying?" in p.get_by_role("dialog").inner_text(), "ten hours with nobody there is asked about, not just counted")
        p.get_by_role("dialog").locator("button.underline").click()
        p.get_by_role("button", name="Record session").click()
        p.wait_for_timeout(500)
        row.get_by_role("checkbox").check()
        p.wait_for_timeout(500)
        if n == 0:
            ok("1 of 3 finished sections timed" in p.get_by_test_id(f"pace-{cid}").inner_text(), "after one it says how many more it needs")

    note = p.get_by_test_id(f"pace-{cid}")
    ok("Your 3 timed sections took" in note.inner_text(), f"after three it gives the pace ({note.inner_text()[:80]})")
    ok(course.get_by_test_id(later_id).inner_text() == before, "nothing changes until you accept it")
    note.get_by_role("button", name="Plan at this pace").click()
    p.wait_for_timeout(1000)
    ok(course.get_by_test_id(later_id).inner_text() != before, "accepting changes the later estimates")
    p.reload()
    p.get_by_test_id("sections-tab").wait_for(timeout=60000)
    if toggle.get_attribute("aria-expanded") == "false":
        toggle.click()
    ok("Estimates use your pace" in p.get_by_test_id(f"pace-{cid}").inner_text(), "kept after a reload")
    p.get_by_test_id(f"pace-{cid}").get_by_role("button", name="Use the standard estimate").click()
    p.wait_for_timeout(800)
    ok(course.get_by_test_id(later_id).inner_text() == before, "and it can be undone")

    p.set_viewport_size({"width": 390, "height": 800})
    p.wait_for_timeout(600)
    ok(p.evaluate("document.documentElement.scrollWidth") <= 391, "no sideways scroll on a phone")
    ok(not errors, f"no page errors {errors[:2]}")
    browser.close()

print("ALL PASSED" if not fails else f"{len(fails)} FAILED")
sys.exit(1 if fails else 0)
