"""YouTube above 2x (local build at :4173), with the real extension from extension/ loaded in Chromium. YouTube cannot be reached
from here, so a stand-in page at its address plays a real video file and answers the way YouTube's player does."""
import base64, os, re, shutil, subprocess, tempfile, zipfile
from playwright.sync_api import sync_playwright
from speeds import Speeds

B = "http://localhost:4173/"
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
SHOTS = os.path.join(ROOT, "tests/e2e/shots") + "/"
os.makedirs(SHOTS, exist_ok=True)
fails, errs = [], []


def ok(c, m):
    print(f"{'ok  ' if c else 'FAIL'} {m}")
    if not c:
        fails.append(m)


if not shutil.which("ffmpeg"):
    print("skip: ffmpeg is needed to make the test video"); raise SystemExit(0)
TMP = tempfile.mkdtemp(prefix="cf-speed-")
CLIP = os.path.join(TMP, "v.webm")
subprocess.run(["ffmpeg", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc=s=160x90:r=8", "-f", "lavfi", "-i", "sine=440", "-t", "240", "-c:v", "libvpx", "-c:a", "libvorbis", CLIP], check=True)
VIDEO = base64.b64encode(open(CLIP, "rb").read()).decode()
# The stand-in: a real <video>, YouTube's messages, and YouTube's own rule that 2x is the most a site may ask for.
STUB = """<!doctype html><body class="p"><video id=v muted style="width:100%%" src="data:video/webm;base64,%s"></video><script>
let index = 0; const RATES = [0.25,0.5,0.75,1,1.25,1.5,1.75,2]; window.got = [];
const tell = () => parent.postMessage(JSON.stringify({ event: 'infoDelivery', info: { currentTime: v.currentTime, duration: 0, playerState: v.ended ? 0 : v.paused ? (v.currentTime ? 2 : 5) : 1,
  playbackRate: Math.min(2, v.playbackRate), playlistIndex: index, availablePlaybackRates: RATES, videoData: { video_id: 'abcdefghijk' } } }), '*');
setInterval(() => { if (!v.paused) tell() }, 250);
addEventListener('message', (e) => { let d; try { d = JSON.parse(e.data) } catch { return } if (d.channel !== 'widget') return;
  if (d.event === 'listening') return tell();
  got.push([d.func, d.args]);
  if (d.func === 'cuePlaylist') { index = d.args[0].index; v.currentTime = (d.args[0].startSeconds || 0) %% 200 }
  if (d.func === 'playVideo') v.play(); if (d.func === 'pauseVideo') { tell(); v.pause() } /* one last "playing" is often still on its way */
  if (d.func === 'seekTo') v.currentTime = d.args[0] %% 200;
  if (d.func === 'setPlaybackRate') v.playbackRate = Math.max(...RATES.filter(r => r <= d.args[0]));
  setTimeout(tell, 30);
});
v.currentTime = Number(new URLSearchParams(location.search).get('start') || 0) %% 200;
if (location.search.includes('autoplay=1')) v.play();
</script>""" % VIDEO


# Stands in for the extension having just been added: only players opened from then on have it, as in the browser.
ADDED = """<script>addEventListener('message', (e) => { let d; try { d = JSON.parse(e.data) } catch { return } if (d.channel !== 'courseflow-speed') return;
if (d.want) v.playbackRate = d.want; parent.postMessage(JSON.stringify({ channel: 'courseflow-speed', is: v.playbackRate, ad: false, version: '1.0' }), '*') })</script>"""
added = False


def start(pw, name, extension, site=None):
    args = ["--autoplay-policy=no-user-gesture-required"]
    if extension:
        args += [f"--disable-extensions-except={extension}", f"--load-extension={extension}"]
    if site:
        args += [f"--host-resolver-rules=MAP {site} 127.0.0.1", "--no-proxy-server"]
    c = pw.chromium.launch_persistent_context(os.path.join(TMP, name), channel="chromium", headless=True, args=args, viewport={"width": 1366, "height": 1000})
    c.route(re.compile(r"https://www\.youtube(-nocookie)?\.com/.*"), lambda r: r.fulfill(status=200, content_type="text/html", body=STUB + (ADDED if added else "")))
    p = c.new_page(); p.on("pageerror", lambda e: errs.append(str(e)))
    return c, p


def frame(p):
    return next(f for f in p.frames if "/embed/" in f.url)


def true_speed(p, ms=2500):
    read = lambda: frame(p).evaluate("() => [v.currentTime, performance.now()]")
    a = read(); p.wait_for_timeout(ms); b = read()
    return (b[0] - a[0]) / ((b[1] - a[1]) / 1000)


LECTURE = "#/classroom?r=plan%3Aos_full&v=L2"
with sync_playwright() as pw:
    # --- without the extension: as today up to 2x, and the ways to go faster
    c, p = start(pw, "plain", False)
    p.goto(B + LECTURE); p.wait_for_timeout(4500)
    btn = lambda s: Speeds(p).named(f"{s}x")
    p.keyboard.press("k"); p.wait_for_timeout(600)
    btn("2").click(); p.wait_for_timeout(300)
    ok(abs(true_speed(p) - 2) < 0.12, "without the extension 2x plays at 2x")
    btn("3").click(); p.wait_for_timeout(500)
    ways = p.get_by_role("region", name="Faster than YouTube allows")
    ok(ways.count() == 1 and all(t in ways.inner_text() for t in ("CourseFlow Speed", "YouTube Premium", "Your own file")), "3x shows the three ways instead of doing nothing")
    ok(abs(true_speed(p) - 2) < 0.12 and Speeds(p).now() == "2x", "and the video carries on at 2x, saying so")
    link = ways.get_by_role("link", name=re.compile("^Open at"))
    ok(re.search(r"watch\?v=VjPgYcQqqN0&t=\d+s", link.get_attribute("href")), f"Premium opens YouTube at this video and second ({link.get_attribute('href')})")
    before = p.evaluate("() => document.querySelector('[aria-label=\"Lecture player\"]').innerText")
    with c.expect_page() as other:
        link.click()
    other.value.close(); p.bring_to_front(); p.wait_for_timeout(700)
    t0 = p.evaluate("() => performance.now()"); clock = lambda: sum(int(x) * 60 ** i for i, x in enumerate(reversed(p.get_by_label("Lecture time", exact=False).first.input_value().split(":")))) if p.get_by_label("Lecture time", exact=False).count() else None
    status = p.get_by_role("region", name="Lecture player").get_by_role("status").inner_text()
    ok("Watching on YouTube, clock at 3x" in status and frame(p).evaluate("() => v.paused"), f"this player stops and the clock runs at 3x ({status!r})")
    p.get_by_role("button", name="Back to this player").click(); p.wait_for_timeout(300)
    # another extension, or YouTube itself, sets a speed above 2x: shown, never pulled back
    frame(p).evaluate("() => { v.playbackRate = 2; v.play() }"); p.wait_for_timeout(1500)
    frame(p).evaluate("() => { got.length = 0; v.playbackRate = 3.5 }"); p.wait_for_timeout(6500)
    status = p.get_by_role("region", name="Lecture player").get_by_role("status").inner_text()
    ok("Playing at 3.5x" in status and abs(true_speed(p) - 3.5) < 0.15, f"a speed set by something else is measured and shown, and not slowed down ({status!r})")
    p.goto(B + "#/settings"); p.wait_for_timeout(1500)
    p.locator("#speed").get_by_role("button", name="Test", exact=True).click(); p.wait_for_timeout(11000)
    ok("No answer" in p.locator("#speed").inner_text(), "the test in Settings says when the extension is not there")

    # --- adding it from the player, without leaving the lecture
    p.goto(B + LECTURE); p.wait_for_timeout(4500); p.keyboard.press("k"); p.wait_for_timeout(1500)
    frame(p).evaluate("() => { v.currentTime = 100 }"); p.wait_for_timeout(1200)
    btn("4").click(); p.wait_for_timeout(500)
    p.get_by_role("region", name="Faster than YouTube allows").get_by_role("button", name="Add it").click(); p.wait_for_timeout(700)
    box = p.get_by_role("dialog", name="Add CourseFlow Speed")
    ok(box.is_visible() and frame(p).evaluate("() => v.paused"), "Add it opens beside the lecture, which waits")
    p.screenshot(path=SHOTS + "speed-add.png")
    with p.expect_download() as dl:
        box.get_by_role("button", name="Download CourseFlow Speed").click()
    ZIP = os.path.join(TMP, dl.value.suggested_filename); dl.value.save_as(ZIP)
    z = zipfile.ZipFile(ZIP)
    ok(z.testzip() is None and sorted(z.namelist()) == ["icon.png", "manifest.json", "options.html", "options.js", "sites.js", "speed.js"], f"CourseFlow makes the extension's file itself ({os.path.getsize(ZIP) // 1024} KB)")
    ok(all(z.read(n) == open(f"{ROOT}/extension/{n}", "rb").read() for n in z.namelist() if n != "sites.js"), "with the same files as the source")
    added = True
    box.get_by_role("button", name="Test", exact=True).click(); p.wait_for_timeout(14000)
    ok("It works" in box.inner_text(), "the test beside the lecture finds it once it is added")
    box.get_by_role("button", name="Back to the lecture").click(); p.wait_for_timeout(5000)
    p.keyboard.press("k"); p.wait_for_timeout(2500)
    ok(p.get_by_role("dialog").count() == 0 and abs(true_speed(p) - 4) < 0.15, f"back in the lecture, the 4x asked for before now plays, with no reload ({true_speed(p):.2f}x)")
    p.wait_for_timeout(1500); clock = p.get_by_role("button", name=re.compile("^Lecture clock")).get_attribute("aria-label")
    ok(int(re.search(r"clock (\d+):", clock).group(1)) >= 1, f"at the place you were ({clock[:20]})")
    added = False
    c.close()

    # --- the downloaded one, on a site of your own: nothing to type
    SITE = "http://my-courseflow.ngrok.io:4173/"
    c, p = start(pw, "own", False, "my-courseflow.ngrok.io")
    p.goto(SITE + "#/settings"); p.wait_for_timeout(2000)
    with p.expect_download() as dl:
        p.locator("#speed").get_by_role("button", name="Download CourseFlow Speed").click()
    dl.value.save_as(ZIP); c.close()
    zipfile.ZipFile(ZIP).extractall(os.path.join(TMP, "CourseFlow-Speed"))
    c, p = start(pw, "own2", os.path.join(TMP, "CourseFlow-Speed"), "my-courseflow.ngrok.io")
    p.wait_for_timeout(500)
    p.goto(SITE + LECTURE); p.wait_for_timeout(5000); p.keyboard.press("k"); p.wait_for_timeout(800)
    Speeds(p).named("4x").click(); p.wait_for_timeout(700)
    ok(abs(true_speed(p) - 4) < 0.15, f"downloaded from your own address and loaded as it is, it plays at 4x there ({true_speed(p):.2f}x)")
    c.close()
    m = pw.chromium.launch(channel="chromium", headless=True).new_context(**pw.devices["Pixel 7"]).new_page()
    m.goto(B + "#/settings"); m.wait_for_timeout(1500)
    ok("needs Chrome or Edge on a computer" in m.locator("#speed").inner_text() and m.get_by_role("button", name="Download CourseFlow Speed").count() == 0, "a phone is told where to add it instead")
    m.context.browser.close()

    # --- with it
    c, p = start(pw, "ext", f"{ROOT}/extension")
    p.wait_for_timeout(500)
    p.goto(B + LECTURE); p.wait_for_timeout(5000)
    btn = lambda s: Speeds(p).named(f"{s}x")
    p.keyboard.press("k"); p.wait_for_timeout(800)
    for s in ("1", "1.25", "1.5", "1.75", "2", "2.25", "2.5", "2.75", "3", "3.25", "3.5", "3.75", "4"):
        btn(s).click(); p.wait_for_timeout(500)
        got = true_speed(p, 2000)
        ok(abs(got - float(s)) < 0.12 and Speeds(p).now() == f"{s}x", f"{s}x plays at a true {got:.2f}x")
    ok(p.get_by_role("region", name="Faster than YouTube allows").count() == 0, "the faster buttons work directly")
    btn("3").click(); p.wait_for_timeout(6500)
    status = p.get_by_role("region", name="Lecture player").get_by_role("status").inner_text()
    ok("Playing at 3x" in status and "left at 3x" in status, f"the player shows the measured speed and the time left ({status!r})")
    p.screenshot(path=SHOTS + "speed-3x.png")
    # adverts stay at normal speed
    frame(p).evaluate("() => document.body.classList.add('ad-showing')"); p.wait_for_timeout(1500)
    ok(abs(true_speed(p) - 1) < 0.1, "an advert plays at normal speed")
    p.wait_for_timeout(1500)
    ok("advert" in p.get_by_role("region", name="Lecture player").get_by_role("status").inner_text(), "and the player says so")
    frame(p).evaluate("() => document.body.classList.remove('ad-showing')"); p.wait_for_timeout(1500)
    ok(abs(true_speed(p) - 3) < 0.12, "then the lecture goes back to 3x")
    # YouTube puts its own speed back
    frame(p).evaluate("() => { v.playbackRate = 1 }"); p.wait_for_timeout(1300)
    ok(abs(true_speed(p) - 3) < 0.12, "if YouTube resets the speed it is put right again")
    # remembered for the course, on the next lecture too
    p.goto(B + "#/classroom?r=plan%3Aos_full&v=L3"); p.wait_for_timeout(5000); p.keyboard.press("k"); p.wait_for_timeout(2500)
    ok(abs(true_speed(p) - 3) < 0.12, "the next lecture of the course starts at 3x")
    p.goto(B + "#/settings"); p.wait_for_timeout(1500)
    p.locator("#speed").get_by_role("button", name="Test", exact=True).click(); p.wait_for_timeout(14000)
    ok("It works" in p.locator("#speed").inner_text(), "the test in Settings says it works")

    # the extension's own settings
    base = None
    q = c.new_page(); q.goto("chrome://extensions"); q.wait_for_timeout(600)
    ext_id = q.evaluate("() => document.querySelector('extensions-manager').shadowRoot.querySelector('extensions-item-list').shadowRoot.querySelector('extensions-item').id")
    q.goto(f"chrome-extension://{ext_id}/options.html"); q.wait_for_timeout(500)
    q.get_by_label("Your site's address").fill("my-site.vercel.app/#/classroom"); q.get_by_role("button", name="Add").click(); q.wait_for_timeout(300)
    ok("https://my-site.vercel.app" in q.locator("#sites").inner_text(), "a site address can be pasted as it is")
    q.screenshot(path=SHOTS + "extension-options.png")
    q.get_by_role("button", name="Remove http://localhost:4173").click(); q.wait_for_timeout(300)
    p.goto(B + LECTURE); p.wait_for_timeout(5000); p.keyboard.press("k"); p.wait_for_timeout(2500)
    ok(abs(true_speed(p) - 2) < 0.12, "on a site that is not on the list it does nothing: 2x")
    q.get_by_label("Your site's address").fill("localhost:4173"); q.get_by_role("button", name="Add").click(); q.wait_for_timeout(300)
    p.wait_for_timeout(4500)
    ok(abs(true_speed(p) - 3) < 0.12, "added again, the player picks it up by itself")
    q.get_by_label("On", exact=True).uncheck(); q.wait_for_timeout(300); p.wait_for_timeout(1500)
    ok(true_speed(p) <= 2.1, "switched off, YouTube's own speeds are back at once")
    c.close()
shutil.rmtree(TMP, ignore_errors=True)
print("\npage errors:", errs or "none")
print("FAILED:\n" + "\n".join(fails) if fails or errs else "ALL PASSED")
raise SystemExit(1 if fails or errs else 0)
