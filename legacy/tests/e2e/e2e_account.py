"""Account safety: changing the password needs proof, sign out everywhere, and a way back in (mock Supabase)."""
import json, os, sys, urllib.request
from playwright.sync_api import sync_playwright

APP = "http://localhost:4174/"
API = "http://127.0.0.1:54329"
fails = []
errs = []


def ok(c, m):
    print(("ok   " if c else "FAIL ") + m)
    if not c:
        fails.append(m)


def pattern(page, what):
    """The beams and waves are there, the waves lie under no words, and nothing scrolls sideways."""
    ok(page.locator("[data-backdrop='page'] svg").count() == 1 and page.locator("[data-waves='foot']").count() == 1, f"{what}: beams behind, waves at the foot")
    over = page.evaluate("""() => {
      const w = document.querySelector("[data-waves='foot']")?.getBoundingClientRect(), out = []
      if (!w) return ['no waves']
      const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
      while (walk.nextNode()) {
        const t = walk.currentNode
        if (!t.textContent.trim() || t.parentElement.closest('.sr-only, [aria-hidden="true"]')) continue
        const range = document.createRange(); range.selectNodeContents(t)
        for (const r of range.getClientRects()) if (r.width && r.left < w.right && r.right > w.left && r.top < w.bottom && r.bottom > w.top) out.push(t.textContent.trim().slice(0, 30))
      }
      return out
    }""")
    wide = page.evaluate("() => document.documentElement.scrollWidth - document.documentElement.clientWidth")
    ok(not over and wide <= 0, f"{what}: no words over the waves, no sideways scroll {over[:3]} {wide}")


def info():
    return json.loads(urllib.request.urlopen(API + "/test/info").read())


def password_works(pw):
    req = urllib.request.Request(API + "/auth/v1/token?grant_type=password", data=json.dumps({"email": "me@example.com", "password": pw}).encode(), headers={"content-type": "application/json"}, method="POST")
    try:
        urllib.request.urlopen(req)
        return True
    except urllib.error.HTTPError:
        return False


with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.environ.get("CHROME") or "/usr/bin/google-chrome", args=["--no-sandbox"])
    p = b.new_context(viewport={"width": 1280, "height": 860}).new_page()
    p.on("pageerror", lambda e: errs.append(str(e)[:150]))
    # Signed out, the welcome page is open to anyone and everything else still asks for sign-in.
    g = b.new_context(viewport={"width": 1280, "height": 860}).new_page()
    g.on("pageerror", lambda e: errs.append(str(e)[:150]))
    g.goto(APP + "#/welcome")
    g.wait_for_timeout(3000)
    ok(g.get_by_role("heading", level=1, name="Your Study Journey, Now in Flow.").count() == 1, "signed out, the welcome page shows")
    ok(g.get_by_role("link", name="Sign In").count() == 1 and g.get_by_text("Accounts are by invitation").count() >= 1, "with accounts on it offers Sign In, by invitation")
    for label in ("Sign In", "Get Started", "Start Your Journey", "Plan your days"):
        g.goto(APP + "#/welcome")
        g.wait_for_timeout(500)
        link = g.get_by_role("link", name=label).first
        if link.count():
            link.click()
            g.wait_for_timeout(1000)
        ok(g.get_by_label("Password").count() == 1 and g.get_by_role("navigation", name="Sections", exact=True).count() == 0, f"{label} asks for sign-in first")
    for address in ("#/course-planner", "#/settings", "#/questions"):
        g.goto(APP + address)
        g.wait_for_timeout(800)
        ok(g.get_by_label("Password").count() == 1 and g.locator("#main").count() == 0, f"{address} shows nothing but sign-in")
    about = g.get_by_role("link", name="About CourseFlow")
    if about.count():
        about.click()
        g.wait_for_timeout(1000)
    ok(g.url.endswith("#/welcome"), "the sign-in screen links back to the welcome page")
    for w, h in ((1280, 860), (390, 844), (360, 560)):
        g.set_viewport_size({"width": w, "height": h})
        g.goto(APP + "#/settings")
        g.wait_for_timeout(800)
        pattern(g, f"sign-in at {w}x{h}")
        if os.environ.get("SHOTS"):
            g.screenshot(path=f"{os.environ['SHOTS']}/signin-{w}.png")
    mark = g.locator("h1 svg")
    tag = g.get_by_text("plan. learn. track. achieve")
    ok(mark.count() == 1 and mark.evaluate("s => s.getBoundingClientRect().width === 200") and tag.count() == 1 and tag.evaluate("e => getComputedStyle(e).fontSize") == "12px",
       "the sign-in logo is 200px wide, with the tagline as readable text")
    g.context.close()

    p.goto(APP)
    p.get_by_role("button", name="Forgot your password? E-mail me a code").wait_for(timeout=30000)
    ok(True, "the sign-in screen offers a way back in for a forgotten password")
    p.get_by_label("E-mail").fill("me@example.com")
    p.get_by_label("Password").fill("garden-pass-1")
    held = []
    p.route(API + "/rest/**", lambda route: held.append(route))  # keep the account's data back to see the loading screen
    p.get_by_role("button", name="Sign in").click()
    p.get_by_role("heading", name="Loading your data").wait_for(timeout=30000)
    pattern(p, "loading screen")
    if os.environ.get("SHOTS"):
        p.screenshot(path=f"{os.environ['SHOTS']}/loading.png")
    for route in list(held):
        route.continue_()
    p.unroute(API + "/rest/**")
    p.locator("footer a[aria-label^='Synced']").wait_for(timeout=30000)
    p.goto(APP + "#/settings")
    card = p.locator("#account")
    card.wait_for()

    def change(current, new):
        card.get_by_label("Current password").fill(current)
        card.get_by_label("New password").fill(new)
        card.get_by_label("Repeat it").fill(new)
        card.get_by_role("button", name="Change password").click()
        p.wait_for_timeout(1500)

    change("not-my-password", "stolen-pass-9")
    ok(password_works("garden-pass-1") and not password_works("stolen-pass-9"), "a wrong current password changes nothing")
    ok(p.get_by_text("current password is not right", exact=False).count() >= 1, "and says why")
    change("garden-pass-1", "garden-pass-3")
    ok(password_works("garden-pass-3"), "with the current password it changes")

    # forgotten: an e-mailed code instead
    card.get_by_role("button", name="Forgot it? E-mail me a code instead").click()
    p.wait_for_timeout(1000)
    card.get_by_label("Code from the e-mail").fill("000000")
    card.get_by_label("New password").fill("garden-pass-4")
    card.get_by_label("Repeat it").fill("garden-pass-4")
    card.get_by_role("button", name="Change password").click()
    p.wait_for_timeout(1500)
    ok(not password_works("garden-pass-4"), "a wrong code changes nothing")
    card.get_by_label("Code from the e-mail").fill("246810")
    card.get_by_role("button", name="Change password").click()
    p.wait_for_timeout(2000)
    ok(password_works("garden-pass-4"), "the right code changes it")

    p.context.set_offline(True)
    card.get_by_role("button", name="Sign out everywhere").click()
    p.get_by_role("dialog").get_by_role("button", name="Sign out everywhere").click()
    p.wait_for_timeout(2500)
    ok(p.locator("#account").count() == 1 and p.get_by_text("Not signed out", exact=False).count() >= 1, "offline: says it could not, and stays signed in")
    p.context.set_offline(False)
    p.wait_for_timeout(1500)

    card.get_by_role("button", name="Sign out everywhere").click()
    dialog = p.get_by_role("dialog")
    ok("within an hour" in dialog.inner_text(), "says other devices take up to an hour")
    dialog.get_by_role("button", name="Sign out everywhere").click()
    p.get_by_role("button", name="Sign in").wait_for(timeout=15000)
    ok(info()["logouts"][-1:] == ["global"], f"every session is ended, not only this one {info()['logouts']}")
    ok(p.evaluate("!localStorage.getItem('studyhub.v1.sessions') || localStorage.getItem('studyhub.v1.sessions') === '[]'"), "this browser's copy is cleared as with sign out")
    ok(not errs, f"no page errors {errs[:2]}")
    b.close()

print("ALL PASSED" if not fails else f"{len(fails)} FAILED")
sys.exit(1 if fails else 0)
