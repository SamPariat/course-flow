"""The account is not re-read more than it needs to be: once on opening, and the big question bank only now and then."""
import json, os, sys, time, urllib.request
from playwright.sync_api import sync_playwright

APP = "http://localhost:4174/"
API = "http://127.0.0.1:54329"
fails = []


def ok(c, m):
    print(("ok   " if c else "FAIL ") + m)
    if not c:
        fails.append(m)


def reads(table):
    return json.loads(urllib.request.urlopen(API + "/test/info").read())["reads"].get(table, 0)


def settle(p):
    try:
        p.locator("footer a[aria-label^='Synced']").wait_for(timeout=90000)
    except Exception:
        print("FOOTER", p.locator("footer").all_inner_texts(), [a.get_attribute("aria-label") for a in p.locator("footer a").all()])
        print("INFO", urllib.request.urlopen(API + "/test/info").read()[:1500])
        p.screenshot(path="/tmp/reads.png")
        raise
    last = None
    while True:
        now = (reads("questions"), reads("subjects"))
        if now == last:
            return
        last = now
        p.wait_for_timeout(2500)


with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.environ.get("CHROME") or "/usr/bin/google-chrome", args=["--no-sandbox"])
    c = b.new_context(viewport={"width": 1280, "height": 860})
    c.add_init_script("const real = Date.now.bind(Date); Date.now = () => real() + (window.__ahead || 0)")
    p = c.new_page()
    p.goto(APP)
    p.get_by_label("E-mail").fill("me@example.com")
    p.get_by_label("Password").fill("garden-pass-1")
    p.get_by_role("button", name="Sign in").click()
    settle(p)

    before_q, before_s = reads("questions"), reads("subjects")
    p.reload()
    settle(p)
    q, s = reads("questions") - before_q, reads("subjects") - before_s
    ok(s == 1, f"opening the app again reads the account once (subjects read {s} times)")
    one_pass = q
    ok(one_pass >= 1, f"including the question bank ({one_pass} pages)")

    def come_back(minutes):
        was = reads("questions"), reads("subjects")
        p.evaluate(f"window.__ahead = (window.__ahead || 0) + {minutes} * 60000; window.dispatchEvent(new Event('focus'))")
        p.wait_for_timeout(3000)
        settle(p)
        return reads("questions") - was[0], reads("subjects") - was[1]

    q, s = come_back(2)
    ok(s == 1 and q == 0, f"back after 2 minutes: other records are checked, the question bank is not (subjects {s}, questions {q})")
    q, s = come_back(16)
    ok(s == 1 and q == one_pass, f"back after a quarter of an hour: the question bank is checked too (subjects {s}, questions {q})")
    b.close()

print("ALL PASSED" if not fails else f"{len(fails)} FAILED")
sys.exit(1 if fails else 0)
