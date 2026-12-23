"""Progress page: the next things to study, from units passed over and wrong answers.

Run against a preview build:  APP_URL=http://localhost:4173/ python3 tests/e2e/e2e_weak.py
"""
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
    main = p.locator("main")

    def go(route, wait=1800):
        p.goto(B + route)
        p.wait_for_timeout(wait)

    go("#/analytics", 2500)
    region = main.get_by_role("region", name="Study next")
    ok(region.get_by_text("Nothing stands out yet").count() == 1, "new user: says there is nothing to point at")

    syllabi = json.loads(p.evaluate("localStorage.getItem('studyhub.v1.syllabi')"))
    sid, syl = next(iter(syllabi.items()))
    third = syl["units"][2]["topics"][0]
    go(f"#/topics/{third['id']}")
    main.get_by_role("radiogroup", name="Progress on this topic").get_by_text("Completed", exact=True).click()
    p.wait_for_timeout(500)

    go("#/analytics")
    items = region.get_by_role("listitem")
    ok(items.count() == 2 and region.get_by_text("passed over: not started, but later units are").count() == 2, "the two units before it show as passed over")
    link = items.first.get_by_role("link")
    ok(link.count() == 1 and "#/topics/" in link.get_attribute("href"), "each links to a topic to start with")
    link.click()
    p.wait_for_timeout(1200)
    ok("#/topics/" in p.url and not errors, f"the link opens it {errors[:2]}")
    browser.close()

print("ALL PASSED" if not fails else f"{len(fails)} FAILED")
sys.exit(1 if fails else 0)
