"""Marks and deadlines per subject: add, check, mark, finish, delete; they show on the dashboard and survive a reload.

Run against a preview build:  APP_URL=http://localhost:4173/ python3 tests/e2e/e2e_marks.py
"""
import datetime as dt
import json
import os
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

    def stored():
        return json.loads(p.evaluate("localStorage.getItem('studyhub.v1.prefs')") or "{}").get("assessments", {})

    def go(route, wait=1500):
        p.goto(B + route)
        p.wait_for_timeout(wait)

    go("#/subjects", 2500)
    href = p.locator("main a[href^='#/subjects/']").first.get_attribute("href")
    go(href)
    p.get_by_role("tab", name="Marks and deadlines").click()
    main = p.locator("main")
    ok(main.get_by_text("Nothing added yet").count() == 1, "starts empty, and says so")

    main.get_by_role("button", name="Add work").click()
    d = p.get_by_role("dialog", name="Add work")
    d.get_by_role("button", name="Save").click()
    ok(d.get_by_role("alert").inner_text() == "Give it a title.", "an empty title is refused with a reason")
    d.get_by_label("Title").fill("Scheduling assignment")
    d.get_by_label("Date").fill("2027-01-09")
    d.get_by_label("Out of").fill("10")
    d.get_by_label("Marks received").fill("12")
    d.get_by_role("button", name="Save").click()
    ok("between 0 and 10" in d.get_by_role("alert").inner_text() and not stored(), "too many marks are refused and nothing is saved")
    d.get_by_label("Marks received").fill("")
    d.get_by_role("button", name="Save").click()
    p.wait_for_timeout(500)
    ok(p.get_by_role("dialog").count() == 0 and main.get_by_text("Scheduling assignment").count() == 1, "a valid entry is saved and listed")

    main.get_by_role("button", name="Add work").click()
    d = p.get_by_role("dialog", name="Add work")
    ok(d.get_by_label("Title").input_value() == "", "the form opens empty the next time")
    d.get_by_label("Title").fill("Quiz 1")
    d.get_by_label("Type").select_option("quiz")
    d.get_by_label("Date").fill("2027-01-02")
    d.get_by_label("Out of").fill("20")
    d.get_by_label("Marks received").fill("15")
    d.get_by_label("Finished").check()
    d.get_by_role("button", name="Save").click()
    p.wait_for_timeout(500)
    ok(main.get_by_text("15 of 20 marks so far (75%)").count() == 1, "the total counts marked work")

    p.reload()
    p.wait_for_timeout(2000)
    ok(main.get_by_text("Quiz 1").count() == 1 and main.get_by_text("Scheduling assignment").count() == 1, "kept after a reload")

    go("#/", 2500)
    up = p.get_by_role("region", name="Coming up")
    ok(up.get_by_text("Scheduling assignment").count() == 1 and up.get_by_text("Quiz 1").count() == 0, "the dashboard lists unfinished work only")
    ok(p.locator("a[aria-label*='Scheduling assignment']").count() >= 1, "the calendar day names the work due")

    go(href + "?tab=marks")
    main.get_by_role("checkbox", name="Finished: Scheduling assignment").check()
    p.wait_for_timeout(300)
    ok(any(x.get("done") and x["title"] == "Scheduling assignment" for x in stored().values()), "ticking a row marks it finished")
    main.get_by_role("button", name="Edit Scheduling assignment").click()
    d = p.get_by_role("dialog", name="Edit work")
    ok(d.get_by_label("Title").input_value() == "Scheduling assignment" and d.get_by_label("Out of").input_value() == "10", "editing shows what was saved")
    d.get_by_label("Marks received").fill("8")
    d.get_by_role("button", name="Save").click()
    p.wait_for_timeout(500)
    ok(main.get_by_text("23 of 30 marks so far (77%)").count() == 1 and len(stored()) == 2, "editing changes the entry and the total")

    main.get_by_role("button", name="Delete Quiz 1").click()
    confirm = p.get_by_role("dialog", name="Delete Quiz 1?")
    confirm.get_by_role("button", name="Delete").click()
    p.wait_for_timeout(500)
    ok(len(stored()) == 1 and main.get_by_text("Quiz 1").count() == 0, "deleting asks first, then removes")

    p.set_viewport_size({"width": 390, "height": 800})
    p.wait_for_timeout(500)
    ok(p.evaluate("document.documentElement.scrollWidth") <= 391, "no sideways scroll on a phone")
    p.screenshot(path="/tmp/marks_phone.png", full_page=True)
    p.set_viewport_size({"width": 1366, "height": 900})
    p.wait_for_timeout(500)
    p.screenshot(path="/tmp/marks.png")
    ok(not errors, f"no page errors {errors[:2]}")
    browser.close()

print("ALL PASSED" if not fails else f"{len(fails)} FAILED")
sys.exit(1 if fails else 0)
