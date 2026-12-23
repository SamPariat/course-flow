"""Subjects show real numbers (local build at :4173): lectures watched, syllabus questions, topics and days to the exam.
No "Reading" or "Total" hours anywhere in Subjects, and Operating Systems shows its real 46 hours of lectures."""
import os, re
from playwright.sync_api import sync_playwright

B = "http://localhost:4173/"
HERE = os.path.dirname(os.path.abspath(__file__))
SHOTS = os.path.join(HERE, "shots") + "/"
os.makedirs(SHOTS, exist_ok=True)
fails, errs = [], []
BANNED = re.compile(r"\b(Reading|Total)\b")


def ok(c, m):
    print(f"{'ok  ' if c else 'FAIL'} {m}")
    if not c:
        fails.append(m)


def att(p, tag):
    p.on("pageerror", lambda e: errs.append(f"{tag} pageerror: {e}"))
    p.on("console", lambda m: m.type == "error" and "youtube" not in (m.location.get("url") or "") + m.text and "ERR_TUNNEL" not in m.text and errs.append(f"{tag}: {m.text}"))


with sync_playwright() as pw:
    b = pw.chromium.launch(args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1366, "height": 900}, service_workers="block")
    p = ctx.new_page()
    att(p, "desk")
    p.clock.set_fixed_time("2026-12-22T10:00:00")
    main = p.locator("main#main")
    tiles = p.get_by_role("region", name="What is next")

    def go(route, wait=1800):
        p.goto(B + route)
        p.wait_for_timeout(wait)

    def text():
        return main.inner_text()

    def unit(n):
        return main.locator("ul[aria-label=Units] > li h3").nth(n).inner_text().replace("\n", " ")

    # Before the planner is set up there are no lectures to count, and nothing is made up.
    go("#/subjects/os", 3000)
    ok("0 of 216" in tiles.inner_text() and not BANNED.search(text()), "before the planner is set up the course's lectures are counted, none watched")

    go("#/course-planner")
    wizard = p.get_by_test_id("setup-wizard")
    wizard.wait_for(timeout=60000)
    wizard.get_by_role("button", name="Use the example plan").click()
    p.wait_for_timeout(2500)

    go("#/subjects/os", 3000)
    t = tiles.inner_text()
    ok("Next lecture" in t and "exam date" in t and tiles.get_by_role("link", name="Play lecture").count() == 1, "what is next, with a button that plays it, is at the top")
    ok("0 of 216" in t and "46.4 h" in t, f"OS: 216 lectures, 46.4 h: {t!r}")
    for i, (h, q) in enumerate([("7.7 h", "252"), ("9 h", "200"), ("10.7 h", "280"), ("6 h", "160"), ("13.1 h", "284")]):
        row = unit(i)
        ok(h in row and f"{q} questions" in row, f"Unit {i + 1}: {h} of lectures and {q} questions: {row!r}")
    ok(not BANNED.search(text()), f"no Reading or Total on the OS page: {BANNED.findall(text())}")
    ok(main.get_by_role("link", name=re.compile("first lecture")).count() >= 1, "an open unit links to its first lecture")
    main.get_by_role("link", name=re.compile("first lecture")).first.click()
    p.wait_for_timeout(2500)
    ok("#/classroom?r=plan%3Aos_full&v=L1" in p.url, f"which opens in the Classroom ({p.url.split('#')[1]})")

    # A tick counts at once.
    main.get_by_role("button", name="Mark watched", exact=True).click()
    p.wait_for_timeout(1500)
    go("#/subjects/os", 2500)
    ok("1 of 216" in tiles.inner_text() and "0.3 h of 7.7 h" in unit(0), f"the lecture ticked in the Classroom counts: {unit(0)!r}")

    # Priority stays, and the exam date you add counts down.
    main.get_by_role("combobox", name=re.compile(r"^Priority of ")).first.select_option("high")
    go("#/subjects/os?tab=marks", 2000)
    main.get_by_role("button", name="Add work").click()
    d = p.get_by_role("dialog", name="Add work")
    d.get_by_label("Title").fill("End sem")
    d.get_by_label("Type").select_option("endsem")
    d.get_by_label("Date").fill("2027-01-05")
    d.get_by_role("button", name="Save", exact=True).click()
    p.wait_for_timeout(600)
    go("#/subjects/os", 2500)
    ok("14" in tiles.inner_text() and "Jan 5" in tiles.inner_text(), f"14 days to the exam: {tiles.inner_text()!r}")
    p.screenshot(path=SHOTS + "subjects_os.png", full_page=True)

    # Software Engineering knows where each topic's lectures start.
    go("#/subjects/se", 2500)
    ok(main.get_by_role("link", name="Lecture for Introduction, need and software characteristics", exact=True).count() == 1, "an SE topic links to its first lecture")

    # ADC: shared lectures are marked. DAA: course totals only.
    go("#/subjects/adc", 2500)
    ok("also teach" in text(), "ADC units whose lectures are shared say so")
    go("#/subjects/daa", 2500)
    ok("0 of 465" in tiles.inner_text() and re.search(r"Unit 3.*6\.9 h", unit(2)) and not BANNED.search(text()), f"DAA shows hours for each unit ({unit(2)!r})")

    # The list, every topic, one topic and Progress.
    go("#/subjects", 2500)
    ok("51 topics" in text() and "46 h of lectures left" in text(), "the subject list counts topics and the hours left")
    go("#/topics", 2500)
    ok(not BANNED.search(text()) and "of work" not in text(), f"All topics has no Reading or Total: {BANNED.findall(text())}")
    main.locator("tbody a[href*='#/topics/']").first.click()
    p.wait_for_timeout(1500)
    estimate = p.get_by_label("Time estimate", exact=True)
    ok(estimate.count() == 1 and not BANNED.search(text()), f"the topic page has your time estimate, without those words: {BANNED.findall(text())}")
    estimate.fill("2:15")
    estimate.press("Enter")
    p.wait_for_timeout(800)
    p.reload()
    p.wait_for_timeout(2000)
    ok(p.get_by_label("Time estimate", exact=True).input_value() == "2:15", "and a changed estimate is kept")
    go("#/analytics", 3000)
    summ = main.inner_text()
    ok("of 237 h watched" in summ and "syllabus questions done" in summ and "Work done" not in text() and not BANNED.search(text()), f"Progress counts lectures: {summ!r}")

    m = b.new_context(viewport={"width": 390, "height": 844}, service_workers="block", storage_state=ctx.storage_state()).new_page()
    att(m, "phone")
    m.clock.set_fixed_time("2026-12-22T10:00:00")
    m.goto(B + "#/subjects/os")
    m.wait_for_timeout(3500)
    ok(m.evaluate("() => document.documentElement.scrollWidth <= 391"), "on a phone nothing runs off the side")
    m.screenshot(path=SHOTS + "subjects_os_phone.png", full_page=True)

    ok(not errs, f"no console errors: {errs[:3]}")
    b.close()

print("\nALL PASSED" if not fails else f"\n{len(fails)} FAILED")
raise SystemExit(1 if fails else 0)
