"""Fragment topics read with their heading wherever the heading is not on screen (local build at :4173)."""
import re
from playwright.sync_api import sync_playwright

B = "http://localhost:4173/"
fails, errs = [], []


def ok(c, m):
    print(f"{'ok  ' if c else 'FAIL'} {m}")
    if not c:
        fails.append(m)


with sync_playwright() as pw:
    b = pw.chromium.launch(args=["--no-sandbox"])
    p = b.new_context(viewport={"width": 1366, "height": 900}, service_workers="block").new_page()
    p.on("pageerror", lambda e: errs.append(str(e)[:200]))
    p.on("console", lambda m: m.type == "error" and "ERR_TUNNEL" not in m.text and errs.append(m.text[:200]))
    main = p.locator("main#main")

    def go(route, wait=2000):
        p.goto(B + route)
        p.wait_for_timeout(wait)

    go("#/topics?subject=os")
    link = main.get_by_role("link", name="Operating systems: structure", exact=True)
    if not link.count():
        main.get_by_role("button", name=re.compile("Expand all")).click()
        p.wait_for_timeout(500)
    ok(link.count() == 1, "All topics says whose structure it is")
    ok(main.get_by_role("link", name="structure", exact=True).count() == 0, "and no bare 'structure' is left")
    ok(main.get_by_role("button", name=re.compile("Operating systems: structure")).count() >= 1, "its status button is named the same way")
    link.click()
    p.wait_for_timeout(1500)
    ok(main.get_by_role("heading", level=1).inner_text().strip().endswith("Operating systems: structure"), "so is the topic page")
    ok(main.get_by_text("Overview of Operating systems", exact=True).count() == 0, "without repeating the heading above it")
    ok(p.title().startswith("Operating systems: structure"), f"and the tab title ({p.title()})")

    go("#/subjects/os?unit=os-u1")
    opener = main.locator("button[aria-expanded=false]").first
    if not main.get_by_role("link", name="Operating systems: operations", exact=True).count() and opener.count():
        opener.click()
        p.wait_for_timeout(600)
    ok(main.get_by_role("link", name="Operating systems: operations", exact=True).or_(main.get_by_role("region", name="Operating systems").get_by_role("link", name="Operations", exact=True)).count() >= 1, "the subject page puts them under that heading")
    b.close()

ok(not errs, f"no console errors {errs[:3]}")
print(f"\n{len(fails)} FAILED" if fails else "\nALL PASSED")
raise SystemExit(1 if fails else 0)
