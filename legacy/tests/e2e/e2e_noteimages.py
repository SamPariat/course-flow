"""Your own text (notes, questions, topic pages) never fetches anything from another site until you ask for it.

Run against a preview build:  APP_URL=http://localhost:4173/ python3 tests/e2e/e2e_noteimages.py
"""
import base64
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


PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==")
T = "https://tracker.example"
NOTE = "\n\n".join([
    f"![diagram one]({T}/md.png)",
    f'<img src="//tracker.example/protocol.png" alt="two">',
    f'<img src="x.png" srcset="{T}/srcset.png 2x">',
    f'<div style="background-image:url({T}/style.png);height:20px">styled</div>',
    f'<div style="background:u\\72l({T}/escaped.png);height:20px">escaped</div>',
    f'<table background="{T}/table.png"><tr><td background="{T}/cell.png">cell</td></tr></table>',
    f'<video src="{T}/video.mp4" poster="{T}/poster.png" autoplay></video>',
    f'<picture><source srcset="{T}/source.png"><img src="y.png"></picture>',
    f'<svg width="20" height="20"><image href="{T}/svg.png" width="20" height="20"/></svg>',
    f'<audio src="{T}/audio.mp3" autoplay></audio>',
    "![own](data:image/png;base64," + base64.b64encode(PNG).decode() + ")",
])

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = browser.new_context(viewport={"width": 1280, "height": 860})
    hits = []

    def serve(route):
        hits.append(route.request.url.split("/")[-1])
        route.fulfill(status=200, content_type="image/png", body=PNG)

    ctx.route("**://tracker.example/**", serve)
    p = ctx.new_page()
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)[:200]))
    p.goto(B)
    p.wait_for_timeout(2500)
    p.evaluate("""([text]) => { const now = new Date().toISOString()
      localStorage.setItem('studyhub.v1.questions', JSON.stringify([{ id: 'pics', subjectId: 'os', type: 'long', statement: text, createdAt: now, updatedAt: now }])) }""", [NOTE])
    p.goto(B + "#/questions/pics")
    p.reload()
    p.locator("main .md").first.wait_for(timeout=60000)
    notes = p.locator("main .md").first
    p.wait_for_timeout(2000)
    ok(hits == [], f"nothing is fetched from another site when the note is shown {hits}")
    show = notes.locator("[data-remote-img]")
    ok(show.count() >= 2 and "tracker.example" in show.first.inner_text(), f"each outside picture says where it would come from ({show.count()})")
    ok(notes.locator("img[src^='data:']").count() == 1, "a picture pasted into the note itself still shows")
    ok("styled" in notes.inner_text() and "cell" in notes.inner_text(), "the text around them is kept")
    show.first.focus()
    p.keyboard.press("Enter")
    p.wait_for_timeout(1500)
    ok(hits == ["md.png"], f"asking for one loads that one only {hits}")
    show.first.click()
    p.wait_for_timeout(1500)
    ok(hits == ["md.png", "protocol.png"], f"and by clicking {hits}")
    ok(not errors, f"no page errors {errors[:2]}")
    browser.close()

print("ALL PASSED" if not fails else f"{len(fails)} FAILED")
sys.exit(1 if fails else 0)
