"""Course Planner speeds (local build at :4173): every quarter step to 4x, for all courses or for one, and kept."""
import json, os, re
from playwright.sync_api import sync_playwright

B = "http://localhost:4173/"
KEY = "studyhub.v1.coursePlan"
HERE = os.path.dirname(os.path.abspath(__file__))
fails, errs = [], []
STEPS = ["1x", "1.25x", "1.5x", "1.75x", "2x", "2.25x", "2.5x", "2.75x", "3x", "3.25x", "3.5x", "3.75x", "4x"]


def ok(c, m):
    print(f"{'ok  ' if c else 'FAIL'} {m}")
    if not c:
        fails.append(m)


with sync_playwright() as pw:
    b = pw.chromium.launch(args=["--no-sandbox"])
    p = b.new_context(viewport={"width": 1360, "height": 900}, service_workers="block").new_page()
    p.on("pageerror", lambda e: errs.append(str(e)[:200]))
    p.on("console", lambda m: m.type == "error" and "ERR_TUNNEL" not in m.text and errs.append(m.text[:200]))

    def state():
        return json.loads(p.evaluate(f"localStorage.getItem('{KEY}')"))

    def open_timeline():
        p.goto(B + "#/course-planner")
        p.reload()
        p.wait_for_timeout(1500)
        button = p.get_by_role("button", name="Use the example plan")
        if button.count():
            button.click()
            p.wait_for_timeout(700)
        p.get_by_role("button", name="Setup", exact=True).click()
        p.wait_for_timeout(500)

    open_timeline()
    picks = p.locator("select[aria-label^='Speed for ']:not([aria-label='Speed for every course'])")
    ok(picks.count() >= 4, f"each active course has its own speed ({picks.count()})")
    if picks.count():
        first = picks.first
        ok([t.strip() for t in first.locator("option").all_inner_texts()] == STEPS, "every quarter step from 1x to 4x")
        first.scroll_into_view_if_needed()
        os.makedirs(os.path.join(HERE, "shots"), exist_ok=True)
        p.screenshot(path=os.path.join(HERE, "shots", "speed_desk.png"))
        heads = p.locator("main").inner_text()
        first.select_option("3")
        p.wait_for_timeout(700)
        own = state()["settings"].get("courseSpeeds") or {}
        ok(list(own.values()) == [3], f"3x is set for that course alone ({own})")
        ok(all(picks.nth(i).input_value() == "1" for i in range(1, picks.count())), "the others stay at 1x")
        ok(p.locator("main").inner_text() != heads, "and the plan is worked out again")
        open_timeline()
        ok(picks.first.input_value() == "3", "it is kept after a reload")
        p.get_by_label("Speed for every course").select_option("1.5")
        p.wait_for_timeout(700)
        st = state()["settings"]
        ok(st["engSpeed"] == 1.5 and not st.get("courseSpeeds") and all(picks.nth(i).input_value() == "1.5" for i in range(picks.count())), "a speed for every course replaces the single ones")
        m = b.new_context(viewport={"width": 390, "height": 844}, service_workers="block").new_page()
        m.goto(B + "#/course-planner")
        m.wait_for_timeout(1500)
        if m.get_by_role("button", name="Use the example plan").count():
            m.get_by_role("button", name="Use the example plan").click()
            m.wait_for_timeout(700)
        m.get_by_role("button", name="Setup", exact=True).click()
        m.wait_for_timeout(500)
        ok(m.locator("select[aria-label^='Speed for ']:not([aria-label='Speed for every course'])").first.is_visible(), "the picker shows on a phone")
        m.get_by_label("Speed for every course").screenshot(path=os.path.join(HERE, "shots", "speed_phone.png"))
        ok(m.evaluate("() => document.documentElement.scrollWidth <= 391"), "fits a phone")
    ok(not errs, f"no console errors: {errs[:3]}")
    b.close()

print("\nALL PASSED" if not fails else f"\n{len(fails)} FAILED")
raise SystemExit(1 if fails else 0)
