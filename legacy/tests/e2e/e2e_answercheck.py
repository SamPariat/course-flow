"""Question Bank: a written answer is compared with the model answer (or your topic notes), as advice.

Run against a preview build:  APP_URL=http://localhost:4173/ python3 tests/e2e/e2e_answercheck.py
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


MODEL = "Four conditions:\n\n- Mutual exclusion: a resource is held by one process at a time.\n- Circular wait: processes form a cycle, each waiting on the next."

SEED = """([model]) => {
  const now = new Date().toISOString()
  const q = (id, extra) => ({ id, subjectId: 'os', type: 'long', statement: 'Name the conditions for deadlock ' + id, createdAt: now, updatedAt: now, ...extra })
  localStorage.setItem('studyhub.v1.questions', JSON.stringify([q('with', { answer: model }), q('notes', { topicId: 'T1', type: 'conceptual' }), q('none'), q('code', { type: 'programming', answer: model })]))
  localStorage.setItem('studyhub.v1.notes', JSON.stringify({ T1: { text: model, updatedAt: now } }))
}"""

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = browser.new_context(viewport={"width": 390, "height": 800})
    p = ctx.new_page()
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)[:200]))
    p.goto(B)
    p.wait_for_timeout(2500)
    p.evaluate(SEED, [MODEL])
    panel = p.get_by_test_id("answer-check")

    def attempt(qid, text):
        p.goto(B + f"#/questions/{qid}")
        p.reload()
        p.get_by_role("textbox").first.wait_for(timeout=60000)
        p.get_by_role("textbox").first.fill(text)
        ok(panel.count() == 0, f"{qid}: nothing before you submit")
        p.get_by_role("button", name="Submit and see answer").click()
        p.wait_for_timeout(400)

    attempt("with", "Mutual exclusion: only one process holds the resource.")
    ok(panel.count() == 1, "compared after submitting")
    t = panel.inner_text() if panel.count() else ""
    ok("model answer" in t and "Circular wait" in t and "Mutual exclusion: a resource" not in t, f"lists only the point left out ({t[:90]!r})")
    ok("not a grade" in t, "says it is advice, not a grade")
    ok(p.get_by_role("button", name="Got it").count() == 1, "you still mark yourself")
    ok(p.evaluate("document.documentElement.scrollWidth") <= 391, "no sideways scroll on a phone")

    attempt("notes", "Mutual exclusion: only one process holds the resource.")
    t = panel.inner_text() if panel.count() else ""
    ok("your notes" in t and "Circular wait" in t, f"with no model answer it uses your topic notes ({t[:90]!r})")

    attempt("none", "Mutual exclusion: only one process holds the resource.")
    ok(panel.count() == 0, "nothing to compare with: nothing shown")
    attempt("code", "while (true) { lock(); unlock(); }")
    ok(panel.count() == 0, "code answers are not compared word by word")

    ok(not errors, f"no page errors {errors[:2]}")
    browser.close()

print("ALL PASSED" if not fails else f"{len(fails)} FAILED")
sys.exit(1 if fails else 0)
