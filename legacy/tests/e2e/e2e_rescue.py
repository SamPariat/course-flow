"""Exam rescue plan: give a date, hours and unit marks; see what to study deeply, skim and leave, day by day.

Run against a preview build:  APP_URL=http://localhost:4173/ python3 tests/e2e/e2e_rescue.py
"""
import datetime as dt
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

    def go(route, wait=1500):
        p.goto(B + route)
        p.wait_for_timeout(wait)

    def count(name):
        h = main.get_by_role("heading", name=re.compile(rf"^{name} \(\d+\)$"))
        return int(re.search(r"\((\d+)\)", h.inner_text()).group(1)) if h.count() else -1

    go("#/subjects", 2500)
    href = main.locator("a[href^='#/subjects/']").first.get_attribute("href")
    sid = href.split("/")[-1]

    # A mid-sem on the subject's page fills in the date, and links to the plan.
    go(href + "?tab=marks")
    main.get_by_role("button", name="Add work").click()
    d = p.get_by_role("dialog", name="Add work")
    d.get_by_label("Title").fill("Mid-sem")
    d.get_by_label("Type").select_option("midsem")
    d.get_by_label("Date").fill("2027-01-10")
    d.get_by_role("button", name="Save").click()
    p.wait_for_timeout(500)
    main.get_by_role("link", name="Exam rescue plan").click()
    p.wait_for_timeout(1200)
    ok(p.url.endswith(f"#/rescue?subject={sid}") and p.title().startswith("Exam rescue plan"), "linked from the subject's marks tab")
    ok(main.get_by_label("Subject").input_value() == sid and main.get_by_label("Exam date").input_value() == "2027-01-10", "subject and date are filled in")

    ok(main.get_by_text(re.compile(r"5 study days")).count() == 1 and main.get_by_text(re.compile("Jan 9.*revision")).count() >= 1, "says how many study days there are and keeps the last for revision")
    units = main.get_by_role("group", name="Marks for each unit").get_by_role("spinbutton")
    ok(units.count() >= 4, "asks for each unit's marks")
    for i, v in enumerate([30, 20, 15, 10, 0][: units.count()]):
        units.nth(i).fill(str(v))
    p.wait_for_timeout(600)
    ok(main.get_by_text(re.compile(r"topics worth \d+ of \d+ marks")).count() == 1, "says how many marks the plan reaches")

    main.get_by_label("Hours a day").fill("8")
    p.wait_for_timeout(600)
    deep_many = count("Study deeply")
    main.get_by_label("Hours a day").fill("0.5")
    p.wait_for_timeout(600)
    ok(count("Left out") > 0 and 0 <= count("Study deeply") < deep_many, f"less time: more is left out ({count('Left out')} left, deep {count('Study deeply')} of {deep_many})")
    days = main.get_by_role("region", name="Day by day").get_by_role("listitem")
    ok(days.count() > 0 and main.get_by_role("region", name="Day by day").get_by_role("link").count() > 0, "lays the topics over the days, each linking to the topic")

    p.reload()
    p.wait_for_timeout(2000)
    ok(main.get_by_label("Hours a day").input_value() == "0.5" and units.nth(0).input_value() == "30", "what you typed is kept")

    main.get_by_label("Exam date").fill("2027-01-01")
    p.wait_for_timeout(400)
    ok(main.get_by_text("That date has passed.").count() == 1, "a past date says so instead of planning")
    main.get_by_label("Exam date").fill("2027-01-10")

    p.set_viewport_size({"width": 390, "height": 800})
    p.wait_for_timeout(600)
    ok(p.evaluate("document.documentElement.scrollWidth") <= 391, "no sideways scroll on a phone")
    p.screenshot(path="/tmp/rescue_phone.png")
    p.set_viewport_size({"width": 1366, "height": 900})
    p.wait_for_timeout(500)
    p.screenshot(path="/tmp/rescue.png")
    ok(not errors, f"no page errors {errors[:2]}")
    browser.close()

print("ALL PASSED" if not fails else f"{len(fails)} FAILED")
sys.exit(1 if fails else 0)
