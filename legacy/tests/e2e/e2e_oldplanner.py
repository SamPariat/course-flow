"""The older Study Planner says what it is and sends people to the Course Planner.

Run against a preview build:  APP_URL=http://localhost:4173/ python3 tests/e2e/e2e_oldplanner.py
"""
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
    p = browser.new_page(viewport={"width": 390, "height": 800})
    for route in ["#/planner", "#/planner/new", "#/planner/outside"]:
        p.goto(B + route)
        note = p.get_by_test_id("old-planner-note")
        try:
            note.wait_for(timeout=15000)
        except Exception:
            ok(False, f"{route} says it is the older planner")
            continue
        ok("older planner" in note.inner_text(), f"{route} says it is the older planner")
    p.get_by_test_id("old-planner-note").get_by_role("link", name="Open the Course Planner").click()
    p.wait_for_timeout(1000)
    ok("#/course-planner" in p.url, "its link opens the Course Planner")
    ok(p.get_by_test_id("old-planner-note").count() == 0, "which carries no such note")
    ok(p.evaluate("document.documentElement.scrollWidth") <= 390, "fits a phone")
    browser.close()

print("ALL PASSED" if not fails else f"{len(fails)} FAILED")
sys.exit(1 if fails else 0)
