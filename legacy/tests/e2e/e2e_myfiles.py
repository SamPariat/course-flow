"""Use my files (local build at :4173, under the site's own security header): video files from your computer are matched
to lectures by number and name, checked by length, confirmed by you, and then play at every speed from 1x to 4x, paid
lectures included. Only which file is which lecture is remembered."""
import json, os, re, shutil, subprocess, tempfile
from playwright.sync_api import sync_playwright
from speeds import Speeds

B = "http://localhost:4173/"
HERE = os.path.dirname(os.path.abspath(__file__))
SHOTS = os.path.join(HERE, "shots") + "/"
os.makedirs(SHOTS, exist_ok=True)
FILES = os.path.join(tempfile.gettempdir(), "courseflow-myfiles")
os.makedirs(FILES, exist_ok=True)
CSP = next(h["value"] for h in json.load(open(os.path.join(HERE, "..", "..", "vercel.json")))["headers"][0]["headers"] if h["key"] == "Content-Security-Policy")
SPEEDS = [1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3, 3.25, 3.5, 3.75, 4]
FIRST, THIRD, PAID, OTHER = "001 - Introduction to Operating System.webm", "003 - Basics of OS (Storage Structure).webm", "090 Deadlocks Solved Problems Part 4.webm", "Holiday.webm"
fails, errs = [], []
STUB = "<!doctype html><body>stand-in player</body>"


def make(name, seconds, colour):
    path = os.path.join(FILES, name)
    if not os.path.exists(path):
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", f"color=c={colour}:s=160x90:r=5:d={seconds}", "-f", "lavfi", "-i", f"sine=frequency=440:duration={seconds}",
                        "-c:v", "libvpx", "-deadline", "realtime", "-cpu-used", "8", "-b:v", "40k", "-c:a", "libopus", "-b:a", "16k", "-shortest", path], check=True)
    return path


PATHS = [make(THIRD, 602, "navy"), make(FIRST, 20, "maroon"), make(PAID, 601, "olive"), make(OTHER, 5, "gray")]


def ok(c, m):
    print(f"{'ok  ' if c else 'FAIL'} {m}")
    if not c:
        fails.append(m)


def att(p, tag):
    p.on("pageerror", lambda e: errs.append(f"{tag} pageerror: {e}"))
    p.on("console", lambda m: m.type == "error" and "youtube" not in (m.location.get("url") or "") + m.text and "ERR_TUNNEL" not in m.text and errs.append(f"{tag}: {m.text}"))


def with_policy(route):
    r = route.fetch()
    route.fulfill(response=r, headers={**r.headers, "content-security-policy": CSP})


def video(p):
    return p.evaluate("() => { const v = document.querySelector('main video'); return v && { rate: v.playbackRate, at: v.currentTime, paused: v.paused, pitch: v.preservesPitch, src: v.currentSrc.slice(0, 5), length: v.duration } }")


with sync_playwright() as pw:
    b = pw.chromium.launch(args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1366, "height": 900}, service_workers="block")
    ctx.route(B, with_policy)
    ctx.route(re.compile(r"https://www\.youtube(-nocookie)?\.com/embed/.*"), lambda r: r.fulfill(status=200, content_type="text/html", body=STUB))
    p = ctx.new_page()
    att(p, "desk")
    main = p.locator("main#main")
    dlg = p.get_by_role("dialog", name="Use my files")
    p.goto(B + "#/course-planner")
    p.get_by_test_id("setup-wizard").wait_for(timeout=60000)
    p.get_by_test_id("setup-wizard").get_by_role("button", name="Use the example plan").click()
    p.wait_for_timeout(2500)

    # ---------- matching ----------
    p.goto(B + "#/classroom"); p.wait_for_timeout(2000)
    card = main.get_by_test_id("playlist-card").filter(has=p.get_by_role("heading", name=re.compile("Operating System")))
    card.get_by_role("button", name="Use my files").click(); p.wait_for_timeout(500)
    ok(dlg.count() == 1 and dlg.get_by_role("button", name="Choose a folder").count() == 1 and dlg.get_by_role("button", name="Choose files").count() == 1, "each course card offers to use your files")
    ok("Nothing is uploaded" in dlg.inner_text(), "and says nothing is uploaded")
    dlg.get_by_test_id("pick-files").set_input_files(PATHS)
    dlg.get_by_text("Matched 3 of 216 lectures").wait_for(timeout=30000)
    p.wait_for_timeout(1500)
    text = dlg.inner_text()
    ok("1 file is not used" in text and "1 length differs" in text, "what was matched, what was not, and what to check")
    rows = dlg.get_by_test_id("match-row")
    ok(rows.count() == 3 and "Introduction to Operating System" in rows.first.inner_text() and "17 min" in rows.first.inner_text() and "1 min" in rows.first.inner_text(), f"the one whose length differs is first, with both lengths ({rows.first.inner_text()!r})")
    p.screenshot(path=SHOTS + "mf-01-review.png")

    # You fix a wrong one.
    pick = rows.first.get_by_role("combobox")
    pick.focus(); pick.select_option(""); p.wait_for_timeout(500)
    ok(dlg.get_by_text("Matched 2 of 216 lectures").count() == 1, "a wrong match can be taken off")
    dlg.get_by_role("button", name="Save 2 matches").click(); p.wait_for_timeout(800)
    ok(dlg.count() == 0 and "2 lectures play from your files" in card.inner_text(), "saved, and the card says so")
    kept = p.evaluate("() => localStorage.getItem('courseflow.lectureFiles.v1')")
    ok(kept and THIRD in kept and FIRST not in kept and len(kept) < 500, f"only which file is which lecture is kept ({kept})")
    ok(not p.evaluate("(n) => Object.keys(localStorage).filter(k => k.startsWith('studyhub.')).some(k => localStorage.getItem(k).includes(n))", THIRD), "and it is no part of what is synced or backed up")

    # ---------- playing ----------
    p.goto(B + "#/classroom?r=plan%3Aos_full&v=L3"); p.wait_for_timeout(2000)
    v = video(p)
    ok(v and v["src"] == "blob:" and abs(v["length"] - 602) < 2 and main.locator("iframe").count() == 0, f"the lecture plays from your file ({v})")
    speeds = Speeds(main)
    ok(all(speeds.nth(i).is_enabled() for i in range(13)), "every speed is offered for your own file")
    p.keyboard.press("Escape")
    main.get_by_role("button", name=re.compile("^Play the lecture")).click(); p.wait_for_timeout(700)
    ok(video(p)["paused"] is False, "it plays")
    measured = []
    for i, s in enumerate(SPEEDS):
        speeds.nth(i).click(); p.wait_for_timeout(350)
        a = p.evaluate("() => [performance.now(), document.querySelector('main video').currentTime]")
        p.wait_for_timeout(1600)
        z = p.evaluate("() => [performance.now(), document.querySelector('main video').currentTime]")
        real = (z[1] - a[1]) / ((z[0] - a[0]) / 1000)
        now = video(p)
        measured.append(f"{s}x:{real:.2f}")
        if not (now["rate"] == s and now["pitch"] and abs(real - s) <= 0.12 * s):
            fails.append(f"{s}x played at {real:.2f} (rate {now['rate']}, pitch kept {now['pitch']})")
    ok(not any("played at" in f for f in fails), f"measured speed at every step: {' '.join(measured)}")
    main.locator("h1").click(); p.wait_for_timeout(200)
    p.keyboard.press(">"); p.wait_for_timeout(200)
    ok(video(p)["rate"] == 4, "4x is the top")
    p.keyboard.press("<"); p.wait_for_timeout(200)
    ok(video(p)["rate"] == 3.75, "< steps down")
    p.keyboard.press("Space"); p.wait_for_timeout(400)
    ok(video(p)["paused"], "Space pauses")
    at = video(p)["at"]
    p.keyboard.press("ArrowRight"); p.wait_for_timeout(400)
    ok(abs(video(p)["at"] - at - 10) < 1.5, "the right arrow goes on 10 seconds")
    ok(re.search(r"10 min, 3 min at 3\.75x", main.inner_text()) is not None, "the real time at that speed is beside the length")
    p.screenshot(path=SHOTS + "mf-02-player.png")

    # To the end: nothing is ticked.
    p.evaluate("() => { const v = document.querySelector('main video'); v.currentTime = v.duration - 1; v.play() }"); p.wait_for_timeout(1500)
    watched = p.evaluate("() => JSON.parse(localStorage.getItem('studyhub.v1.coursePlan')).watched?.os_full || {}")
    ok(not watched and main.get_by_role("status", name="Lecture finished").get_by_role("button", name="Mark watched", exact=True).count() == 1, "playing to the end ticks nothing, and asks")

    # A paid lecture with your file plays too.
    main.get_by_role("link", name="Back to the lecture list").click(); p.wait_for_timeout(500)
    p.goto(B + "#/classroom?r=plan%3Aos_full&v=L90"); p.wait_for_timeout(2000)
    v = video(p)
    ok(v and v["src"] == "blob:" and v["rate"] == 3.75, f"a paid lecture plays from your file, at the course's speed ({v})")

    # ---------- next visit ----------
    p.reload(); p.wait_for_timeout(2000)
    ok(video(p) is None and main.get_by_role("button", name="Open your files").count() == 1 and PAID in main.inner_text(), "after a reload you are asked to open your files again")
    main.get_by_role("button", name="Open your files").click()
    p.get_by_test_id("reopen-files").set_input_files(PATHS); p.wait_for_timeout(1500)
    ok((video(p) or {}).get("src") == "blob:", "and the lecture plays from your file again")

    # Forget them.
    p.goto(B + "#/classroom?r=plan%3Aos_full"); p.wait_for_timeout(1500)
    main.get_by_role("button", name="Use my files").click(); p.wait_for_timeout(500)
    dlg.get_by_role("button", name="Forget these files").click(); p.wait_for_timeout(500)
    p.goto(B + "#/classroom?r=plan%3Aos_full&v=L3"); p.wait_for_timeout(1500)
    ok(video(p) is None and main.locator("iframe").count() == 1, "forgotten: the lecture plays from YouTube again")

    # ---------- a folder: Udemy lectures are told apart by section folder and order ----------
    root = os.path.join(FILES, "Udemy")
    for folder, names in {"01 - Before we Start": ["1 Welcome.webm", "2 Setup.webm"], "04 - Recursion": ["10 b.webm", "2 a.webm"]}.items():
        os.makedirs(os.path.join(root, folder), exist_ok=True)
        for n in names:
            shutil.copy(PATHS[3], os.path.join(root, folder, n))
    p.goto(B + "#/classroom?r=plan%3Aab_dsa_algo"); p.wait_for_timeout(1500)
    main.get_by_role("button", name="Use my files").click(); p.wait_for_timeout(500)
    dlg.get_by_test_id("pick-folder").set_input_files(root)
    dlg.get_by_text(re.compile(r"^Matched 4 of \d+ lectures$")).wait_for(timeout=30000)
    dlg.get_by_role("button", name="Save 4 matches").click(); p.wait_for_timeout(500)
    kept = json.loads(p.evaluate("() => localStorage.getItem('courseflow.lectureFiles.v1')"))["plan:ab_dsa_algo"]
    ok(sorted(kept.values()) == ["Udemy/01 - Before we Start/1 Welcome.webm", "Udemy/01 - Before we Start/2 Setup.webm", "Udemy/04 - Recursion/10 b.webm", "Udemy/04 - Recursion/2 a.webm"]
       and kept["U4-1"].endswith("2 a.webm") and kept["U4-2"].endswith("10 b.webm"), f"in the section's order, 2 before 10 ({kept})")
    p.goto(B + "#/classroom?r=plan%3Aab_dsa_algo&v=U4-1"); p.wait_for_timeout(1500)
    ok((video(p) or {}).get("src") == "blob:", "and the Udemy lecture plays from the folder")
    p.reload(); p.wait_for_timeout(1500)
    ok(main.get_by_role("button", name="Open your folder").count() == 1, "after a reload you are asked for the folder again")

    m = b.new_context(viewport={"width": 390, "height": 844}, service_workers="block")
    mp = m.new_page(); att(mp, "phone")
    mp.goto(B + "#/classroom"); mp.wait_for_timeout(2500)
    mp.evaluate("() => { localStorage.setItem('courseflow.lectureFiles.v1', JSON.stringify({ 'res-adc-gate-academy-comm': { 'yt-fTDuDxDLgME': 'a.webm' } })) }")
    mp.reload(); mp.wait_for_timeout(2000)
    mp.get_by_role("button", name="Use my files").first.click(); mp.wait_for_timeout(600)
    wide = mp.evaluate("() => document.documentElement.scrollWidth")
    ok(wide <= 391, f"phone: the dialog fits ({wide}px)")
    mp.screenshot(path=SHOTS + "mf-03-phone.png")
    m.close()
    b.close()

print("\nconsole errors:", errs or "none")
print("FAILED:\n" + "\n".join(fails) if fails or errs else "ALL PASSED")
raise SystemExit(1 if fails or errs else 0)
