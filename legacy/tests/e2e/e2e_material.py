"""Classroom: the reading and the assigned questions for a lecture are on its Homework tab.

Run against a preview build:  APP_URL=http://localhost:4173/ python3 tests/e2e/e2e_material.py
"""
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
    main = p.locator("main")

    def go(route, wait=2500):
        p.goto(B + route)
        p.wait_for_timeout(wait)

    go("#/course-planner", 500)
    wizard = p.get_by_test_id("setup-wizard")
    wizard.wait_for(timeout=60000)
    wizard.get_by_role("button", name="Use the example plan").click()
    p.wait_for_timeout(2500)
    plan = json.loads(p.evaluate("localStorage.getItem('studyhub.v1.coursePlan')"))
    active = [c["id"] for c in plan["engLibrary"] if c.get("active")]
    card = main.get_by_role("region", name="For this lecture")

    os_id = next(c for c in active if c.startswith("os_"))
    def lecture(route):
        go(route)
        main.get_by_role("tab", name="Homework").click()
        p.wait_for_timeout(1500)

    lecture(f"#/classroom?r=plan:{os_id}&v=L3")
    card.wait_for(timeout=30000)
    ok(card.get_by_text("Galvin").count() >= 1, f"an OS lecture ({os_id}) shows its reading")
    ok(card.get_by_text(re.compile(r"Practice exercise \d+\.\d+")).count() > 0, "and the assigned questions, by number")
    ok(card.get_by_text(re.compile(r"PDF page \d+")).count() > 0, "with the page each is on")
    before = card.get_by_role("listitem").count()
    more = card.get_by_role("button", name=re.compile(r"^Show all \d+ questions$"))
    if more.count():
        more.click()
        p.wait_for_timeout(300)
        ok(card.get_by_role("listitem").count() > before, "a long list opens on request")

    cn = [c for c in active if c.startswith("cn_")]
    if cn:
        lecture(f"#/classroom?r=plan:{cn[0]}&v=L3")
        ok(card.get_by_text("not matched for").count() == 0 and card.get_by_text(re.compile("Forouzan \\(4th ed")).count() > 0, "the reading follows the edition in the question bank")
        ok(card.get_by_text(re.compile(r"^(Problem|Exercise) \d+\.\d+$")).count() > 0, "and its questions are found")
    daa = [c for c in active if c.startswith("ab_")]
    lecture(f"#/classroom?r=plan:{daa[0]}&v=Y3")
    ok(card.get_by_text(re.compile(r"^Exercise ")).count() > 0, "so are Horowitz-Sahni's and CLRS's")
    tick = card.get_by_role("checkbox").first
    tick.click()
    p.wait_for_timeout(1500)
    plan2 = json.loads(p.evaluate("localStorage.getItem('studyhub.v1.coursePlan')"))
    tries = json.loads(p.evaluate("localStorage.getItem('studyhub.v1.attempts')") or "[]")
    ok(tick.is_checked() and len(plan2["assignmentChecks"]) == 1 and len(tries) > 3, f"a tick here is in the plan and on its questions ({len(tries)})")
    p.get_by_role("button", name="Undo").click()
    p.wait_for_timeout(1200)
    ok(not tick.is_checked(), "and Undo takes both back")

    lecture(f"#/classroom?r=plan:{os_id}&v=L3")
    p.set_viewport_size({"width": 390, "height": 800})
    p.wait_for_timeout(600)
    ok(p.evaluate("document.documentElement.scrollWidth") <= 391, "no sideways scroll on a phone")
    p.set_viewport_size({"width": 1366, "height": 900})
    p.wait_for_timeout(500)
    p.screenshot(path="/tmp/material.png")
    ok(not errors, f"no page errors {errors[:2]}")
    browser.close()

print("ALL PASSED" if not fails else f"{len(fails)} FAILED")
sys.exit(1 if fails else 0)
