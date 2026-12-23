"""Software Engineering is a whole subject: syllabus, workload and Pressman questions. Build served on :4173."""
import sys

from playwright.sync_api import sync_playwright

LOCAL = "http://localhost:4173/"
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
    p.goto(LOCAL + "#/subjects/se")
    main.get_by_text("Requirement Engineering").first.wait_for(timeout=60000)
    check("Unit 5" in main.inner_text() or "Unit V" in main.inner_text(), "the SE subject shows its units")
    p.wait_for_function("() => (JSON.parse(localStorage.getItem('studyhub.v1.questions') || '[]').filter(q => q.id.startsWith('bk-se-')).length) === 385", timeout=60000)
    check(True, "a new account has the 385 Pressman questions")
    p.goto(LOCAL + "#/questions/bk-se-Q-26.1")
    main.get_by_text("Problem 26.1").first.wait_for(timeout=30000)
    text = main.inner_text()
    check("Pressman 7e, part 2" in text and "PDF page 348" in text, "a question names its book part and page")

    # an account from before SE arrived gets it at the next start
    p.evaluate("""() => {
      const get = k => JSON.parse(localStorage.getItem('studyhub.v1.' + k)), set = (k, v) => localStorage.setItem('studyhub.v1.' + k, JSON.stringify(v))
      set('questions', get('questions').filter(q => !q.id.startsWith('bk-se-')))
      const s = get('syllabi'); delete s.se; set('syllabi', s)
      const prefs = get('prefs'); prefs.added = prefs.added.filter(x => !x.startsWith('se-subject')); set('prefs', prefs)
    }""")
    p.reload()
    p.wait_for_function("() => (JSON.parse(localStorage.getItem('studyhub.v1.questions') || '[]').filter(q => q.id.startsWith('bk-se-')).length) === 385 && !!JSON.parse(localStorage.getItem('studyhub.v1.syllabi') || '{}').se", timeout=60000)
    check(True, "an existing account is given the SE syllabus and questions")
    b.close()

check(not ERRORS, f"no page errors ({ERRORS[:3]})")
print(f"\n{len(FAILS)} FAILED" if FAILS else "\nALL PASSED")
sys.exit(1 if FAILS else 0)
