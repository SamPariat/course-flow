"""Today's lectures as one list to play (local build at :4173): from the Dashboard into the Classroom, across courses, with the card
at the end of a lecture. YouTube cannot be reached from here, so a stand-in answers the way its player does."""
import json, os, re
from playwright.sync_api import sync_playwright

B = "http://localhost:4173/"
SHOTS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "shots") + "/"
os.makedirs(SHOTS, exist_ok=True)
fails, errs = [], []


def ok(c, m):
    print(f"{'ok  ' if c else 'FAIL'} {m}")
    if not c:
        fails.append(m)


STUB = """<!doctype html><script>
let index = 0, at = 0, state = 5, dur = 600; window.got = [];
const tell = () => parent.postMessage(JSON.stringify({ event: 'infoDelivery', info: { currentTime: at, duration: dur, playerState: state, playbackRate: 1, playlistIndex: index, availablePlaybackRates: [1,2], videoData: { video_id: 'abcdefghijk' } } }), '*');
window.finish = () => { at = dur - 1; tell(); setTimeout(() => { at = dur; state = 0; tell() }, 120) };
window.moveOn = () => { at = dur - 1; tell(); setTimeout(() => { index++; at = 0; state = 1; tell() }, 120) };
addEventListener('message', (e) => { let d; try { d = JSON.parse(e.data) } catch { return } if (d.channel !== 'widget') return;
  if (d.event === 'listening') return tell();
  got.push(d.func);
  if (d.func === 'cuePlaylist') { index = d.args[0].index; state = 5 }
  if (d.func === 'playVideo') state = 1; if (d.func === 'pauseVideo') state = 2; if (d.func === 'seekTo') at = d.args[0];
  setTimeout(tell, 30) });
</script>"""

S = lambda p, k: json.loads(p.evaluate("k => localStorage.getItem('studyhub.v1.' + k)", k) or "null")
ticks = lambda p: sum(len(x) for x in (S(p, "coursePlan").get("watched") or {}).values())
frame = lambda p: next(f for f in p.frames if "/embed/" in f.url)
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    c = b.new_context(viewport={"width": 1366, "height": 1000}, service_workers="block")
    c.route(re.compile(r"https://www\.youtube(-nocookie)?\.com/.*"), lambda r: r.fulfill(status=200, content_type="text/html", body=STUB))
    p = c.new_page(); p.on("pageerror", lambda e: errs.append(str(e)))
    main = p.locator("main#main")

    # An address that names no lecture stays on the one it opened.
    p.goto(B + "#/classroom?view=watch&r=plan%3Aos_full"); p.wait_for_timeout(3000)
    first = p.get_by_role("heading", level=1).inner_text()
    p.get_by_role("button", name="Mark watched").click(); p.wait_for_timeout(900)
    ok(p.get_by_role("heading", level=1).inner_text() == first and p.get_by_role("button", name="Watched", exact=True).count() == 1, "ticking a lecture opened without its name does not jump to the next one")
    p.evaluate("() => localStorage.clear()"); p.reload()

    p.goto(B + "#/course-planner"); p.get_by_test_id("setup-wizard").wait_for(timeout=60000)
    p.get_by_test_id("setup-wizard").get_by_role("button", name="Use the example plan").click(); p.wait_for_timeout(2500)
    card = main.locator("section.card", has=p.get_by_role("button", name="Change this day")).first.bounding_box()
    ok(card["width"] > main.bounding_box()["width"] * 0.8, f"the planner's Today card uses the page width ({card['width']:.0f}px)")
    watch = main.get_by_role("link", name=re.compile("^Watch .* here$"))
    ok(watch.count() >= 1 and "day=today" in watch.first.get_attribute("href"), "the planner's Watch opens the Classroom")

    p.goto(B + "#/"); p.wait_for_timeout(3500)
    rows = main.locator("section", has=p.get_by_role("heading", name="Today's lectures")).get_by_role("list").get_by_role("link")
    n = rows.count()
    ok(n >= 2, f"each of today's blocks opens the lecture it plays ({n})")
    p.get_by_role("link", name="Play lecture").click(); p.wait_for_timeout(3500)
    ok("day=today" in p.url, "the Dashboard's main button plays today's list")
    side = p.get_by_role("region", name="Today", exact=True)
    total = side.get_by_role("listitem").count()
    courses = {a.get_attribute("href").split("r=")[1].split("&")[0] for a in side.get_by_role("listitem").get_by_role("link").all()}
    ok(f"0 of {total}" in side.inner_text() and len(courses) >= 2, f"beside the player is the whole list, across courses ({total} lectures, {len(courses)} courses)")
    ok(side.locator("a[aria-current=true]").count() == 1, "with the lecture you are on marked")
    p.screenshot(path=SHOTS + "today-01.png")

    # The end of a lecture.
    over = p.get_by_role("status", name="Lecture finished")
    p.keyboard.press("k"); p.wait_for_timeout(1900)
    ok(over.count() == 0 and ticks(p) == 0, "while it plays nothing is asked")
    frame(p).evaluate("() => finish()"); p.wait_for_timeout(700)
    ok(over.count() == 1 and ticks(p) == 0, "at its end a card asks, and nothing is ticked by itself")
    p.screenshot(path=SHOTS + "today-02-over.png")
    over.get_by_role("button", name="Not yet").click(); p.wait_for_timeout(300)
    ok(over.count() == 0 and ticks(p) == 0, "Not yet leaves it unticked")
    p.keyboard.press("k"); p.wait_for_timeout(500); frame(p).evaluate("() => finish()"); p.wait_for_timeout(700)
    was = p.url
    over.get_by_role("button", name="Mark watched and play next").click(); p.wait_for_timeout(4500)
    ok(p.url != was and "day=today" in p.url and ticks(p) >= 1 and f"1 of {total}" in side.inner_text(), "Mark watched and play next ticks it and opens the next one of today's list")
    ok("playVideo" in frame(p).evaluate("() => got"), "which starts by itself")

    # The rest of the list.
    for _ in range(total + 1):
        m = p.get_by_role("button", name="Mark watched")
        if m.count():
            m.click(); p.wait_for_timeout(500)
        nx = p.get_by_role("button", name="Next lecture")
        if not nx.count():
            break
        nx.click(); p.wait_for_timeout(700)
    ok(p.get_by_role("status", name="Today's list").count() == 1 and f"{total} of {total}" in side.inner_text(), "when every one is watched it says today is done")
    p.goto(B + "#/"); p.wait_for_timeout(3500)
    ok("lectures are done" in main.inner_text() and p.get_by_role("link", name="Play lecture").count() == 0, "and the Dashboard agrees")

    # A YouTube playlist that moves on by itself: only where the videos have not been looked up (lectures 30 and 31 here).
    def js(r):
        res = r.fetch()
        r.fulfill(response=res, body=res.text().replace("jH3RezOHROU", "").replace("LOfGJcVnvAk", ""))
    p.context.route(re.compile(r"http://localhost:4173/assets/.*\.js"), js)
    p.goto("about:blank")
    p.goto(B + "#/classroom?r=plan%3Aos_full&v=L30"); p.wait_for_timeout(3500)
    p.keyboard.press("k"); p.wait_for_timeout(1900)
    ok("videoseries" in frame(p).url, "a lecture without a video of its own plays from its playlist")
    before = ticks(p)
    frame(p).evaluate("() => moveOn()"); p.wait_for_timeout(3000)
    ok("v=L31" in p.url and over.count() == 1 and ticks(p) == before, "when YouTube moves on by itself, the card asks about the lecture that ended")
    over.get_by_role("button", name="Mark watched").click(); p.wait_for_timeout(600)
    ok(ticks(p) == before + 1 and p.get_by_role("button", name="Mark watched").count() == 1, "and ticks that one, not the one now playing")
    b.close()
print("\npage errors:", errs or "none")
print("FAILED:\n" + "\n".join(fails) if fails or errs else "ALL PASSED")
raise SystemExit(1 if fails or errs else 0)
