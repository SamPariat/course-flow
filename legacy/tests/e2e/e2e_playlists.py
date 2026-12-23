"""Course Classroom (local build at :4173): it opens on Playlists with every course and your own playlists, a Continue
card and Paid tags; a course lists its lectures by chapter with a search box; a free lecture opens the player, a paid one
its details and the course page; Back returns to the same place; speeds, keys and ticking. YouTube cannot be reached from
here, so a small stand-in answers in its place and records what the player asks of it."""
import os, re
from playwright.sync_api import sync_playwright
from speeds import Speeds

B = "http://localhost:4173/"
HERE = os.path.dirname(os.path.abspath(__file__))
SHOTS = os.path.join(HERE, "shots") + "/"
os.makedirs(SHOTS, exist_ok=True)
fails, errs = [], []
OS_LIST = "PLBlnK6fEyqRiVhbXDGLXDk_OQAeuVcp2O"

# A stand-in for YouTube's embedded player: it speaks the same messages the real one does.
STUB = """<!doctype html><body style="background:#000;color:#666;font:14px sans-serif">stand-in player<script>
window.got = []; let st = { currentTime: 0, duration: 0, playerState: -1, playbackRate: 1, playlistIndex: 0,
  availablePlaybackRates: [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2] };
const tell = (info) => { Object.assign(st, info); parent.postMessage(JSON.stringify({ event: 'infoDelivery', info: st }), '*') };
addEventListener('message', (e) => { const d = JSON.parse(e.data);
  if (d.event === 'listening') return tell({});
  got.push([d.func, d.args]);
  if (d.func === 'cuePlaylist') tell({ playlistIndex: d.args[0].index, currentTime: 0, playerState: 5 });
  if (d.func === 'playVideo') tell({ playerState: 1 });
  if (d.func === 'pauseVideo') tell({ playerState: 2 });
  if (d.func === 'seekTo') tell({ currentTime: d.args[0] });
  if (d.func === 'setPlaybackRate') tell({ playbackRate: d.args[0] });
});
window.tell = tell;
</script>"""


def ok(c, m):
    print(f"{'ok  ' if c else 'FAIL'} {m}")
    if not c:
        fails.append(m)


def att(p, tag):
    p.on("pageerror", lambda e: errs.append(f"{tag} pageerror: {e}"))
    p.on("console", lambda m: m.type == "error" and "youtube" not in (m.location.get("url") or "") + m.text and "ERR_TUNNEL" not in m.text and errs.append(f"{tag}: {m.text}"))


def S(p, k):
    p.wait_for_timeout(350)
    return p.evaluate(f"() => JSON.parse(localStorage.getItem('studyhub.v1.{k}') || 'null')")


def stub(ctx):
    ctx.route(re.compile(r"https://www\.youtube(-nocookie)?\.com/embed/.*"), lambda r: r.fulfill(status=200, content_type="text/html", body=STUB))


def player(p):
    p.wait_for_selector("iframe[title^='Lecture video']")
    p.wait_for_timeout(2200)  # the page's "listening" handshake runs every 1.5 s
    return next(f for f in p.frames if "/embed/" in f.url)


def got(f, name):
    return [a for n, a in f.evaluate("got") if n == name]


with sync_playwright() as pw:
    b = pw.chromium.launch(args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1366, "height": 900})
    stub(ctx)
    p = ctx.new_page()
    att(p, "desk")
    main = p.locator("main#main")
    p.goto(B + "#/course-planner")
    p.get_by_test_id("setup-wizard").wait_for(timeout=60000)
    p.get_by_test_id("setup-wizard").get_by_role("button", name="Use the example plan").click()
    p.wait_for_timeout(2500)

    # ---------- Playlists first ----------
    p.goto(B + "#/classroom"); p.wait_for_timeout(2000)
    tabs = main.get_by_role("tab")
    ok([t.split("\n")[0].strip() for t in tabs.all_inner_texts()][:3][0].startswith("Playlists") and tabs.count() == 4, f"the tabs are Playlists, Notes, Library, Bookmarks ({tabs.all_inner_texts()})")
    ok(main.get_by_role("tab", name=re.compile("^Playlists")).get_attribute("aria-selected") == "true", "Course Classroom opens on Playlists")
    cards = main.get_by_test_id("playlist-card")
    titles = [c.get_by_role("heading").inner_text() for c in cards.all()]
    ok(len(titles) == 6, f"five courses and the Saket Sir playlist ({titles})")
    card = lambda word: cards.filter(has=p.get_by_role("heading", name=re.compile(word)))
    ok("145 paid" in card("Operating System").inner_text() and "118 paid" in card("Computer Networks").inner_text() and "381 paid" in card("Abdul Bari").inner_text(), "paid lectures are counted on OS, CN and Abdul Bari")
    ok(all("paid" not in card(w).inner_text() for w in ["Software Engineering", "Engineering Funda", "Crash course"]), "and on no others")
    ok("Jaison Joshy" in card("Operating System").inner_text() and "0 of 216 watched" in card("Operating System").inner_text(), "each card: teacher and lectures watched")
    ok(main.get_by_role("region", name="Continue").count() == 0, "nothing to continue before a lecture is played")
    p.screenshot(path=SHOTS + "pl-01-playlists.png", full_page=True)

    # ---------- a course's lectures ----------
    card("Operating System").get_by_role("link", name=re.compile("Operating System")).click(); p.wait_for_timeout(800)
    ok("r=plan%3Aos_full" in p.url and "v=" not in p.url, f"a card opens the lecture list ({p.url.split('#')[1]})")
    heads = main.locator("h3 button")
    ok(heads.count() == 12 and "Chapter 1: Introduction and Basics" in heads.first.inner_text() and "paid" not in heads.first.inner_text() and "21 paid" in heads.nth(6).inner_text(), "12 chapters, chapter 7 on paid")
    heads.nth(6).click(); p.wait_for_timeout(300)
    row = main.get_by_test_id("lecture-row").filter(has_text="Deadlock Characterization")
    ok("Paid" in row.inner_text() and "min" in row.inner_text(), f"a paid lecture keeps its name and length ('{row.inner_text()}')")
    search = main.get_by_label("Search lectures")
    search.fill("banker"); p.wait_for_timeout(400)
    rows = main.get_by_test_id("lecture-row")
    ok(rows.count() == 1 and "Banker" in rows.inner_text() and "q=banker" in p.url, f"search finds a lecture ({rows.count()})")

    # ---------- a paid lecture, and Back ----------
    rows.get_by_role("link").click(); p.wait_for_timeout(1200)
    ok(main.locator("iframe").count() == 0 and main.get_by_role("heading", level=1, name=re.compile("Banker")).count() == 1, "a paid lecture opens its details, without a player")
    go = main.get_by_role("link", name=re.compile("^Open Neso"))
    ok(go.get_attribute("href") == "https://www.nesoacademy.org/cs/03-operating-system" and go.get_attribute("target") == "_blank", "with a button to the course page")
    ok("Chapter 7: Deadlocks" in main.inner_text() and "Paid" in main.inner_text(), "and its chapter and Paid tag")
    main.get_by_role("link", name=re.compile("Back to the lecture list")).click(); p.wait_for_timeout(800)
    ok(main.get_by_label("Search lectures").input_value() == "banker" and main.get_by_test_id("lecture-row").count() == 1, "Back returns to the list with your search")
    search.fill(""); p.wait_for_timeout(400)
    ok(main.get_by_test_id("lecture-row").filter(has_text="Banker").is_visible(), "at the lecture you came from")

    # ---------- a free lecture in the player ----------
    heads.nth(0).click(); p.wait_for_timeout(300)
    main.get_by_test_id("lecture-row").filter(has_text="Basics of OS (Storage Structure)").get_by_role("link").click()
    f = player(p)
    src = main.locator("iframe").get_attribute("src")
    ok("/embed/YcRd3WMbXnE?" in src and not got(f, "cuePlaylist"), f"a free Neso lecture plays its own YouTube video ({src[:90]})")
    ok(main.get_by_role("heading", level=1).count() == 1 and main.get_by_role("heading", name=re.compile("Storage Structure")).count() == 1, "the title appears once")
    box = main.locator("iframe").bounding_box()
    ok(box["width"] > 700, f"the video is the largest thing ({box['width']:.0f}px wide)")
    speeds = Speeds(main)
    ok([t.strip() for t in speeds.all_inner_texts()] == ["1x", "1.25x", "1.5x", "1.75x", "2x", "2.25x", "2.5x", "2.75x", "3x", "3.25x", "3.5x", "3.75x", "4x"], "every quarter step from 1x to 4x")
    speeds.nth(8).click(); p.wait_for_timeout(400)
    ok("YouTube stops at 2x" in main.inner_text() and speeds.nth(4).get_attribute("aria-pressed") == "true", "3x plays at 2x and shows how to go faster (e2e_speed.py)")
    speeds.nth(3).click(); p.wait_for_timeout(500)
    ok(got(f, "setPlaybackRate")[-1] == [1.75] and speeds.nth(3).get_attribute("aria-pressed") == "true", "1.75x goes to the player")
    ok(re.search(r"10 min, 6 min at 1\.75x", main.inner_text()) is not None, "the real time at that speed is beside the length")

    main.locator("h1").click()
    p.keyboard.press("Space"); p.wait_for_timeout(400)
    p.keyboard.press("Space"); p.wait_for_timeout(400)
    ok(len(got(f, "playVideo")) == 1 and len(got(f, "pauseVideo")) == 1, "Space plays and pauses")
    f.evaluate("tell({ currentTime: 100 })"); p.wait_for_timeout(400)
    p.keyboard.press("ArrowRight"); p.wait_for_timeout(400)
    ok(got(f, "seekTo")[-1][0] == 110, "the right arrow goes on 10 seconds")
    p.keyboard.press(">"); p.wait_for_timeout(400)
    ok(got(f, "setPlaybackRate")[-1] == [2], "> goes one speed up")
    p.keyboard.press(">"); p.wait_for_timeout(300)
    ok(got(f, "setPlaybackRate")[-1] == [2], "and stops at what YouTube offers")
    p.keyboard.press("<"); p.wait_for_timeout(300)
    ok(got(f, "setPlaybackRate")[-1] == [1.75], "< one down")

    # Playing to the end ticks nothing.
    f.evaluate("tell({ playerState: 1, currentTime: 602, duration: 602 })"); p.wait_for_timeout(200)
    f.evaluate("tell({ playerState: 0 })"); p.wait_for_timeout(900)
    ok(not (S(p, "coursePlan").get("watched") or {}).get("os_full") and main.get_by_role("status", name="Lecture finished").get_by_role("button", name="Mark watched", exact=True).count() == 1, "playing to the end ticks nothing, and asks")
    ok("Check you are on the right video" not in main.inner_text(), "a length that matches passes quietly")
    f.evaluate("tell({ duration: 1500 })"); p.wait_for_timeout(500)
    ok("Check you are on the right video" in main.inner_text(), "a video of another length is flagged")
    f.evaluate("tell({ duration: 602, currentTime: 130, playerState: 2 })"); p.wait_for_timeout(500)
    main.get_by_role("button", name="Mark watched", exact=True).click(); p.wait_for_timeout(1000)
    ok(len((S(p, "coursePlan").get("watched") or {}).get("os_full") or {}) == 1, "Mark watched ticks it in the plan")

    tab = [t.split("\n")[0] for t in main.get_by_role("tablist", name="About this lecture").get_by_role("tab").all_inner_texts()]
    ok([re.sub(r"\s*\d+$", "", t) for t in tab] == ["Notes", "Homework", "Recall questions", "Bookmarks"], f"one set of tabs below ({tab})")
    main.get_by_role("tab", name="Homework").click(); p.wait_for_timeout(2500)
    ok(main.get_by_role("region", name="For this lecture").get_by_text("Galvin").count() >= 1, "Homework shows the reading")
    up = main.get_by_role("region", name="Up next")
    ok("Basics of OS (I/O Structure)" in up.inner_text(), "Up next lists the lectures that follow")
    p.screenshot(path=SHOTS + "pl-02-player.png", full_page=True)

    # The speed is remembered per course.
    up.get_by_role("link").first.click(); f = player(p)
    ok(Speeds(main).now() == "1.75x", "the next lecture keeps the speed")
    p.goto(B + "#/classroom?r=plan%3Ase_nptel&v=L1"); f = player(p)
    ok(Speeds(main).now() == "1x", "another course has its own")

    # ---------- Continue ----------
    p.goto(B + "#/classroom"); p.wait_for_timeout(1500)
    cont = main.get_by_role("region", name="Continue")
    ok(cont.count() == 1 and "Storage Structure" not in cont.inner_text(), f"Continue offers what comes after the ticked lecture ({cont.inner_text() if cont.count() else ''})")
    p.goto(B + "#/classroom?r=plan%3Aos_full&v=L2"); f = player(p)
    f.evaluate("tell({ playerState: 1, currentTime: 245 })"); p.wait_for_timeout(300)
    f.evaluate("tell({ playerState: 2 })"); p.wait_for_timeout(300)
    p.goto(B + "#/classroom"); p.wait_for_timeout(1500)
    ok("stopped at 4:05" in cont.inner_text() and "Computer System Operation" in cont.inner_text(), f"Continue: the last lecture and second ({cont.inner_text()})")
    cont.get_by_role("link", name="Resume").click(); f = player(p)
    ok("start=245" in f.url, "and Resume starts there")

    # ---------- Abdul Bari ----------
    p.goto(B + "#/classroom?r=plan%3Aab_dsa_algo&v=U1-1"); p.wait_for_timeout(1500)
    ok(main.get_by_role("link", name=re.compile("^Open Udemy")).get_attribute("href") == "https://www.udemy.com/course/datastructurescncpp/", "a Udemy lecture opens Udemy")
    p.goto(B + "#/classroom?r=plan%3Aab_dsa_algo&v=Y1"); f = player(p)
    ok("/embed/0IAPZzGSbME?" in main.locator("iframe").get_attribute("src"), "a YouTube one plays")

    # ---------- your own playlist, and old links ----------
    p.goto(B + "#/classroom?r=res-adc-gate-academy-comm"); p.wait_for_timeout(1200)
    ok(main.get_by_role("button", name="Change topics").count() == 1 and main.get_by_role("radio", name="In playlist order").count() == 1, "your own playlist keeps topic changes and playlist order")
    p.goto(B + "#/classroom?view=watch"); p.wait_for_timeout(2000)
    ok(main.get_by_role("button", name=re.compile("^(Mark watched|Watched)$")).count() == 1, "an old Watch link opens the player")

    m = b.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
    stub(m)
    mp = m.new_page(); att(mp, "phone")
    mp.goto(B + "#/course-planner")
    mp.get_by_test_id("setup-wizard").wait_for(timeout=60000)
    mp.get_by_test_id("setup-wizard").get_by_role("button", name="Use the example plan").click()
    mp.wait_for_timeout(2500)
    for name, route in [("playlists", "#/classroom"), ("list", "#/classroom?r=plan%3Aos_full"), ("player", "#/classroom?r=plan%3Aos_full&v=L3"), ("paid", "#/classroom?r=plan%3Aos_full&v=L90")]:
        mp.goto(B + route); mp.wait_for_timeout(2500)
        wide = mp.evaluate("() => document.documentElement.scrollWidth")
        ok(wide <= 391, f"phone, {name}: no sideways scrolling ({wide}px)")
        mp.screenshot(path=SHOTS + f"pl-phone-{name}.png", full_page=True)
    m.close()
    b.close()

print("\nconsole errors:", errs or "none")
print("FAILED:\n" + "\n".join(fails) if fails or errs else "ALL PASSED")
raise SystemExit(1 if fails or errs else 0)
