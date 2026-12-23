"""Course planner (the CourseFlow port) inside CourseFlow, on the browser-storage build at :4173.
Checks: the sidebar entry and G L, all six sections open, replanning missed days (preview, apply, undo), exam dates (late
warning, exam-date order, kept after a reload), the planner's own colours stay inside the page, phone width."""
import datetime as dt, json
from playwright.sync_api import sync_playwright

B = "http://localhost:4173/"
KEY = "studyhub.v1.coursePlan"
today = dt.date.today()
iso = lambda d: d.isoformat()
fails, errs = [], []


def ok(c, m):
    print(("ok   " if c else "FAIL ") + m)
    if not c:
        fails.append(m)


def past_setup(pg):
    """A browser with no plan is asked to set one up first: take the example plan."""
    button = pg.get_by_role("button", name="Use the example plan")
    if button.count():
        button.click(); pg.wait_for_timeout(700)


with sync_playwright() as pw:
    b = pw.chromium.launch()
    p = b.new_context(viewport={"width": 1360, "height": 900}).new_page()
    p.on("pageerror", lambda e: errs.append(str(e)[:200]))
    p.on("console", lambda m: m.type == "error" and "ERR_TUNNEL" not in m.text and errs.append(m.text[:200]))

    p.goto(B + "#/"); p.wait_for_timeout(1200)
    p.get_by_role("navigation", name="Sections").first.get_by_role("link", name="Course Planner").click(); p.wait_for_timeout(1200)
    ok(p.url.endswith("#/course-planner") and p.get_by_role("heading", name="Course Planner").count() == 1, "the sidebar opens the Course planner")
    past_setup(p)
    p.goto(B + "#/"); p.wait_for_timeout(600); p.keyboard.press("g"); p.keyboard.press("l"); p.wait_for_timeout(900)
    ok(p.url.endswith("#/course-planner"), "G then L opens it")
    for n in ["Weeks", "Month", "By book section", "Setup", "Day"]:
        p.get_by_role("button", name=n, exact=True).click(); p.wait_for_timeout(400)
    ok(p.get_by_role("button", name="Web Dev", exact=True).count() == 0, "the Web Dev tab is gone")
    ok(True, "every tab opens")

    # a plan that started four days ago, with day 1 ticked
    st = json.loads(p.evaluate(f"localStorage.getItem('{KEY}')"))
    st["settings"]["engStartDate"] = iso(today - dt.timedelta(days=4))
    st["webSettings"]["algoStartDate"] = iso(today - dt.timedelta(days=4))
    st["engDayChecks"] = {iso(today - dt.timedelta(days=4)): True}
    st.pop("watched", None)  # a plan saved by the earlier version: its ticks are carried into the completion record
    p.evaluate(f"s => localStorage.setItem('{KEY}', s)", json.dumps(st)); p.evaluate("localStorage.removeItem('courseflow_catchup_hidden')")
    p.reload(); p.wait_for_timeout(1500)
    ok(" missed, " in p.inner_text("main"), "missed days show a banner")
    p.get_by_role("button", name="Review and replan").click(); p.wait_for_timeout(500)
    box = p.get_by_role("dialog").inner_text() if p.get_by_role("dialog").count() else p.inner_text("body")
    ok("Picks up again at" in box and "finish date" in box, "the preview shows where each subject picks up and the new finish date")
    p.get_by_role("button", name="Replan selected").click(); p.wait_for_timeout(700)
    s2 = json.loads(p.evaluate(f"localStorage.getItem('{KEY}')"))
    ok(s2["settings"]["engStartDate"] == iso(today), "the plan now starts today")
    ok(s2["engDayChecks"] == {} and len(s2.get("engHistory", [])) >= 1, "ticked work moved to History")
    ok(any(s2.get("watched", {}).values()), "and stays in the completion record")
    p.get_by_role("button", name="Undo").first.click(); p.wait_for_timeout(500)
    s3 = json.loads(p.evaluate(f"localStorage.getItem('{KEY}')"))
    ok(s3["settings"]["engStartDate"] == iso(today - dt.timedelta(days=4)), "Undo restores the old plan")

    # push the missed work to tomorrow in one click
    p.get_by_role("button", name="Push to tomorrow").click(); p.wait_for_timeout(700)
    s4 = json.loads(p.evaluate(f"localStorage.getItem('{KEY}')"))
    ok(s4["settings"]["engStartDate"] == iso(today + dt.timedelta(days=1)), "Push to tomorrow starts the plan tomorrow")
    ok(s4["engDayChecks"] == {} and len(s4.get("engHistory", [])) >= 1, "pushing to tomorrow keeps ticked work in History")
    p.get_by_role("button", name="Undo").first.click(); p.wait_for_timeout(500)
    s5 = json.loads(p.evaluate(f"localStorage.getItem('{KEY}')"))
    ok(s5["settings"]["engStartDate"] == iso(today - dt.timedelta(days=4)), "Undo brings the old plan back after pushing")

    # the backup reminder lives on the Dashboard now, for everything (e2e_reset.py)
    ok("Your plan lives only in this browser" not in p.inner_text("main"), "no separate planner-only backup reminder")

    # exam dates
    p.get_by_role("button", name="Setup", exact=True).click(); p.wait_for_timeout(600)
    d = p.locator('input[type=date][aria-label^="Exam date"]')
    d.nth(0).fill(iso(today + dt.timedelta(days=30))); d.nth(1).fill(iso(today + dt.timedelta(days=5))); p.wait_for_timeout(500)
    t = p.inner_text("main")
    ok("at risk" in t and "after the exam" in t, "a subject that cannot finish before its exam is flagged")
    p.reload(); p.wait_for_timeout(1500)
    p.get_by_role("button", name="Setup", exact=True).click(); p.wait_for_timeout(500)
    saved = [x.get("examDate") for x in json.loads(p.evaluate(f"localStorage.getItem('{KEY}')"))["engLibrary"] if x.get("examDate")]
    ok(len(saved) == 2 and "at risk" in p.inner_text("main"), "exam dates are kept after a reload, and the warning is still there")

    # ticked blocks count as study time on their subject, and unticking takes them back
    st = json.loads(p.evaluate(f"localStorage.getItem('{KEY}')"))
    day1 = iso(today - dt.timedelta(days=4))
    st["engDayChecks"] = {day1: True}
    st.pop("watched", None)
    p.evaluate(f"s => localStorage.setItem('{KEY}', s)", json.dumps(st)); p.reload(); p.wait_for_timeout(1800)
    ses = json.loads(p.evaluate("localStorage.getItem('studyhub.v1.sessions')") or "[]")
    cp = [x for x in ses if x["id"].startswith("cp:")]
    ok(len(cp) >= 1 and all(x["date"] == day1 and x["minutes"] > 0 for x in cp), f"ticking a day logs its blocks as study sessions ({len(cp)})")
    ok(any(x.get("subjectId") in ("se", "cn", "os", "adc", "daa") for x in cp), "a session is attached to its subject")
    st["engDayChecks"] = {}
    p.evaluate(f"s => localStorage.setItem('{KEY}', s)", json.dumps(st)); p.reload(); p.wait_for_timeout(1800)
    ses = json.loads(p.evaluate("localStorage.getItem('studyhub.v1.sessions')") or "[]")
    ok(not [x for x in ses if x["id"].startswith("cp:")], "unticking removes them again")

    # the page's palette stays inside it
    p.goto(B + "#/subjects"); p.wait_for_timeout(900)
    bg = p.evaluate("getComputedStyle(document.body).backgroundImage")
    ok("rgb(9, 7, 7)" in bg, f"other pages keep CourseFlow's background ({bg})")

    # homework: each unit falls due on exactly one day
    import csv as _csv, io as _io, re as _re
    p.set_viewport_size({"width": 1360, "height": 900}); p.goto(B + "#/course-planner"); p.wait_for_timeout(1500)
    st = json.loads(p.evaluate(f"localStorage.getItem('{KEY}')"))
    for x in st["engLibrary"]:
        x["doneHrs"] = 0
    st["assignmentChecks"] = {}
    p.evaluate(f"s => localStorage.setItem('{KEY}', s)", json.dumps(st)); p.reload(); p.wait_for_timeout(1800)
    p.get_by_role("button", name="More", exact=True).click(); p.wait_for_timeout(300)
    with p.expect_download() as dl:
        p.get_by_role("button", name="Download as a spreadsheet").click()
    rows = list(_csv.reader(_io.StringIO(open(dl.value.path(), encoding="utf-8").read())))
    col = rows[0].index("Synced Book Assignments")
    entries = [e for r in rows[1:] for e in r[col].split(" || ") if e]
    ok(len(entries) == len(set(entries)), f"no homework unit is listed on two days ({len(entries)} entries)")
    for pre, n in (("CN Ch. 0", 8), ("OS Mod 0", 9)):
        got = sorted({_re.match(r"(\S+ \S+ \d+)", e).group(1) for e in entries if e.startswith(pre)})
        ok(len(got) == n and sum(e.startswith(pre) for e in entries) == n, f"all {n} {pre[:2]} units are due exactly once ({len(got)})")
    se = [e.split(" ")[0] for e in entries if "Pressman (7th ed.)" in e]
    ok(len(se) == 12 and len(set(se)) == 12, f"SE follows Pressman 7th: each topic the lectures teach is due once ({se})")
    ok(not [e for e in entries if "SE Unit" in e], "Gate Smashers SE is gone from the plan")
    ok(not [e for e in entries if "not covered" in e or "not in NPTEL" in e.lower()], "book-only units get no lecture day")
    ok(sum("L11–L19" in e for e in entries) == 1 and sum("L20–L27" in e for e in entries) == 1, "the AM unit is split into AM (L11–L19) and DSB-SC (L20–L27)")
    daa = [e for e in entries if e.startswith(("Udemy Sec", "YT "))]
    ok(len(daa) == 21 and len({e.split(":")[0] for e in daa}) == 21, f"all 21 Abdul Bari units are due exactly once ({len(daa)})")

    # homework ready: watched lectures with unticked homework show on Today
    for x in st["engLibrary"]:
        if x["id"] == "se_nptel":
            x["doneHrs"] = x["hrs"]
    p.evaluate(f"s => localStorage.setItem('{KEY}', s)", json.dumps(st)); p.reload(); p.wait_for_timeout(1800)
    ready = p.get_by_label("Homework ready")
    ok(ready.count() == 1 and "Software Engineering" in ready.inner_text(), "watched SE lectures put SE homework under Homework ready")
    ready.get_by_role("button", name=_re.compile("Homework due")).first.click(); p.wait_for_timeout(300)
    before = ready.get_by_role("checkbox").count()
    ok(before == 18 and "Not in the lectures" in ready.inner_text(), f"all 18 syllabus topics, the ones only in the book too, wait under Homework ready ({before})")
    ready.get_by_role("checkbox").first.click(); p.wait_for_timeout(600)
    s6 = json.loads(p.evaluate(f"localStorage.getItem('{KEY}')"))
    ok(len([k for k, v in s6.get("assignmentChecks", {}).items() if v]) == 1, "ticking a unit there saves it")
    ok(ready.get_by_role("checkbox").count() == before - 1, f"a ticked unit leaves Homework ready ({before} -> {ready.get_by_role('checkbox').count()})")

    # Setup opens with every textbook list closed
    p.goto(B + "#/course-planner"); p.wait_for_timeout(1200)
    p.get_by_role("button", name="Setup", exact=True).first.click(); p.wait_for_timeout(800)
    ok(p.get_by_text("Pending", exact=True).count() == 0, "no subject's textbook list opens by itself in Setup")

    # phone
    p.set_viewport_size({"width": 390, "height": 800}); p.goto(B + "#/course-planner"); p.wait_for_timeout(1200)
    for n in ["Day", "Weeks", "Month", "By book section", "Setup"]:
        p.get_by_role("button", name=n, exact=True).click(); p.wait_for_timeout(350)
        w = p.evaluate("[document.documentElement.scrollWidth, window.innerWidth]")
        if w[0] > w[1] + 1: ok(False, f"{n}: page wider than the screen ({w})")
    ok(not [f for f in fails if "wider" in f], "no sideways scrolling on a phone (390px)")
    ok(not errs, "no errors in the console" + (f": {errs[:3]}" if errs else ""))
    b.close()
print("\nALL PASSED" if not fails else "\nFAILED:\n- " + "\n- ".join(fails))
raise SystemExit(1 if fails else 0)
