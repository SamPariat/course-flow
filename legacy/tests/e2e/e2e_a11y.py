"""Automatic accessibility check (axe-core) of every page, on a computer and a phone, plus damaged data and a few keys."""
import json, os
from playwright.sync_api import sync_playwright

B = os.environ.get("APP_URL", "http://localhost:4173/")
AXE = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../node_modules/axe-core/axe.min.js"), encoding="utf-8").read()
fails = []


def ok(c, m):
    print(("ok   " if c else "FAIL ") + m)
    if not c:
        fails.append(m)


PAGES = ["", "course-planner", "course-planner?tab=eng-timeline", "course-planner?tab=overlap", "course-planner?tab=sections", "course-planner?tab=engineering", "subjects", "subjects/os", "subjects/daa/import",
         "topics", "topics/os-pdf-u3-t2", "classroom", "classroom?r=plan%3Aos_full&v=L3", "classroom?view=notes", "classroom?view=bookmarks", "questions", "practice", "mock", "analytics", "settings", "planner", "group", "search", "nowhere", "welcome"]

with sync_playwright() as pw:
    b = pw.chromium.launch(args=["--no-sandbox"])
    for size in ((1366, 900), (390, 844)):
        c = b.new_context(viewport={"width": size[0], "height": size[1]}, reduced_motion="reduce")
        p = c.new_page()
        p.goto(B + "#/course-planner")
        p.get_by_test_id("setup-wizard").get_by_role("button", name="Use the example plan").click()
        p.wait_for_timeout(2500)
        for r in PAGES:
            p.goto(B + "#/" + r)
            p.wait_for_timeout(1800)
            p.evaluate(AXE)
            found = p.evaluate("""() => axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'heading-order', 'page-has-heading-one'].slice(0, 4), rules: { 'heading-order': { enabled: true }, 'page-has-heading-one': { enabled: true } }, resultTypes: ['violations'], iframes: false })
              .then((x) => x.violations.map((v) => `${v.id} x${v.nodes.length}: ${v.nodes[0].target.join(' ')} | ${(v.nodes[0].any[0] || v.nodes[0].all[0] || v.nodes[0].none[0] || {}).message || ''}`.slice(0, 260)))""")
            ok(not found, f"{size[0]} /{r}: {found or 'nothing found'}")
            wide = p.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
            if wide > 1:
                ok(False, f"{size[0]} /{r} scrolls sideways by {wide}px")
        c.close()

    # Damaged data: said, kept, and not written over by opening Course Planner.
    p = b.new_context(viewport={"width": 1366, "height": 900}).new_page()
    p.goto(B + "#/course-planner")
    p.get_by_test_id("setup-wizard").get_by_role("button", name="Use the example plan").click()
    p.wait_for_timeout(1500)
    cut = p.evaluate("() => { const t = localStorage.getItem('studyhub.v1.coursePlan').slice(0, 5000); window.__cut = t; return t }")
    p.goto("about:blank")
    p.goto(B)
    p.evaluate("(t) => { window.addEventListener('pagehide', () => localStorage.setItem('studyhub.v1.coursePlan', t)) }", cut)
    p.reload()
    p.wait_for_timeout(2500)
    card = p.get_by_role("alert").filter(has_text="could not read your course plan")
    ok(card.count() == 1, "a cut-off plan is said, instead of starting again")
    p.goto(B + "#/course-planner")
    p.wait_for_timeout(2500)
    kept = p.evaluate("() => { const d = JSON.parse(localStorage.getItem('studyhub.v1.damaged')); return JSON.parse(localStorage.getItem('studyhub.v1.' + d[0].key)) }")
    ok(kept == cut and card.count() == 1, "its copy is kept whole after opening Course Planner")
    with p.expect_download() as dl:
        card.get_by_role("button", name="Download the damaged copy").click()
    ok(cut[:200] in json.load(open(dl.value.path(), encoding="utf-8"))["parts"][0]["text"], "and can be downloaded")
    b.close()

print("ALL PASSED" if not fails else f"{len(fails)} FAILED")
raise SystemExit(1 if fails else 0)
