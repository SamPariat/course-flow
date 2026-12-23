"""Sections tab of the Course planner (plan by section, not by lecture) on the browser-storage build at :4173.
Checks: every active course is split into sections whose lecture hours add up to the course's hours, the depth levels and typed
hours change a section's time, ticks remove a section, the day-by-day plan adds up and respects the daily hours, the order setting,
the choices survive a reload, and phone width has no sideways scroll."""
import json, re
from playwright.sync_api import sync_playwright

B = "http://localhost:4173/"
KEY = "studyhub.v1.coursePlan"
fails, errs = [], []


def ok(c, m):
    print(("ok   " if c else "FAIL ") + m)
    if not c:
        fails.append(m)


def mins(t):
    m = re.search(r"(?:(\d+) ?h)?\s*(?:(\d+) ?m)?", t.strip())
    return int(m.group(1) or 0) * 60 + int(m.group(2) or 0)


def past_setup(pg):
    """A browser with no plan is asked to set one up first: take the example plan."""
    button = pg.get_by_role("button", name="Use the example plan")
    if button.count():
        button.click(); pg.wait_for_timeout(700)


with sync_playwright() as pw:
    b = pw.chromium.launch()
    ctx = b.new_context(viewport={"width": 1360, "height": 900})
    p = ctx.new_page()
    p.on("pageerror", lambda e: errs.append(str(e)[:200]))
    p.on("console", lambda m: m.type == "error" and "ERR_TUNNEL" not in m.text and errs.append(m.text[:200]))

    def open_tab():
        p.goto(B + "#/course-planner"); p.reload(); p.wait_for_timeout(1300); past_setup(p)
        p.get_by_role("button", name="Weeks", exact=True).click(); p.wait_for_timeout(500)
        p.get_by_role("button", name="By book section", exact=True).click(); p.wait_for_timeout(600)
        # courses start folded except the one with work today: open them all to look inside
        closed = p.locator("button[data-course-toggle][aria-expanded=false]")
        while closed.count():
            closed.first.click()

    open_tab()
    st = json.loads(p.evaluate(f"localStorage.getItem('{KEY}')") or "null")
    if st is None:  # the plan is saved once something changes: make that happen
        p.get_by_role("button", name="Day", exact=True).click(); p.wait_for_timeout(300)
        st = json.loads(p.evaluate(f"localStorage.getItem('{KEY}')") or "{}")
    ok(p.get_by_test_id("sections-tab").count() == 1, "By book section opens")
    courses = p.locator("[data-testid^=sections-course-]")
    active = [x for x in (st.get("engLibrary") or []) if x.get("active")] if st else []
    ok(courses.count() >= 4, f"every active course has its own block ({courses.count()})")

    # by default the time comes from the primary book, and Software Engineering follows Pressman's syllabus topics
    basis = p.get_by_label("What a section's time comes from")
    ok(basis.input_value() == "book", "time comes from the primary book by default")
    se = p.get_by_test_id("sections-course-se_nptel")
    se_rows = se.locator("[data-testid^=section-row-]")
    ok(se_rows.count() == 18, f"Software Engineering has the 18 syllabus topics ({se_rows.count()})")
    one = p.get_by_test_id("section-row-se_nptel:pr_1.1")
    ok("pp. 32" in one.inner_text() and "23 pages" in one.inner_text(), "a topic shows its pages")
    ok(re.search(r"\b1 example\b", one.inner_text()) is not None, "a count of one is singular")
    ok("PDF pages" in se.inner_text(), "the page numbers are said to be PDF pages")
    # 23 pages x 3 min + 30% = 89.7 min
    ok(abs(mins(p.get_by_test_id("section-hours-se_nptel:pr_1.1").inner_text()) - 90) <= 1, "pages x minutes, plus 30% for exercises")
    p.get_by_label("Extra time for examples and problems, percent of reading time").fill("0"); p.wait_for_timeout(300)
    ok(abs(mins(p.get_by_test_id("section-hours-se_nptel:pr_1.1").inner_text()) - 69) <= 1, "the exercise allowance can be changed")
    p.get_by_label("Extra time for examples and problems, percent of reading time").fill("30")
    p.get_by_test_id("section-row-se_nptel:pr_1.4").get_by_text("Book note").click()
    ok("Kanban is not covered" in p.get_by_test_id("section-row-se_nptel:pr_1.4").inner_text(), "the book note says what Pressman leaves out")
    ok(p.get_by_test_id("sections-unplanned-se_nptel").count() == 0, "every SE topic has pages")
    scope = p.get_by_label("Software Engineering coverage")
    scope.select_option("book"); p.wait_for_timeout(400)
    ok(se_rows.count() == 34, f"Whole book gives 32 chapters and 2 appendices ({se_rows.count()})")
    scope.select_option("syllabus"); p.wait_for_timeout(300)

    # lecture hours only: each course's sections add up to the course's hours (a minute of rounding per row)
    basis.select_option("lectures"); p.wait_for_timeout(400)
    ok(scope.is_disabled(), "whole-book coverage is off when the time comes from lectures")
    st2 = json.loads(p.evaluate(f"localStorage.getItem('{KEY}')"))
    lib = {x["id"]: x for x in st2["engLibrary"] if x.get("active")}
    speed = st2["settings"].get("engSpeed") or 1
    for c in p.locator("[data-testid^=sections-course-]").all():
        cid = c.get_attribute("data-testid").replace("sections-course-", "")
        rows = c.locator("[data-testid^=section-hours-]")
        total = sum(mins(r.inner_text()) for r in rows.all())
        want = lib[cid]["hrs"] / speed * 60
        ok(abs(total - want) <= rows.count() + 2, f"{cid}: sections add up to the course ({total} min vs {want:.0f} min over {rows.count()} sections)")

    # depth
    first = p.locator("[data-testid^=sections-course-cn_full] [data-testid^=section-row-]").first
    key = first.get_attribute("data-testid").replace("section-row-", "")
    before = mins(p.get_by_test_id(f"section-hours-{key}").inner_text())
    summary0 = p.get_by_test_id("sections-summary").inner_text()
    first.get_by_role("button", name="Deep", exact=True).click(); p.wait_for_timeout(300)
    after = mins(p.get_by_test_id(f"section-hours-{key}").inner_text())
    ok(abs(after - before * 1.6) <= 2, f"Deep takes 1.6 times as long ({before} -> {after} min)")
    ok(p.get_by_test_id("sections-summary").inner_text() != summary0, "the total changes with the depth")
    first.get_by_role("button", name="Skim", exact=True).click(); p.wait_for_timeout(300)
    skim = mins(p.get_by_test_id(f"section-hours-{key}").inner_text())
    ok(abs(skim - before * 0.6) <= 2, f"Skim takes 0.6 times as long ({before} -> {skim} min)")

    # typed hours replace the estimate (then depth scales them)
    first.get_by_role("button", name="Standard", exact=True).click()
    first.get_by_label(re.compile("^Hours for")).fill("3"); p.wait_for_timeout(300)
    ok(mins(p.get_by_test_id(f"section-hours-{key}").inner_text()) == 180, "typed hours replace the estimate")
    first.get_by_label(re.compile("^Hours for")).fill(""); p.wait_for_timeout(300)
    ok(mins(p.get_by_test_id(f"section-hours-{key}").inner_text()) == before, "clearing them goes back to the estimate")

    # a tick takes a section out of the plan; its row stays put, with Undo, until the page is left
    n0 = p.locator("[data-testid^=sections-course-cn_full] [data-testid^=section-row-]").count()
    first.get_by_role("checkbox", name=re.compile("^Mark")).click(); p.wait_for_timeout(300)
    ticked = p.get_by_test_id(f"section-row-{key}")
    ok(p.locator("[data-testid^=sections-course-cn_full] [data-testid^=section-row-]").count() == n0 and ticked.get_by_role("button", name=re.compile("^Undo")).count() == 1,
       "a finished section stays where it was, with Undo")
    p.get_by_label("Show finished sections").check(); p.wait_for_timeout(300)
    ok(p.locator("[data-testid^=sections-course-cn_full] [data-testid^=section-row-]").count() == n0, "Show finished sections brings it back")
    p.get_by_label("Show finished sections").uncheck()

    # the day-by-day plan adds up to the total and respects the daily hours
    p.get_by_label("Start date for the section plan").fill("")
    p.get_by_test_id("sections-tab").get_by_role("button", name="Day by day", exact=True).click(); p.wait_for_timeout(300)
    for _ in range(40):
        btn = p.get_by_role("button", name=re.compile("^Show 3 more weeks"))
        if not btn.count():
            break
        btn.click(); p.wait_for_timeout(80)
    days = p.get_by_test_id("sections-day")
    cap_ok, plan_min = True, 0
    for d in days.all():
        t = d.locator("span.tabular-nums").first.inner_text()  # "5h 00m of 5h 00m"
        used, cap = t.split(" of ")
        plan_min += mins(used)
        cap_ok = cap_ok and mins(used) <= mins(cap) + 15
    total_txt = p.get_by_test_id("sections-summary").locator("div").first.inner_text()
    ok(cap_ok, "no day goes over its hours (beyond the 15 minute flex)")
    ok(abs(plan_min - mins(total_txt)) <= days.count() + 5, f"the days add up to the total ({plan_min} vs {mins(total_txt)} min)")

    # order: one course after another puts a single course on day one
    p.get_by_label("How courses share the days").select_option("sequential"); p.wait_for_timeout(400)
    ok(p.get_by_test_id("sections-day").first.locator("li li").count() <= 2, "one course after another: day one has one course")
    p.get_by_label("How courses share the days").select_option("together"); p.wait_for_timeout(300)

    # kept after a reload
    open_tab()
    first = p.locator("[data-testid^=sections-course-cn_full] [data-testid^=section-row-]").first
    basis = p.get_by_label("What a section's time comes from")
    ok(basis.input_value() == "lectures", "the time choice is kept")
    ok(p.locator("[data-testid^=sections-course-cn_full] [data-testid^=section-row-]").count() == n0 - 1, "the finished section stays finished")

    # book and lectures together take longer than lectures alone
    hrs = "[data-testid^=sections-course-cn_full] [data-testid^=section-hours-]"
    t_off = mins(p.locator(hrs).first.inner_text())
    basis.select_option("both"); p.wait_for_timeout(300)
    t_on = mins(p.locator(hrs).first.inner_text())
    ok(t_on > t_off, f"the book adds to the lectures ({t_off} -> {t_on} min)")
    basis.select_option("book"); p.wait_for_timeout(300)

    # phone width
    m = b.new_context(viewport={"width": 390, "height": 800}).new_page()
    m.goto(B + "#/course-planner"); m.wait_for_timeout(1300); past_setup(m)
    m.get_by_role("button", name="Weeks", exact=True).click(); m.wait_for_timeout(500); m.get_by_role("button", name="By book section", exact=True).click(); m.wait_for_timeout(600)
    wide = m.evaluate("document.documentElement.scrollWidth > window.innerWidth + 2")
    ok(not wide, "no sideways scroll on a phone")

    ok(not errs, "no console errors" + ("" if not errs else f": {errs[:3]}"))
    b.close()

print("ALL PASSED" if not fails else f"{len(fails)} FAILED")
raise SystemExit(1 if fails else 0)
