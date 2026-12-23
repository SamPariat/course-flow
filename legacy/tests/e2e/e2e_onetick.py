"""One tick everywhere (local build at :4173): a lecture ticked in the player counts in the playlists, Subjects and Progress;
a day ticked in Course Planner shows in the Classroom; unticking in the player reopens the planner's day."""
import json, re
from playwright.sync_api import sync_playwright

B = "http://localhost:4173/"
fails, errs = [], []


def ok(c, m):
    print(f"{'ok  ' if c else 'FAIL'} {m}")
    if not c:
        fails.append(m)


with sync_playwright() as pw:
    b = pw.chromium.launch(args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1366, "height": 900}, service_workers="block")
    ctx.route(re.compile(r"https://www\.youtube(-nocookie)?\.com/embed/.*"), lambda r: r.fulfill(status=200, content_type="text/html", body="<p>stub</p>"))
    p = ctx.new_page()
    p.on("pageerror", lambda e: errs.append(str(e)[:200]))
    p.on("console", lambda m: m.type == "error" and "ERR_TUNNEL" not in m.text and "youtube" not in m.text and errs.append(m.text[:200]))
    main = p.locator("main#main")

    def go(route, wait=2000):
        p.goto(B + route)
        p.wait_for_timeout(wait)

    def seen(route, pattern, what):
        go(route, 2500)
        text = " ".join(main.inner_text().split())
        ok(re.search(pattern, text) is not None, f"{what} ({pattern})")

    go("#/course-planner")
    p.get_by_test_id("setup-wizard").get_by_role("button", name="Use the example plan").click()
    p.wait_for_timeout(2500)

    go("#/classroom?r=plan%3Aos_full&v=L1", 3000)
    main.get_by_role("button", name="Mark watched").click()
    p.wait_for_timeout(1200)
    seen("#/classroom", r"1 of 216 watched", "the Operating System card counts it")
    seen("#/subjects", r"\d+ h of lectures left", "the Subjects list counts what is left")
    seen("#/subjects/os", r"1 of 216", "and the subject's page")
    seen("#/classroom?r=plan%3Aos_full&v=L1", r"Watched", "and the player")

    # The other way round: day 1 of a course, ticked in Course Planner.
    go("#/course-planner")
    p.get_by_role("button", name="Weeks", exact=True).click()
    p.wait_for_timeout(1200)
    box = p.get_by_role("checkbox", name=re.compile(r"^Computer Networks.* done on day 1$")).first
    box.check()
    p.wait_for_timeout(1200)
    go("#/classroom", 2500)
    card = main.get_by_test_id("playlist-card").filter(has_text="Computer Networks").inner_text()
    n = int(re.search(r"(\d+) of 248 watched", card).group(1)) if re.search(r"(\d+) of 248 watched", card) else 0
    ok(n >= 3, f"the planner's tick shows on the Computer Networks card ({n} lectures)")
    seen("#/classroom?r=plan%3Acn_full&v=L1", r"Watched", "and on the lecture in the player")
    main.get_by_role("button", name="Watched", exact=True).click()
    p.wait_for_timeout(1200)
    go("#/course-planner")
    p.get_by_role("button", name="Weeks", exact=True).click()
    p.wait_for_timeout(1200)
    ok(not p.get_by_role("checkbox", name=re.compile(r"^Computer Networks.* done on day 1$")).first.is_checked(), "unticking it in the player reopens the planner's day")
    ok(not errs, f"no console errors: {errs[:3]}")
    b.close()

print("\nALL PASSED" if not fails else f"\n{len(fails)} FAILED")
raise SystemExit(1 if fails else 0)
