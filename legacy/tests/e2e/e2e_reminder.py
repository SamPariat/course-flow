"""Settings: a daily reminder — one notification at your time while the app is open, and a calendar file.

Run against a preview build:  APP_URL=http://localhost:4173/ python3 tests/e2e/e2e_reminder.py
"""
import datetime as dt
import os
import sys

from playwright.sync_api import sync_playwright

B = os.environ.get("APP_URL", "http://localhost:4173/")
fails = []


def ok(cond, name):
    print(("ok   " if cond else "FAIL ") + name)
    if not cond:
        fails.append(name)


# record notifications instead of showing them
STUB = """
  window.__notes = []
  const keep = (title, o) => { window.__notes.push(title + ' | ' + (o && o.body)) }
  window.Notification = class { constructor(t, o) { keep(t, o) } static permission = 'default'; static async requestPermission() { window.__asked = true; window.Notification.permission = 'granted'; return 'granted' } }
  if (window.ServiceWorkerRegistration) ServiceWorkerRegistration.prototype.showNotification = async function (t, o) { keep(t, o) }
  if (sessionStorage.getItem('granted')) window.Notification.permission = 'granted'
"""

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = browser.new_context(viewport={"width": 1366, "height": 900}, timezone_id="UTC", accept_downloads=True)
    ctx.add_init_script(STUB)
    p = ctx.new_page()
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)[:200]))
    p.clock.install(time=dt.datetime(2027, 1, 4, 17, 50, tzinfo=dt.timezone.utc))
    p.clock.resume()
    p.goto(B + "#/settings")
    card = p.locator("#reminders")
    card.wait_for(timeout=60000)
    ok(card.get_by_label("Reminder time").count() == 0, "off to begin with")
    card.get_by_role("radiogroup", name="Daily study reminder").get_by_text("On", exact=True).click()
    p.wait_for_timeout(300)
    ok(p.evaluate("window.__asked === true"), "turning it on asks for notification permission")
    p.evaluate("sessionStorage.setItem('granted', '1')")
    card.get_by_label("Reminder time").fill("18:00")
    p.wait_for_timeout(500)
    ok(p.evaluate("window.__notes.length") == 0, "nothing before the time")
    p.clock.fast_forward(11 * 60 * 1000)
    p.wait_for_timeout(800)
    notes = p.evaluate("window.__notes")
    ok(len(notes) == 1 and notes[0].startswith("CourseFlow | "), f"one notification at the time {notes}")
    p.clock.fast_forward(5 * 60 * 1000)
    p.wait_for_timeout(500)
    ok(p.evaluate("window.__notes.length") == 1, "only once a day")
    p.reload()
    card.wait_for(timeout=60000)
    p.clock.fast_forward(60 * 1000)
    p.wait_for_timeout(500)
    ok(p.evaluate("window.__notes.length") == 0, "not again after a reload")
    ok(card.get_by_label("Reminder time").input_value() == "18:00", "the time is kept")
    p.clock.fast_forward(24 * 60 * 60 * 1000 - 60 * 1000 * 6)
    p.wait_for_timeout(800)
    ok(p.evaluate("window.__notes.length") == 1, "and again the next day")

    with p.expect_download() as d:
        card.get_by_role("button", name="Add to my calendar").click()
    f = d.value
    text = open(f.path(), encoding="utf-8").read()
    ok(f.suggested_filename.endswith(".ics") and "RRULE:FREQ=DAILY" in text and "T180000" in text, f"calendar file for when the app is closed ({f.suggested_filename})")

    p.set_viewport_size({"width": 390, "height": 800})
    p.wait_for_timeout(500)
    ok(p.evaluate("document.documentElement.scrollWidth") <= 391, "no sideways scroll on a phone")
    ok(not errors, f"no page errors {errors[:2]}")
    browser.close()

print("ALL PASSED" if not fails else f"{len(fails)} FAILED")
sys.exit(1 if fails else 0)
