"""When YouTube does not simply play (local build at :4173, the real extension from extension/): its errors, a silent player, a
playlist that opens the wrong video, an address the extension does not know, and a player that holds on to its own speed.
YouTube cannot be reached from here, so a stand-in answers the way its player does."""
import base64, os, re, shutil, subprocess, tempfile
from playwright.sync_api import sync_playwright
from speeds import Speeds

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
SHOTS = os.path.join(HERE, "shots") + "/"
os.makedirs(SHOTS, exist_ok=True)
B = "http://localhost:4173/"
fails, errs = [], []


def ok(c, m):
    print(f"{'ok  ' if c else 'FAIL'} {m}", flush=True)
    if not c:
        fails.append(m)


if not shutil.which("ffmpeg"):
    print("skip: ffmpeg is needed to make the test video"); raise SystemExit(0)
TMP = tempfile.mkdtemp(prefix="cf-player-")
CLIP = os.path.join(TMP, "v.webm")
subprocess.run(["ffmpeg", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc=s=160x90:r=8", "-f", "lavfi", "-i", "sine=440", "-t", "240", "-c:v", "libvpx", "-c:a", "libvorbis", CLIP], check=True)
VIDEO = base64.b64encode(open(CLIP, "rb").read()).decode()
speed_test = open(os.path.join(HERE, "e2e_speed.py")).read()
STUB = re.search(r'STUB = """(.*?)""" % VIDEO', speed_test, re.S).group(1) % VIDEO
# Errors are passed on only to a page that asked for them, as YouTube does.
ERROR = """<!doctype html><body style="background:#000;color:#aaa">Video unavailable<script>let on = false;
addEventListener('message', (e) => { let d; try { d = JSON.parse(e.data) } catch { return } if (d.channel !== 'widget') return;
if (d.event === 'listening') parent.postMessage(JSON.stringify({ event: 'initialDelivery', info: { playerState: -1, playlistIndex: 3 } }), '*');
if (d.func === 'addEventListener' && d.args[0] === 'onError') parent.postMessage(JSON.stringify({ event: 'onError', info: %d }), '*') })</script>"""
SILENT = "<!doctype html><body style='background:#000;color:#aaa'>Error 153"
body = STUB
EXT = f"{ROOT}/extension"


def start(pw, name, extension=EXT, site=None):
    args = ["--autoplay-policy=no-user-gesture-required"]
    if extension:
        args += [f"--disable-extensions-except={extension}", f"--load-extension={extension}"]
    if site:
        args += [f"--host-resolver-rules=MAP {site} 127.0.0.1", "--no-proxy-server"]
    c = pw.chromium.launch_persistent_context(os.path.join(TMP, name), channel="chromium", headless=True, args=args, viewport={"width": 1366, "height": 1000}, service_workers="allow" if extension else "block")
    c.route(re.compile(r"https://www\.youtube(-nocookie)?\.com/.*"), lambda r: r.fulfill(status=200, content_type="text/html", body=body))
    p = c.new_page(); p.on("pageerror", lambda e: errs.append(str(e)))
    p.wait_for_timeout(400)
    return c, p


def without_ids(c):
    """As for a playlist whose videos have not been looked up: lectures 4 and 7 have no video of their own."""
    def js(r):
        res = r.fetch()
        r.fulfill(response=res, body=res.text().replace("vcJCnlQWonk", "").replace("wqTv6jdUPL4", ""))
    c.route(re.compile(r"http://localhost:4173/assets/.*\.js"), js)


def frame(p):
    return next(f for f in p.frames if "/embed/" in f.url)


def true_speed(p, ms=2500):
    read = lambda: frame(p).evaluate("() => [v.currentTime, performance.now()]")
    a = read(); p.wait_for_timeout(ms); b = read()
    return (b[0] - a[0]) / ((b[1] - a[1]) / 1000)


clock = lambda p: re.search(r"clock (\d+:\d+)", p.get_by_role("button", name=re.compile("^Lecture clock")).get_attribute("aria-label")).group(1)
status = lambda p: p.get_by_role("region", name="Lecture player").get_by_role("status").inner_text()
why = lambda p: p.get_by_role("alert", name="Why it does not play")
EF = "#/classroom?r=plan%3Aadc_ef&v=L4"
OS = "#/classroom?r=plan%3Aos_full&v=L2"

with sync_playwright() as pw:
    # --- Engineering Funda opens each lecture's own video
    c, p = start(pw, "own", None)
    for v, want in ((1, "kAs8OerKRmc"), (4, "vcJCnlQWonk"), (99, "Z0Ylnk8zXRo"), (102, "2AvgD5lcDew"), (218, "rl25EXcL2Sc")):
        p.goto(B + f"#/classroom?r=plan%3Aadc_ef&v=L{v}"); p.wait_for_timeout(1800)
        ok(f"/embed/{want}?" in p.locator("iframe[title^='Lecture video']").get_attribute("src"), f"Engineering Funda lecture {v} is video {want}")
    c.close()

    # --- YouTube refuses
    c, p = start(pw, "errors", None)
    for code, words, retry in ((150, "will not play this video here", False), (101, "will not play", False), (100, "no longer has this video", False), (153, "which site is asking", True), (2, "link of this lecture is wrong", False), (5, "failed in this browser", True)):
        body = ERROR % code
        p.goto("about:blank"); p.goto(B + EF); why(p).wait_for(timeout=9000)
        ok(words in why(p).inner_text() and (why(p).get_by_role("button", name="Try again").count() == 1) == retry, f"error {code} says why ({why(p).inner_text().splitlines()[0]!r})")
        if code == 150:
            p.screenshot(path=SHOTS + "player-refused.png")
    link = why(p).get_by_role("link", name=re.compile("Watch on YouTube"))
    with c.expect_page() as other:
        link.click()
    other.value.close(); p.bring_to_front(); p.wait_for_timeout(2600)
    ok(why(p).count() == 0 and "Watching on YouTube, clock at 1x" in status(p) and clock(p) >= "0:02", f"Watch on YouTube starts the clock here ({clock(p)})")
    p.keyboard.press("n"); p.keyboard.type("From YouTube"); p.keyboard.press("Enter"); p.wait_for_timeout(500)
    ok(p.get_by_text("From YouTube").count() >= 1, "and notes go on")
    p.get_by_role("button", name="Mark watched", exact=True).first.click(); p.wait_for_timeout(700)
    ok(bool((p.evaluate("() => JSON.parse(localStorage.getItem('studyhub.v1.coursePlan'))") or {}).get("watched", {}).get("adc_ef")), "and the tick")
    p.goto("about:blank"); body = ERROR % 150; p.goto(B + "#/classroom?r=plan%3Aadc_ef&v=L6"); why(p).wait_for(timeout=9000)
    why(p).get_by_role("button", name="Use my file").click(); p.wait_for_timeout(500)
    ok(p.locator("dialog[open]").count() == 1, "Use my file opens your files")
    c.close()

    # --- it never answers
    body = SILENT
    c, p = start(pw, "silent", None)
    p.goto(B + EF); p.wait_for_timeout(8000)
    ok(why(p).count() == 0, "a slow player is given time")
    why(p).wait_for(timeout=6000)
    ok("has not answered" in why(p).inner_text() and "153" in why(p).inner_text(), "after 10 seconds a blank player is explained")
    body = STUB
    why(p).get_by_role("button", name="Try again").click(); p.wait_for_timeout(3500)
    ok(why(p).count() == 0 and "/embed/vcJCnlQWonk?" in frame(p).url, "Try again opens the player afresh")
    c.close()

    # --- the playlist opens another video, or says nothing of its place
    body = STUB.replace("index = d.args[0].index;", "").replace("video_id: 'abcdefghijk'", "video_id: 'abcdefghijk', title: 'Another lecture'")
    c, p = start(pw, "place", None)
    without_ids(c)
    p.goto(B + EF); p.wait_for_timeout(4000); frame(p).evaluate("() => v.play()"); p.wait_for_timeout(9000)
    ok(why(p).count() == 1 and "“Another lecture”, not this lecture" in why(p).inner_text(), "another video of the playlist is named, not passed off as this one")
    ok(frame(p).evaluate("() => got.filter((x) => x[0] === 'cuePlaylist').length") >= 2, "after it was asked for the right one again")
    ok(clock(p) != "0:00", f"and the clock follows it ({clock(p)})")
    p.screenshot(path=SHOTS + "player-wrong-video.png")
    body = STUB.replace("playlistIndex: index,", "")
    p.goto("about:blank"); p.goto(B + "#/classroom?r=plan%3Aadc_ef&v=L7"); p.wait_for_timeout(4000); frame(p).evaluate("() => v.play()"); p.wait_for_timeout(6500)
    ok(clock(p) != "0:00" and why(p).count() == 0, f"a player that does not say its place is followed all the same ({clock(p)})")
    c.close()

    # --- an address the extension does not know
    body = STUB
    SITE = "http://cf-new.ngrok.io:4173/"
    c, p = start(pw, "address", EXT, "cf-new.ngrok.io")
    p.goto(SITE + OS); p.wait_for_timeout(5000); p.keyboard.press("k"); p.wait_for_timeout(1200)
    Speeds(p).named("4x").click(); p.wait_for_timeout(1000)
    allow = p.get_by_role("region", name="Allow this site")
    ok(allow.count() == 1 and "http://cf-new.ngrok.io:4173" in allow.inner_text() and p.get_by_role("region", name="Faster than YouTube allows").count() == 0, "4x says the extension is there and this address is not allowed yet, instead of offering it again")
    ok(abs(true_speed(p) - 2) < 0.12, f"meanwhile the video goes at 2x, not 1x ({true_speed(p):.2f}x)")
    p.screenshot(path=SHOTS + "player-allow.png")
    q = c.new_page(); q.goto("chrome://extensions"); q.wait_for_timeout(600)
    ext_id = q.evaluate("() => document.querySelector('extensions-manager').shadowRoot.querySelector('extensions-item-list').shadowRoot.querySelector('extensions-item').id")
    q.goto(f"chrome-extension://{ext_id}/options.html"); q.wait_for_timeout(500)
    ask = q.get_by_role("group", name="A site is asking")
    ok(ask.is_visible() and "http://cf-new.ngrok.io:4173" in ask.inner_text() and "cf-new" not in q.locator("#sites").inner_text(), "the extension shows who asks, and has not added it by itself")
    q.screenshot(path=SHOTS + "extension-asking.png")
    ask.get_by_role("button", name="Allow this site").click(); q.wait_for_timeout(400)
    ok("cf-new.ngrok.io" in q.locator("#sites").inner_text() and not ask.is_visible(), "one press allows it")
    p.bring_to_front(); p.wait_for_timeout(4500)
    ok(abs(true_speed(p) - 4) < 0.15, f"and the 4x asked for before plays, with nothing downloaded or reloaded ({true_speed(p):.2f}x)")
    q.get_by_label("On", exact=True).uncheck(); q.wait_for_timeout(300); p.wait_for_timeout(7000)
    Speeds(p).named("3x").click(); p.wait_for_timeout(700)
    ok("switched off" in allow.inner_text(), "switched off is said too")
    c.close()

    # --- the test names what is wrong, in order
    c, p = start(pw, "steps", EXT, "cf-new.ngrok.io")
    speed = p.locator("#speed")
    p.goto(SITE + "#/settings"); p.wait_for_timeout(1500); speed.get_by_role("button", name="Test", exact=True).click(); p.wait_for_timeout(5000)
    done = lambda: [("passed" if li.get_by_label("passed").count() else "failed" if li.get_by_label("failed").count() else "-") for li in speed.get_by_role("list", name="What was tested").get_by_role("listitem").all()]
    ok(done() == ["passed", "failed", "-", "-"] and "Allow this site" in speed.inner_text(), f"wrong address: it stops at step 2 ({done()})")
    body = ERROR % 150
    p.goto("about:blank"); p.goto(B + "#/settings"); p.wait_for_timeout(1500); speed.get_by_role("button", name="Test", exact=True).click(); p.wait_for_timeout(5000)
    ok(done() == ["passed", "passed", "failed", "-"] and "will not play" in speed.inner_text(), f"a video that does not play: step 3 ({done()})")
    body = STUB
    speed.get_by_role("button", name="Test again").click(); p.wait_for_timeout(14000)
    ok(done() == ["passed"] * 4 and "3x and 4x" in speed.get_by_role("status").inner_text(), f"all four pass, at 3x and then 4x ({done()})")
    p.screenshot(path=SHOTS + "speed-steps.png")
    c.close()

    # --- players that work against it
    for name, extra, least in (("another video element comes first", None, 3.85), ("YouTube puts 2x back every 0.15 s", "<script>setInterval(() => { if (v.playbackRate > 2) v.playbackRate = 2 }, 150)</script>", 3.8), ("a new video starts in the player", "<script>window.swap = () => { const s = v.src; v.src = ''; v.src = s; v.play() }</script>", 3.85)):
        body = STUB.replace('<body class="p">', '<body class="p"><video id=other></video>') if extra is None else STUB + extra
        c, p = start(pw, name[:9])
        p.goto(B + OS); p.wait_for_timeout(5000); p.keyboard.press("k"); p.wait_for_timeout(1000); Speeds(p).named("4x").click(); p.wait_for_timeout(1500)
        if "swap" in (extra or ""):
            frame(p).evaluate("() => swap()"); p.wait_for_timeout(1200)
        got = true_speed(p, 4000)
        ok(got >= least, f"{name}: 4x holds ({got:.2f}x)")
        c.close()
    body = STUB + "<script>let n = 0; window.count = () => n; v.addEventListener('ratechange', () => { n++; if (v.playbackRate > 2) v.playbackRate = 2 })</script>"
    c, p = start(pw, "stuck")
    p.goto(B + OS); p.wait_for_timeout(5000); p.keyboard.press("k"); p.wait_for_timeout(1000); Speeds(p).named("4x").click(); p.wait_for_timeout(7000)
    ok("YouTube keeps putting its own speed back" in status(p), f"one that will not have it: the page says so ({status(p)!r})")
    a = frame(p).evaluate("() => count()"); p.wait_for_timeout(3000); b = frame(p).evaluate("() => count()")
    ok(b - a < 5, f"and the extension stops trying for a while ({b - a} more in 3 s)")
    c.close()
    # stopping to load
    body = STUB.replace("v.paused ? (v.currentTime ? 2 : 5) : 1", "v.paused ? (v.currentTime ? (window.loading ? 3 : 2) : 5) : 1").replace("if (!v.paused) tell()", "if (!v.paused || window.loading) tell()") + "<script>window.choke = () => setInterval(() => { window.loading = true; v.pause(); setTimeout(() => { v.play(); window.loading = false }, 500) }, 1200)</script>"
    c, p = start(pw, "loading")
    p.goto(B + OS); p.wait_for_timeout(5000); p.keyboard.press("k"); p.wait_for_timeout(1000); Speeds(p).named("4x").click(); p.wait_for_timeout(1500)
    frame(p).evaluate("() => { choke() }"); p.wait_for_timeout(8000)
    ok(re.search(r"Playing at [\d.]+x, waiting for the video to load.*480p", status(p)) is not None and "at 4x," not in status(p), f"a video that keeps stopping to load shows its real speed and why ({status(p)!r})")
    c.close()

    # --- an older copy (it is silent on addresses it does not know)
    old = os.path.join(TMP, "old"); shutil.copytree(EXT, old)
    m = open(f"{old}/manifest.json").read(); open(f"{old}/manifest.json", "w").write(m.replace('"version": "1.1"', '"version": "1.0"'))
    body = STUB
    c, p = start(pw, "older", old)
    p.goto(B + OS); p.wait_for_timeout(5000)
    p.get_by_role("button", name="Update it").click(); p.wait_for_timeout(500)
    ok("older version" in p.get_by_role("dialog", name="Add CourseFlow Speed").inner_text(), "an older copy is told to update, with the steps")
    c.close()
shutil.rmtree(TMP, ignore_errors=True)
print("\npage errors:", errs or "none")
print("FAILED:\n" + "\n".join(fails) if fails or errs else "ALL PASSED")
raise SystemExit(1 if fails or errs else 0)
