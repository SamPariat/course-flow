"""Browser check of your own playlists (local build at :4173): the ADC playlist you sent is in Course Classroom once, as a
card; its lectures grouped by syllabus unit (or in playlist order) with length and topics; ticking a lecture; playing one;
changing its topic; phone width."""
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


def playlist(p):
    return next(r for r in S(p, "resources") if r["id"] == PL)


def video(p, vid):
    return next(x for x in playlist(p)["videos"] if x["id"] == vid)


with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1366, "height": 900})
    p = ctx.new_page()
    att(p, "desk")
    main = p.locator("main#main")
    p.goto(B + "#/resources"); p.wait_for_timeout(2500)  # the old address lands in Course Classroom, Playlists
    ok(len([r for r in S(p, "resources") if r["id"] == PL]) == 1 and len(playlist(p)["videos"]) == 31, "the ADC playlist is in Course Classroom, Playlists, with its 31 lectures")
    ok(p.get_by_role("tab", name=re.compile(r"^Playlists")).get_attribute("aria-selected") == "true" and "view=playlists" in p.url, "the old Learning Resources address opens Course Classroom on Playlists")
    p.get_by_label("Subject", exact=True).select_option("adc"); p.wait_for_timeout(400)
    card = main.get_by_test_id("playlist-card").filter(has_text="GATE ACADEMY")  # beside the planner's own ADC course
    text = card.inner_text() if card.count() == 1 else ""
    ok("GATE ACADEMY GLOBAL by Umesh Dhande" in text and "0 of 31 watched, 58 h left" in text, f"its card: channel, 31 lectures, 58 hours ({text!r})")
    card.get_by_role("link", name="Communication Systems | Crash course").click(); p.wait_for_timeout(700)

    ok(main.get_by_role("link", name=re.compile("Open the playlist on YouTube")).get_attribute("href") == "https://www.youtube.com/playlist?list=PLb2wGSuEdRG_cYGoxBqtjiA3GuDNc89Xz", "a link to the playlist on YouTube")
    groups = [g.split("\n")[0] for g in main.locator("h3 button").all_inner_texts()]
    ok(groups == ["Unit 1: Introduction", "Unit 2: Analog Modulation", "Unit 3: Pulse Modulation Techniques", "Unit 4: Baseband Modulation", "Unit 5: Digital Modulation Techniques", "Not under a syllabus topic"], f"lectures grouped by syllabus unit: {groups}")
    u2 = main.get_by_role("button", name=re.compile(r"^Unit 2: Analog Modulation"))
    u2.click(); p.wait_for_timeout(300)
    ok(u2.get_attribute("aria-expanded") == "true" and "8 lectures" in u2.inner_text(), "Unit 2 opens: 8 lectures")
    row = main.get_by_test_id("lecture-row").filter(has_text="Amplitude Modulation").first
    ok("Lect 02" in row.inner_text() and "2.1 Definition" in row.inner_text() and re.search(r"1 h \d+ min", row.inner_text()) is not None, f"each lecture shows its number, name, topic and length ('{row.inner_text().replace(chr(10), ' | ')}')")
    p.screenshot(path=SHOTS + "lec-01-list.png", full_page=True)

    box = row.get_by_role("checkbox")
    box.click(); p.wait_for_timeout(400)
    ok(box.is_checked() and video(p, "yt-fTDuDxDLgME")["done"], "ticking a lecture marks it watched")
    ok("1/8 watched" in u2.inner_text() and "1 of 31 watched" in main.inner_text(), "the unit and the playlist count it")
    box.click(); p.wait_for_timeout(300)
    ok(not video(p, "yt-fTDuDxDLgME")["done"], "and clearing it marks it not watched")

    main.get_by_role("radio", name="In playlist order").click(); p.wait_for_timeout(300)
    ok(main.get_by_test_id("lecture-row").count() == 31, "in playlist order: all 31 lectures in one list")
    main.get_by_role("radio", name="By unit").click(); p.wait_for_timeout(300)

    # Change where a lecture belongs.
    main.get_by_role("button", name=re.compile(r"^Not under a syllabus topic")).click(); p.wait_for_timeout(300)
    main.get_by_role("button", name="Change topics").click(); p.wait_for_timeout(300)
    main.get_by_label("Topic for lecture 31").select_option("adc-chat-u5-t6"); p.wait_for_timeout(400)
    v31 = next(x for x in playlist(p)["videos"] if x["title"].startswith("Lect 31"))
    ok(v31.get("topicIds") == ["adc-chat-u5-t6"] and v31.get("unitId") == "adc-chat-u5", "a lecture can be moved under another topic (Lecture 31 → 5.6)")
    main.get_by_role("button", name="Done changing topics").click()

    # Playing a lecture on the page (a copy you host yourself; this preview is one).
    if u2.get_attribute("aria-expanded") == "false":
        u2.click()
    row.get_by_role("link", name=re.compile("Amplitude Modulation")).click(); p.wait_for_timeout(900)
    frame = main.locator("iframe")
    ok(frame.count() == 1 and frame.get_attribute("src").startswith("https://www.youtube-nocookie.com/embed/fTDuDxDLgME") and frame.get_attribute("title") == "Lecture video: Amplitude Modulation", "a lecture opens in the player")
    watch = main.get_by_role("link", name="YouTube")
    ok(watch.get_attribute("href").startswith("https://www.youtube.com/watch?v=fTDuDxDLgME") and watch.get_attribute("target") == "_blank", "with a way out to YouTube in a new tab")
    p.screenshot(path=SHOTS + "lec-03-player.png")
    main.get_by_role("button", name="Next lecture").click(); p.wait_for_timeout(700)
    ok(main.locator("iframe").get_attribute("src").startswith("https://www.youtube-nocookie.com/embed/WHFZ_PC3fMA") and not video(p, "yt-fTDuDxDLgME")["done"], "Next lecture plays Lecture 3 and ticks nothing")

    # A subject of your own: an empty state with a way to add a playlist. (The five that come with the site always have their courses.)
    p.goto(B + "#/subjects"); p.wait_for_timeout(900)
    main.get_by_role("button", name="Add subject").click()
    d = p.get_by_role("dialog"); d.get_by_role("textbox").first.fill("Mathematics"); d.get_by_role("textbox").nth(1).fill("MA"); d.get_by_role("button", name="Add subject").click(); p.wait_for_timeout(800)
    sid = next(x["id"] for x in S(p, "subjects") if x["name"] == "Mathematics")
    p.goto(B + f"#/classroom?view=playlists&subject={sid}"); p.wait_for_timeout(1500)
    ok(p.get_by_text("No lectures for this subject yet", exact=True).count() == 1 and p.get_by_role("button", name="Add a playlist").count() >= 1, "a subject without lectures offers to add a playlist")

    # Once: a deleted playlist stays deleted after a reload.
    p.evaluate(f"() => {{ const r = JSON.parse(localStorage.getItem('studyhub.v1.resources')).filter(x => x.id !== '{PL}'); localStorage.setItem('studyhub.v1.resources', JSON.stringify(r)) }}")
    p.reload(); p.wait_for_timeout(1500)
    ok(not any(r["id"] == PL for r in S(p, "resources")), "added once: a deleted playlist is not added back")

    m = b.new_context(viewport={"width": 390, "height": 844})
    mp = m.new_page(); att(mp, "phone")
    for route in ["#/resources", f"#/classroom?r={PL}"]:
        mp.goto(B + route); mp.wait_for_timeout(2500)
        wide = mp.evaluate("() => document.documentElement.scrollWidth")
        ok(wide <= 392, f"no sideways scrolling on a phone ({route}: {wide}px)")
    mp.screenshot(path=SHOTS + "lec-02-phone.png")
    m.close()
    b.close()

print("\nconsole errors:", errs or "none")
print("FAILED:\n" + "\n".join(fails) if fails or errs else "ALL PASSED")
raise SystemExit(1 if fails or errs else 0)
