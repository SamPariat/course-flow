"""Browser check of the lecture player and the shell (local build at :4173): the sidebar section and G C, the
lecture an old Watch link opens, the lecture clock, timestamped notes in lecture order, jumping to a note, a bookmark (B), a recall
question that appears when the clock reaches it, mark watched and next, coming back to the lecture you were last in,
Continue on the Dashboard, focus mode, the greeting name from Settings, and phone width."""
import os, re
from playwright.sync_api import sync_playwright

B = "http://localhost:4173/"
HERE = os.path.dirname(os.path.abspath(__file__))
SHOTS = os.path.join(HERE, "shots") + "/"
os.makedirs(SHOTS, exist_ok=True)
fails, errs = [], []
PL = "res-adc-gate-academy-comm"


def ok(c, m):
    print(f"{'ok  ' if c else 'FAIL'} {m}")
    if not c:
        fails.append(m)


def att(p, tag):
    p.on("pageerror", lambda e: errs.append(f"{tag} pageerror: {e}"))
    # The YouTube player cannot load in this sandbox; that is the network, not the page.
    p.on("console", lambda m: m.type == "error" and "youtube" not in (m.location.get("url") or "") + m.text and "ERR_TUNNEL" not in m.text and errs.append(f"{tag}: {m.text}"))


def S(p, k):
    p.wait_for_timeout(350)
    return p.evaluate(f"() => JSON.parse(localStorage.getItem('studyhub.v1.{k}') || 'null')")


def lecture(p, vid):
    return (S(p, "classroom") or {}).get(f"{PL}:{vid}")


def set_clock(p, t):
    p.get_by_role("button", name=re.compile(r"^Lecture clock .*; set the time$")).click()
    f = p.get_by_label("Go to time (m:ss)")
    f.fill(t); f.press("Enter"); p.wait_for_timeout(250)


with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1440, "height": 950})
    p = ctx.new_page()
    att(p, "desk")
    p.goto(B + "#/"); p.wait_for_timeout(2500)

    side = p.get_by_role("navigation", name="Sections").first
    ok(side.get_by_role("link", name=re.compile("^Course Classroom")).count() == 1, "the top bar has Course Classroom")
    p.keyboard.press("g"); p.keyboard.press("c"); p.wait_for_timeout(1200)
    ok(p.url.endswith("#/classroom"), "G C opens the classroom")
    ok(side.get_by_role("link", name=re.compile("^Course Classroom")).get_attribute("aria-current") == "page", "and the top bar marks it")

    videos = next(r for r in S(p, "resources") if r["id"] == PL)["videos"]
    v1, v2 = videos[0], videos[1]
    title = lambda name: re.compile(r"^Lect \d\d\s+" + name + "$")
    p.goto(B + "#/classroom?view=watch&r=res-adc-gate-academy-comm"); p.wait_for_timeout(1500)
    ok(p.get_by_role("heading", level=1, name=title("Modulation")).count() == 1, "the first lecture not yet watched opens (Lect 01, Modulation)")
    up = p.get_by_role("region", name="Up next")
    ok(up.get_by_role("link").count() == 7 and "Lect 02 Amplitude Modulation" in up.get_by_role("link").first.inner_text() and up.get_by_role("link", name="All 31 lectures").count() == 1, "Up next lists what follows, and the way to all 31")
    here = p.get_by_role("navigation", name="Sections").locator("a[aria-current='page']").get_attribute("aria-label")
    ok(here == "Course Classroom", f"the top bar marks where you are ({here})")

    # The lecture clock and notes pinned to it.
    set_clock(p, "31:05")
    note = p.get_by_label("New note at this moment")
    note.fill("Total power Pt = Pc (1 + μ²/2)"); note.press("Enter"); p.wait_for_timeout(300)
    set_clock(p, "12:40")
    note.fill("Carrier power first"); note.press("Enter"); p.wait_for_timeout(300)
    L = lecture(p, v1["id"])
    ok(L and [n["sec"] for n in L["notes"]] == [760, 1865] and L["posSec"] == 760, f"notes are pinned to the clock and kept in lecture order ({L and [n['sec'] for n in L['notes']]})")
    ok(p.get_by_role("tab", name=re.compile(r"^Notes")).inner_text().replace("\n", " ").strip() == "Notes 2", "the Notes tab counts them")
    p.get_by_role("button", name="Go to 31:05").click(); p.wait_for_timeout(250)
    ok(p.get_by_role("button", name=re.compile(r"^Lecture clock 31:05")).count() == 1 and lecture(p, v1["id"])["posSec"] == 1865, "clicking a note's time moves the clock there")

    # A bookmark with B, a checkpoint you set yourself, and recall when the clock reaches it.
    p.locator("main").click(position={"x": 5, "y": 5}); p.keyboard.press("b"); p.wait_for_timeout(300)
    ok([m["sec"] for m in lecture(p, v1["id"])["bookmarks"]] == [1865], "B bookmarks the moment")
    p.get_by_role("tab", name=re.compile(r"^Recall questions")).click(); p.wait_for_timeout(200)
    p.get_by_label("At (m:ss)").fill("32:00")
    p.get_by_label("Question", exact=True).fill("What share of the power is in the sidebands at μ = 1?")
    p.get_by_label("Answer (optional)").fill("One third")
    p.get_by_role("button", name="Add question").click(); p.wait_for_timeout(300)
    ok([c["sec"] for c in lecture(p, v1["id"])["checkpoints"]] == [1920], "a recall question is added at 32:00")
    ok(p.get_by_role("region", name="Recall question").count() == 0, "before 32:00 it waits")
    set_clock(p, "32:20")
    rc = p.get_by_role("region", name="Recall question")
    ok(rc.count() == 1 and "sidebands" in rc.inner_text() and "One third" not in rc.inner_text(), "at 32:20 the question appears, answer hidden")
    p.screenshot(path=SHOTS + "cls-01-classroom.png")
    rc.get_by_role("button", name="Reveal").click(); p.wait_for_timeout(200)
    ok("One third" in rc.inner_text(), "Reveal shows your answer")
    rc.get_by_role("button", name="I recalled it").click(); p.wait_for_timeout(300)
    ok(lecture(p, v1["id"])["checkpoints"][0].get("lastResult") == "recalled" and p.get_by_role("region", name="Recall question").count() == 0, "I recalled it records the result and puts the card away")

    # Mark watched, then next.
    p.get_by_role("button", name="Mark watched").click(); p.wait_for_timeout(300)
    ok(next(v for v in next(r for r in S(p, "resources") if r["id"] == PL)["videos"] if v["id"] == v1["id"])["done"], "Mark watched ticks the lecture in the playlist")
    ok(p.get_by_role("button", name="Watched", exact=True).get_attribute("aria-pressed") == "true", "and the button says Watched")
    p.get_by_role("button", name="Next lecture").click(); p.wait_for_timeout(600)
    ok(f"v={v2['id']}" in p.url and p.get_by_role("heading", level=1, name=title("Amplitude Modulation")).count() == 1, "Next lecture opens Lect 02")
    ok("1 of 31" in p.get_by_role("complementary", name="Course").inner_text(), "course progress: 1 of 31 watched")
    ok(p.get_by_role("button", name="Go to 31:05").count() == 0, "Lect 02 has its own (empty) notes")

    # Back later: the lecture you were last in, at your place.
    p.goto(B + "#/settings"); p.wait_for_timeout(800)
    p.goto(B + "#/classroom"); p.wait_for_timeout(1200)
    ok("Amplitude Modulation" in p.get_by_role("region", name="Continue").inner_text(), "Continue on Playlists offers the lecture after the one you finished")
    p.goto(B + "#/classroom?view=watch"); p.wait_for_timeout(1200)
    ok(p.get_by_role("heading", level=1, name=title("Modulation")).count() == 1 and p.get_by_role("button", name=re.compile(r"^Lecture clock 32:20")).count() == 1, "Watch reopens the lecture you were last in, at 32:20")

    # Edit and delete a note.
    first = p.locator("main li", has=p.get_by_role("button", name="Go to 12:40"))
    first.get_by_role("button", name="Carrier power first").click()
    ed = p.get_by_label("Edit note"); ed.fill("Carrier power Pc = Ac²/2R"); ed.press("Enter"); p.wait_for_timeout(300)
    ok(lecture(p, v1["id"])["notes"][0]["text"] == "Carrier power Pc = Ac²/2R", "a note can be edited")
    first.hover(); first.get_by_role("button", name="Delete note").click(); p.wait_for_timeout(300)
    ok([n["sec"] for n in lecture(p, v1["id"])["notes"]] == [1865], "and deleted")

    # Focus mode.
    p.get_by_role("button", name="Focus", exact=True).click(); p.wait_for_timeout(400)
    ok(p.get_by_role("navigation", name="Sections").count() == 0 and p.get_by_role("complementary", name="Course").count() == 0, "Focus hides the top bar and the course column")
    p.get_by_role("button", name="Leave focus").click(); p.wait_for_timeout(400)
    ok(p.get_by_role("navigation", name="Sections").count() >= 1, "Leave focus brings them back")

    # Dashboard: Continue and the greeting.
    p.goto(B + "#/settings"); p.wait_for_timeout(900)
    nm = p.get_by_label("Your name"); nm.fill("Jayden"); nm.press("Enter"); p.wait_for_timeout(300)
    ok(S(p, "prefs").get("displayName") == "Jayden", "Settings keeps your name")
    p.goto(B + "#/"); p.wait_for_timeout(1500)
    ok(re.search(r"(Good (morning|afternoon|evening)|Up late), Jayden", p.locator("main").inner_text()) is not None, "the Dashboard greets you by name")
    ok(p.get_by_role("heading", level=1).count() == 1, "with one main heading")
    cont = p.locator("main section", has=p.get_by_role("heading", name="Continue learning"))
    link = cont.get_by_role("link", name=re.compile("Modulation")).first
    ok(link.count() == 1 and "32:20" in cont.inner_text(), f"Continue offers the lecture at your place ({cont.inner_text().replace(chr(10), ' | ')})")
    ok(p.get_by_role("progressbar", name=re.compile(r"% of the lectures watched$")).count() >= 5, "Your courses shows each subject's real lecture hours with a labelled progress bar")
    p.screenshot(path=SHOTS + "cls-02-dashboard.png", full_page=True)
    link.click(); p.wait_for_timeout(1000)
    ok("#/classroom?r=" in p.url and p.get_by_role("heading", level=1, name=title("Modulation")).count() == 1, "and opens it")

    # Phone: bottom tabs, and the classroom fits.
    ph = b.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True).new_page()
    att(ph, "phone")
    ph.goto(B + "#/"); ph.wait_for_timeout(2000)
    tabs = ph.get_by_role("navigation", name="Sections")
    ok(tabs.count() == 1 and tabs.get_by_role("link").all_inner_texts() == ["Dashboard", "Planner", "Classroom", "Subjects", "Questions", "More"], "phones get a bottom tab bar")
    ph.goto(B + "#/classroom"); ph.wait_for_timeout(1500)
    wide = ph.evaluate("() => document.documentElement.scrollWidth")
    ok(wide <= 391, f"the classroom fits a phone ({wide}px)")
    ok(tabs.get_by_role("link", name="Classroom").get_attribute("aria-current") == "page", "and the Classroom tab is marked")
    ph.screenshot(path=SHOTS + "cls-03-phone.png", full_page=True)

    print("errors:", errs[:6])
    ok(not errs, "no errors in the console")
    b.close()

print("\nFAILED:" if fails else "\nALL PASSED", *fails, sep="\n  ")
raise SystemExit(1 if fails else 0)
