"""Typing a book question in from your own copy, and Practice asking for the book first. Build served on :4173."""
import os
import re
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
    p.goto(LOCAL + "#/questions")
    p.wait_for_function("() => (JSON.parse(localStorage.getItem('studyhub.v1.questions') || '[]').length) === 7443", timeout=60000)
    p.goto(LOCAL + "#/questions/bk-os-S-1.1")
    main.get_by_role("button", name="Type this question in").click()
    main.get_by_label("The question, as printed in your book").fill("What are the three main purposes of an operating system?")
    main.get_by_label("Your answer (optional)").fill("Run programs, manage resources, offer a convenient interface.")
    main.get_by_role("button", name="Save").click()
    check(main.get_by_text("What are the three main purposes of an operating system?").count() == 1, "the typed question shows on its page")
    p.wait_for_timeout(600)
    p.reload()
    main.get_by_text("What are the three main purposes").wait_for(timeout=30000)
    check("Run programs" not in main.inner_text(), "after a reload the question is there and the answer stays hidden")
    main.get_by_role("button", name="Submit and see answer").click()
    check(main.get_by_text("Run programs, manage resources").count() == 1, "your answer is shown after you try")
    check(main.get_by_role("button", name="Edit your copy").count() == 1, "it can be edited later")

    p.goto(LOCAL + "#/practice?type=book&subject=os")
    note = main.get_by_role("region", name="Books to link")
    note.wait_for(timeout=30000)
    check("Silberschatz" in note.inner_text() and note.get_by_role("button", name="Choose your Silberschatz 10e PDF").count() == 1, "Practice asks for the book's PDF before you start")
    check(main.get_by_text("1 question ready").count() == 1, "only the question you typed is ready by itself, not the bare numbers")
    main.get_by_role("checkbox", name=re.compile("open beside me")).check()
    check(main.get_by_role("button", name="Start session").is_enabled(), "but you can, with the book beside you")
    p.set_viewport_size({"width": 390, "height": 800})
    p.wait_for_timeout(300)
    check(p.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth"), "no sideways scrolling on a phone")
    p.screenshot(path="/home/claude/booktext.png", full_page=True)
    p.set_viewport_size({"width": 1280, "height": 900})

    # a session survives a reload
    main.get_by_role("button", name="Start session").click()
    main.get_by_text("Question 1 of 10").wait_for()
    main.get_by_role("button", name="Skip").click()
    main.get_by_text("Question 2 of 10").wait_for()
    p.wait_for_timeout(600)
    p.reload()
    resume = main.get_by_role("region", name="Unfinished session")
    resume.wait_for(timeout=30000)
    check("Question 2 of 10" in resume.inner_text(), "after a reload the unfinished session is offered")
    resume.get_by_role("button", name="Resume").click()
    check(main.get_by_text("Question 2 of 10").count() == 1, "and resumes on the same question")
    main.get_by_role("button", name="End").click()
    p.reload()
    main.get_by_role("button", name="Start session").wait_for(timeout=30000)
    check(main.get_by_role("region", name="Unfinished session").count() == 0, "an ended session is not offered again")
    b.close()

check(not ERRORS, f"no page errors ({ERRORS[:3]})")
print(f"\n{len(FAILS)} FAILED" if FAILS else "\nALL PASSED")
sys.exit(1 if FAILS else 0)
