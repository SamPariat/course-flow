"""Notes in one place (local build at :4173): a topic's notes are written and read on its page, lecture notes and topic notes are
gathered in Course Classroom, searched, downloaded, and a lecture note opens the lecture at its moment."""
import json
from playwright.sync_api import sync_playwright

B = "http://localhost:4173/"
fails, errs = [], []


def ok(c, m):
    print(f"{'ok  ' if c else 'FAIL'} {m}")
    if not c:
        fails.append(m)


S = lambda p, k: json.loads(p.evaluate("k => localStorage.getItem('studyhub.v1.' + k)", k) or "null")
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    p = b.new_context(viewport={"width": 1366, "height": 900}, accept_downloads=True).new_page()
    p.on("pageerror", lambda e: errs.append(str(e)))
    main = p.locator("main#main")
    p.goto(B + "#/classroom?view=notes"); p.wait_for_timeout(3000)
    ok("No notes yet" in main.inner_text(), "with no notes it says where they come from")
    t = S(p, "syllabi")["os"]["units"][1]["topics"][0]
    p.goto(B + f"#/topics/{t['id']}"); p.wait_for_timeout(1500)
    area = p.get_by_label("My notes for this topic")
    area.fill("Round robin needs a **time quantum**"); p.wait_for_timeout(1100)
    ok(S(p, "notes")[t["id"]]["text"].startswith("Round robin"), "a topic's note is written on its page and saves by itself")
    p.reload(); p.wait_for_timeout(1500)
    ok(main.get_by_role("region", name="My notes").locator("strong").inner_text() == "time quantum", "and is there to read when you come back")
    p.goto(B + "#/classroom?r=plan%3Aos_full&v=L3"); p.wait_for_timeout(2500)
    p.get_by_label("Forward 10 seconds").click(); p.get_by_label("Forward 10 seconds").click()
    p.get_by_label("New note at this moment").fill("registers are fastest"); p.get_by_role("button", name="Add note").click(); p.wait_for_timeout(700)
    p.goto(B + "#/classroom?view=notes"); p.wait_for_timeout(2500)
    text = main.inner_text()
    ok("registers are fastest" in text and "Round robin" in text and "2 notes" in text and "Storage Structure" in text, "lecture and topic notes are gathered in one list")
    p.get_by_label("Search your notes").fill("quantum"); p.wait_for_timeout(400)
    ok("1 note found" in main.inner_text() and "registers" not in main.inner_text(), "it can be searched")
    p.get_by_label("Search your notes").fill("")
    with p.expect_download() as dl:
        main.get_by_role("button", name="Download").click()
    md = open(dl.value.path()).read()
    ok("## " in md and "- 0:20 registers are fastest" in md and "time quantum" in md, "and downloaded as one text file")
    p.evaluate("() => { const k = 'studyhub.v1.classroom', c = JSON.parse(localStorage.getItem(k)); for (const x in c) c[x].posSec = 300; localStorage.setItem(k, JSON.stringify(c)) }"); p.reload(); p.wait_for_timeout(2500)
    main.get_by_role("link", name="Play from 0:20").click(); p.wait_for_timeout(2000)
    ok(p.locator("[aria-label='Lecture player']").inner_text().find("5:00") < 0 and "v=L3" in p.url, "a lecture note opens the lecture at its moment")
    p.goto(B + "#/"); p.wait_for_timeout(3500)
    ok("46.4 h of lectures left" in main.inner_text() or "46 h of lectures left" in main.inner_text(), "the Dashboard's courses show real lecture hours")
    m = b.new_context(viewport={"width": 390, "height": 844}).new_page(); m.goto(B + "#/classroom?view=notes"); m.wait_for_timeout(2500)
    ok(m.evaluate("() => document.documentElement.scrollWidth <= innerWidth"), "the tabs fit a phone")
    b.close()
print("\npage errors:", errs or "none")
print("FAILED:\n" + "\n".join(fails) if fails or errs else "ALL PASSED")
raise SystemExit(1 if fails or errs else 0)
