"""The study timer (local build at :4173): pick a length or type one, a break and a subject; it rings at the end, takes more
minutes, records exactly what ran, survives a reload, and Alt T starts it again with the same choice."""
import json, os
from playwright.sync_api import sync_playwright

B = "http://localhost:4173/"
HERE = os.path.dirname(os.path.abspath(__file__))
SHOTS = os.path.join(HERE, "shots") + "/"
os.makedirs(SHOTS, exist_ok=True)
fails, errs = [], []
# Counts the notes the page plays.
NOTES = """(() => { window.__notes = 0; const C = window.AudioContext; if (!C) return
  const make = C.prototype.createOscillator; C.prototype.createOscillator = function () { window.__notes++; return make.call(this) } })()"""


def ok(c, m):
    print(f"{'ok  ' if c else 'FAIL'} {m}")
    if not c:
        fails.append(m)


def att(p, tag):
    p.on("pageerror", lambda e: errs.append(f"{tag} pageerror: {e}"))
    p.on("console", lambda m: m.type == "error" and "youtube" not in (m.location.get("url") or "") + m.text and "ERR_TUNNEL" not in m.text and errs.append(f"{tag}: {m.text}"))


with sync_playwright() as pw:
    b = pw.chromium.launch(args=["--no-sandbox", "--autoplay-policy=no-user-gesture-required"])
    ctx = b.new_context(viewport={"width": 1366, "height": 900}, service_workers="block")
    ctx.add_init_script(NOTES)
    p = ctx.new_page()
    att(p, "desk")
    p.clock.install(time="2026-12-22T10:00:00")

    def get(key):
        return json.loads(p.evaluate(f"() => localStorage.getItem('studyhub.v1.{key}')") or "null")

    def later(t):
        p.clock.fast_forward(t)
        p.wait_for_timeout(900)

    clock = p.get_by_role("timer")
    setup = p.get_by_role("dialog", name="Study timer")
    up = p.get_by_role("dialog", name="Time is up")
    over = p.get_by_role("dialog", name="Break is over")

    p.goto(B)
    p.wait_for_timeout(2000)
    p.get_by_role("button", name="Start timer").click()
    ok(setup.is_visible() and setup.get_by_role("radio", name="No limit").is_checked(), "Start timer asks how long, and starts with no limit")
    ok(all(setup.get_by_role("radio", name=n).count() == 1 for n in ("25 min", "45 min", "60 min", "Custom")), "25, 45, 60 or your own length")
    setup.get_by_role("radio", name="Custom").check()
    setup.get_by_label("Your length").fill("13:00")
    setup.get_by_role("button", name="Start", exact=True).click()
    ok("12 h" in setup.inner_text() and get("timer") is None, "more than 12 h is refused, with the reason")
    setup.get_by_label("Your length").fill("1")
    setup.get_by_label("Break in minutes").fill("1")
    setup.get_by_label("Subject").select_option("os")
    p.screenshot(path=SHOTS + "timer_setup.png")
    setup.get_by_role("button", name="Start", exact=True).click()
    p.wait_for_timeout(600)
    ok(setup.is_hidden() and ("0:5" in clock.inner_text() or "1:00" in clock.inner_text()), f"it counts down: {clock.inner_text()!r}")

    later("01:30")
    ok(up.is_visible() and p.evaluate("window.__notes") > 0, "at the end it shows a message and plays a sound")
    ok(get("sessions") in (None, []), "nothing is recorded until you say")
    p.screenshot(path=SHOTS + "timer_up.png")
    up.get_by_role("button", name="Add 5 min").click()
    p.wait_for_timeout(500)
    ok(up.is_hidden() and ("5:00" in clock.inner_text() or "4:5" in clock.inner_text()), f"5 more minutes: {clock.inner_text()!r}")
    later("06:00")
    up.get_by_label("Other minutes").fill("2")
    up.get_by_role("button", name="Add", exact=True).click()
    later("03:00")
    ok(up.is_visible(), "or any number of minutes, and it rings again")
    up.get_by_role("button", name="Start the 1 min break").click()
    p.wait_for_timeout(700)
    s = get("sessions")
    ok(len(s) == 1 and s[0]["minutes"] == 8 and s[0]["subjectId"] == "os" and s[0]["label"] == "OS study", f"the round is recorded: 1 + 5 + 2 minutes on OS, not the time after it ended: {[(x['minutes'], x.get('subjectId')) for x in s]}")
    ok("Break" in clock.inner_text(), f"the break runs: {clock.inner_text()!r}")
    later("01:30")
    ok(over.is_visible(), "the break ends with a message")
    later("10:00")
    ok(get("timer") and "Break" in clock.inner_text() and len(get("sessions")) == 1, "the next round does not start by itself")
    over.get_by_role("button", name="Start the next round").click()
    p.wait_for_timeout(600)
    ok("Break" not in clock.inner_text() and ("0:5" in clock.inner_text() or "1:00" in clock.inner_text()), f"and starts when you press: {clock.inner_text()!r}")
    later("02:00")
    up.get_by_role("button", name="Finish session").click()
    f = p.get_by_role("dialog", name="Finish study session")
    ok(f.get_by_label("Actual minutes").input_value() == "1", "finishing offers the minutes of the round")
    f.get_by_role("button", name="Record session").click()
    p.wait_for_timeout(600)
    ok(len(get("sessions")) == 2 and get("timer") is None, "and records it")

    # Remembered, and kept over a reload.
    p.get_by_role("button", name="Start timer").click()
    ok(setup.get_by_role("radio", name="Custom").is_checked() and setup.get_by_label("Your length").input_value() == "1" and setup.get_by_label("Subject").input_value() == "os", "the last choice is remembered")
    setup.get_by_role("radio", name="25 min").check()
    setup.get_by_label("Break in minutes").fill("")
    setup.get_by_role("button", name="Start", exact=True).click()
    later("10:00")
    p.reload()
    p.wait_for_timeout(2500)
    ok("14:5" in clock.inner_text() or "15:00" in clock.inner_text(), f"a running timer survives a reload: {clock.inner_text()!r}")
    later("20:00")
    p.reload()
    p.wait_for_timeout(2500)
    ok(up.is_visible(), "one that ended while you were away says so")
    up.get_by_role("button", name="Later").click()
    p.get_by_role("button", name="Time is up").click()
    ok(up.is_visible(), "and can be reopened from the top bar")
    up.get_by_role("button", name="Finish session").click()
    ok(f.get_by_label("Actual minutes").input_value() == "25", "with 25 minutes, not 30")
    f.get_by_role("button", name="Discard").click()
    p.wait_for_timeout(500)
    p.locator("main").click(position={"x": 5, "y": 5})
    p.keyboard.press("Alt+KeyT")
    p.wait_for_timeout(600)
    ok(setup.is_hidden() and ("25:00" in clock.inner_text() or "24:5" in clock.inner_text()), f"Alt T starts straight away with it: {clock.inner_text()!r}")
    p.keyboard.press("Alt+KeyT")
    p.wait_for_timeout(300)
    ok("paused" in clock.inner_text(), "and pauses it")

    m = b.new_context(viewport={"width": 390, "height": 844}, service_workers="block").new_page()
    att(m, "phone")
    m.goto(B)
    m.wait_for_timeout(2000)
    m.get_by_role("button", name="Timer", exact=True).click()
    ok(m.get_by_role("dialog", name="Study timer").get_by_role("button", name="Start", exact=True).is_visible() and m.evaluate("() => document.documentElement.scrollWidth <= 391"), "the panel fits a phone")
    m.screenshot(path=SHOTS + "timer_phone.png")

    ok(not errs, f"no console errors: {errs[:3]}")
    b.close()

print("\nALL PASSED" if not fails else f"\n{len(fails)} FAILED")
raise SystemExit(1 if fails else 0)
