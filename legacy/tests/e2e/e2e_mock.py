"""Timed mock test in the browser: set up, answer, survive a reload, mark, see the result. Build served on :4173."""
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
    p = b.new_page(viewport={"width": 1280, "height": 900})
    p.on("pageerror", lambda e: ERRORS.append(str(e)))
    main = p.locator("main#main")
    p.clock.install(time="2027-03-01T10:00:00")
    p.goto(LOCAL + "#/")
    p.wait_for_function("() => (JSON.parse(localStorage.getItem('studyhub.v1.questions') || '[]').length) === 7443", timeout=60000)
    # two questions of your own in Software Engineering: one marked by the app, one by you
    p.evaluate("""() => {
      const k = 'studyhub.v1.questions', qs = JSON.parse(localStorage.getItem(k)), now = new Date().toISOString()
      qs.push({ id: 'q-mcq', subjectId: 'se', type: 'mcq', statement: 'Pick the second', options: ['first', 'second'], correctOption: 1, createdAt: now, updatedAt: now })
      qs.push({ id: 'q-short', subjectId: 'se', type: 'short', statement: 'Define cohesion', answer: 'How strongly a module belongs together.', createdAt: now, updatedAt: now })
      localStorage.setItem(k, JSON.stringify(qs))
    }""")
    p.reload()
    p.goto(LOCAL + "#/mock")
    main.get_by_label("Subject").select_option("se")
    check("2 questions" in main.inner_text(), "only questions you can read are counted")
    main.get_by_label("Minutes").fill("5")
    main.get_by_role("button", name="Start test").click()
    timer = main.get_by_role("timer")
    check(timer.inner_text().strip() in ("5:00", "4:59"), f"the clock starts at 5 minutes ({timer.inner_text()})")

    def open_question(text):
        for n in (1, 2):
            main.get_by_role("button", name=f"Question {n}").first.click()
            if main.get_by_text(text).count():
                return True
        return False

    check(open_question("Pick the second"), "the multiple-choice question is in the test")
    main.get_by_role("radio").nth(1).check()
    open_question("Define cohesion")
    main.get_by_label("Your answer").fill("Belonging together")
    check("How strongly" not in main.inner_text(), "the model answer is hidden during the test")
    p.clock.run_for(60000)
    p.reload()
    main.get_by_role("timer").wait_for(timeout=30000)
    check(main.get_by_role("timer").inner_text().strip().startswith(("4:0", "3:5")), f"after a reload the clock kept running ({main.get_by_role('timer').inner_text()})")
    check("2 of 2 written" in main.inner_text(), "and the answers are still there")
    p.screenshot(path="/home/claude/mock.png")

    p.clock.run_for(5 * 60000)
    main.get_by_role("heading", name="Mark your answers").wait_for()
    check(True, "time running out submits the test")
    check("How strongly" in main.inner_text() and "Belonging together" in main.inner_text(), "you compare your answer with the model answer")
    main.get_by_role("button", name="Wrong").click()
    main.get_by_role("button", name="Save result").click()
    main.get_by_role("heading", name="Test result").wait_for()
    text = main.inner_text()
    check("1 / 2" in text and "5:00" in text, "score and time taken are shown")
    main.get_by_role("button", name="Back to mock tests").click()
    check("1/2 in 5:00" in main.get_by_role("region", name="Past tests").inner_text(), "the result is kept in past tests")
    p.wait_for_timeout(600)
    p.reload()
    main.get_by_role("region", name="Past tests").wait_for(timeout=30000)
    check(main.get_by_role("timer").count() == 0, "a finished test does not come back")

    p.set_viewport_size({"width": 390, "height": 800})
    main.get_by_label("Subject").select_option("se")
    main.get_by_role("button", name="Start test").click()
    p.wait_for_timeout(300)
    check(p.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth"), "no sideways scrolling on a phone")
    main.get_by_role("button", name="Submit test").click()
    p.get_by_role("button", name="Submit", exact=True).click()
    main.get_by_role("heading", name="Mark your answers").wait_for()
    check(True, "submitting early asks first, then goes to marking")
    b.close()

check(not ERRORS, f"no page errors ({ERRORS[:3]})")
print(f"\n{len(FAILS)} FAILED" if FAILS else "\nALL PASSED")
sys.exit(1 if FAILS else 0)
