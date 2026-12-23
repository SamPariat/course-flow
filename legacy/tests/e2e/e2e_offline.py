"""The built site can be installed, and after one visit it opens and works with no connection.

Run against a preview build:  APP_URL=http://localhost:4173/ python3 tests/e2e/e2e_offline.py
"""
import json
import os
import sys

from playwright.sync_api import sync_playwright

B = os.environ.get("APP_URL", "http://localhost:4173/")
fails = []


def ok(cond, name):
    print(("ok   " if cond else "FAIL ") + name)
    if not cond:
        fails.append(name)


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = browser.new_context(viewport={"width": 1366, "height": 900})
    p = ctx.new_page()
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)[:200]))
    p.goto(B)
    p.locator("main").wait_for(timeout=60000)

    cdp = ctx.new_cdp_session(p)
    manifest = cdp.send("Page.getAppManifest")
    data = json.loads(manifest.get("data") or "{}")
    ok(data.get("name") == "CourseFlow" and data.get("display") == "standalone" and not manifest.get("errors"), f"has a valid app manifest {manifest.get('errors')}")
    ok({i.get("sizes") for i in data.get("icons", [])} >= {"192x192", "512x512"}, "with the two icon sizes phones ask for")

    ready = p.evaluate("Promise.race([navigator.serviceWorker.ready.then(() => true), new Promise(r => setTimeout(() => r(false), 45000))])")
    ok(ready, "the offline worker installs")
    if ready:
        bad = [e for e in cdp.send("Page.getInstallabilityErrors").get("installabilityErrors", []) if e.get("errorId") != "in-incognito"]
        ok(not bad, f"Chrome can install it {bad}")

        ctx.set_offline(True)
        for route, expect in [("", "Dashboard"), ("#/settings", "Settings"), ("#/course-planner", None), ("#/analytics", None), ("#/questions", None), ("#/classroom", None)]:
            p.goto(B + route)
            p.reload()
            try:
                p.locator("main h1, main h2, [data-testid=setup-wizard]").first.wait_for(timeout=30000)
                text = p.locator("main").first.inner_text()
                ok(len(text) > 40 and "went wrong" not in text and "Failed to fetch" not in text, f"offline: {route or 'home'} opens")
            except Exception as e:
                ok(False, f"offline: {route or 'home'} opens ({str(e)[:80]})")

        # only this site's own files are kept: nothing from other services
        urls = p.evaluate("caches.keys().then(ks => Promise.all(ks.map(k => caches.open(k).then(c => c.keys())))).then(a => a.flat().map(r => r.url))")
        ok(urls and all(u.startswith(B) for u in urls), f"only this site's files are cached ({len(urls)})")
        ok(not any(u.endswith(('.ttf',)) for u in urls), "no unused font formats are downloaded")
        ctx.set_offline(False)

    ok(not errors, f"no page errors {errors[:2]}")
    browser.close()

print("ALL PASSED" if not fails else f"{len(fails)} FAILED")
sys.exit(1 if fails else 0)
