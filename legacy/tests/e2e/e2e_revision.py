"""Dated review in the browser: a topic you add and a question you missed come due on Today. Build served on :4173."""
import os
import sys

from playwright.sync_api import sync_playwright

LOCAL = os.environ.get("APP_URL", "http://localhost:4173/")
FAILS, ERRORS = [], []


def check(cond, msg):
    print(("ok   " if cond else "FAIL ") + msg)
    if not cond:
        FAILS.append(msg)


with sync_playwright() as pw:
    b = pw.chromium.launch(args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1280, "height": 900})
    p = ctx.new_page()
    p.on("pageerror", lambda e: ERRORS.append(str(e)))
    main = p.locator("main#main").first
    p.clock.install(time="2027-03-01T10:00:00")
    p.goto(LOCAL + "#/")
    p.wait_for_function("() => (JSON.parse(localStorage.getItem('studyhub.v1.questions') || '[]').length) === 7443", timeout=60000)
    check(main.get_by_role("heading", name="Due for review").count() == 0, "nothing is shown before anything is in review")

    p.goto(LOCAL + "#/subjects/os")
    main.locator("a[href*='#/topics/']").first.wait_for(timeout=30000)
    href = main.locator("a[href*='#/topics/']").first.get_attribute("href")
    p.goto(LOCAL + href)
    main.get_by_role("button", name="Add to review").click()
    check(main.get_by_text("due today").count() == 1, "a topic added to review is due at once")

    p.goto(LOCAL + "#/questions/bk-os-S-1.1")
    main.get_by_role("button", name="Missed it").click()
    p.wait_for_timeout(1200)  # answering moves on to the next question: come back to this one
    p.goto(LOCAL + "#/questions/bk-os-S-1.1")
    main.get_by_text("Next review").wait_for(timeout=10000)
    check(main.get_by_text("Next review").count() == 1, "a missed question shows its next review")

    p.clock.set_system_time("2027-03-02T10:00:00")
    p.goto(LOCAL + "#/")
    p.reload()
    panel = main.get_by_role("region", name="Due for review")
    panel.wait_for(timeout=30000)
    check("1 question you missed earlier" in panel.inner_text(), "the next day the missed question is due")
    check(panel.get_by_role("button", name="I revised").count() == 1, "with the topic")
    p.screenshot(path="/home/claude/review.png")
    panel.get_by_role("button", name="I revised").click()
    check(panel.get_by_role("button", name="I revised").count() == 0, "a revised topic leaves today's list")
    panel.get_by_role("link", name="Practise them").click()
    main.get_by_role("button", name="Start session").wait_for()
    check(main.get_by_text("1 question ready").count() == 1, "Practise opens just the due question")
    p.set_viewport_size({"width": 390, "height": 800})
    p.goto(LOCAL + "#/")
    p.wait_for_timeout(500)
    check(p.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth"), "no sideways scrolling on a phone")
    b.close()

check(not ERRORS, f"no page errors ({ERRORS[:3]})")
print(f"\n{len(FAILS)} FAILED" if FAILS else "\nALL PASSED")
sys.exit(1 if FAILS else 0)
