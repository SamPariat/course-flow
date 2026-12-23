"""Course Planner usability: short screens, ticks that stay in sight, keyboard-friendly pop-ups, labelled controls.

Run against a preview build:  APP_URL=http://localhost:4173/ python3 tests/e2e/e2e_planner_ux.py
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


UNNAMED = """() => [...document.querySelectorAll('main button, main input, main select, main textarea, main a[href]')]
  .filter(e => e.type !== 'hidden' && e.getClientRects().length)
  .filter(e => {
    const n = e.getAttribute('aria-label')
      || (e.getAttribute('aria-labelledby') ? 'x' : '')
      || (e.labels && e.labels.length ? [...e.labels].map(l => l.textContent).join('') : '')
      || e.getAttribute('title')
      || (['BUTTON', 'A'].includes(e.tagName) ? e.textContent : '')
      || ''
    return !n.trim()
  }).map(e => e.outerHTML.slice(0, 110))"""

SMALL_TEXT = """() => [...document.querySelectorAll('.cf-root *')]
  .filter(e => e.getClientRects().length && !e.closest('[aria-hidden=true]')
    && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim().length > 1)
    && parseFloat(getComputedStyle(e).fontSize) < 11.5)
  .map(e => getComputedStyle(e).fontSize + ' ' + e.textContent.trim().slice(0, 40))"""

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = browser.new_context(viewport={"width": 1366, "height": 900}, timezone_id="UTC", locale="en-US")
    p = ctx.new_page()
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)[:200]))
    p.clock.install(time=dt.datetime(2027, 1, 4, 9, tzinfo=dt.timezone.utc))
    p.clock.resume()

    p.goto(B + "#/course-planner")
    wizard = p.get_by_test_id("setup-wizard")
    wizard.wait_for(timeout=60000)
    wizard.get_by_role("button", name="Use the example plan").click()
    nav = p.get_by_role("navigation", name="Course planner sections")
    nav.wait_for(timeout=60000)
    p.wait_for_timeout(2000)
    # Two weeks later with nothing ticked: there are missed days and "today" is in week 3.
    p.clock.set_system_time(dt.datetime(2027, 1, 18, 9, tzinfo=dt.timezone.utc))
    p.reload()
    nav.wait_for(timeout=60000)
    p.wait_for_timeout(1500)
    root = p.locator(".cf-root")

    views = p.get_by_role("navigation", name="Ways to see the weeks")
    ALL = ["Day", "Day by day", "By book section", "Month", "Setup"]

    def tab(name):
        if name in ("Day", "Setup"):
            nav.get_by_role("button", name=name, exact=True).click()
        else:
            nav.get_by_role("button", name="Weeks", exact=True).click()
            p.wait_for_timeout(400)
            views.get_by_role("button", name=name, exact=True).click()
        p.wait_for_timeout(900)

    # D1: missed days are asked about on Day only; every page has one plain line on top.
    asks = p.get_by_role("region", name="Needs a decision")
    ok(asks.count() == 1 and "14 days missed" in asks.inner_text(), "Day asks about the missed days")
    for name in ALL[1:]:
        tab(name)
        ok(asks.count() == 0 and root.get_by_text(re.compile(r"237 of 237 h left, finished by")).count() == 1, f"{name}: one line on top, and nothing asked")

    # A6: pop-ups are real dialogs.
    def check_dialog(open_button, title):
        open_button.focus()
        p.keyboard.press("Enter")
        d = p.get_by_role("dialog", name=title)
        d.wait_for(timeout=5000)
        inside = True
        for _ in range(25):
            p.keyboard.press("Tab")
            inside = inside and p.evaluate("!!document.activeElement.closest('dialog') || document.activeElement === document.body")
        ok(inside, f"'{title}': Tab never reaches the page behind it")
        p.keyboard.press("Escape")
        p.wait_for_timeout(400)
        ok(p.get_by_role("dialog").count() == 0, f"'{title}': Escape closes it")
        ok(open_button.evaluate("e => e === document.activeElement"), f"'{title}': focus returns to the button that opened it")

    tab("Day")
    check_dialog(root.get_by_role("button", name="Review and replan").first, "Replan from today")

    # D3: Day by day opens on this week only, with the rarely used controls in one menu.
    tab("Day by day")
    cards = p.locator('[id^="eng-day-"]')
    ok(1 <= cards.count() <= 7, f"only the current week's days are open ({cards.count()} day cards)")
    ok(cards.filter(has_text=re.compile(r"Jan(uary)? 18|18 Jan")).count() == 1, "and it is the week that holds today")
    ok(root.get_by_role("button", name="Start again from the last day done").count() == 0, "rebalancing is tucked away")
    menu = root.get_by_role("button", name="Filter and rebalance")
    ok(menu.get_attribute("aria-expanded") == "false", "one button holds filters and rebalancing")
    menu.click()
    p.wait_for_timeout(300)
    ok(root.get_by_role("button", name="Start again from the last day done").count() == 1 and root.get_by_role("button", name="Replan from today").count() == 1
       and root.get_by_role("button", name="All days").count() == 1, "opening it shows the filters and both replan actions")
    menu.click()
    ok(root.locator("button").count() < 110, f"far fewer controls on the page ({root.locator('button').count()} buttons)")
    first = cards.first
    first_id = first.get_attribute("id")
    first.get_by_role("button", name="Mark day done").click()
    p.wait_for_timeout(600)
    ok(p.locator(f"#{first_id}").count() == 1 and p.locator(f"#{first_id}").get_by_role("button", name=re.compile("done|Done|Undo")).count() >= 1,
       "a day just marked done stays on screen")

    # D2 and D4: Sections.
    tab("By book section")
    toggles = root.locator("button[aria-expanded][data-course-toggle]")
    ok(toggles.count() >= 2 and root.locator("button[data-course-toggle][aria-expanded=true]").count() == 1,
       f"one of {toggles.count()} courses is open")
    ok(p.get_by_test_id("sections-days").count() == 0, "day by day is not stacked under the courses")
    rows = p.locator('[data-testid^="section-row-"]')
    before = rows.count()
    box = rows.first.get_by_role("checkbox")
    key = rows.first.get_attribute("data-testid")
    box.click()
    p.wait_for_timeout(700)
    row = p.get_by_test_id(key)
    ok(row.count() == 1 and row.get_by_role("checkbox").is_checked() and rows.count() == before, "a ticked section stays in its place")
    ok(row.locator(".line-through").count() >= 1, "crossed out")
    undo = row.get_by_role("button", name=re.compile("^Undo"))
    ok(undo.count() == 1, "with an Undo button")
    if undo.count():
        undo.click()
        p.wait_for_timeout(600)
        ok(not p.get_by_test_id(key).get_by_role("checkbox").is_checked(), "Undo unticks it")
    p.get_by_test_id("sections-tab").get_by_role("button", name="Day by day", exact=True).click()
    p.wait_for_timeout(500)
    ok(p.get_by_test_id("sections-days").count() == 1 and rows.count() == 0, "Day by day is its own view")
    root.get_by_role("button", name="By course", exact=True).click()
    p.wait_for_timeout(500)

    # D5 and D6 on every tab.
    ok(p.locator("main").count() == 1, "one main landmark on the page")
    for name in ALL:
        tab(name)
        unnamed = p.evaluate(UNNAMED)
        ok(not unnamed, f"{name}: every control has a name ({len(unnamed)} without: {unnamed[:3]})")
        small = p.evaluate(SMALL_TEXT)
        ok(not small, f"{name}: no text under 12px ({len(small)}: {small[:3]})")

    # Phone: content starts high and the pages are short.
    p.set_viewport_size({"width": 390, "height": 844})
    tab("By book section")
    top = root.get_by_role("heading", name="Study by section").bounding_box()["y"]
    ok(top < 520, f"on a phone it starts near the top (at {top:.0f}px)")
    height = p.evaluate("document.documentElement.scrollHeight")
    ok(height < 7000, f"and is short ({height}px)")
    tab("Day by day")
    height = p.evaluate("document.documentElement.scrollHeight")
    ok(height < 6000, f"Day by day is short on a phone ({height}px)")
    ok(p.evaluate("document.documentElement.scrollWidth") <= 390, "nothing spills sideways")

    ok(not errors, f"no page errors {errors[:3]}")
    browser.close()

print("\n" + (f"{len(fails)} FAILED:\n  " + "\n  ".join(fails) if fails else "ALL PASSED"))
sys.exit(1 if fails else 0)
