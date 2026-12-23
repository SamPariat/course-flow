"""Animations (local build at :4173): the three levels, the homepage's opening, marks that slide, ticks, bars, windows, a card that
grows into its page, the end of the day's list, and how smoothly it all runs."""
import json, os, re
from playwright.sync_api import sync_playwright

B = "http://localhost:4173/"
fails, errs = [], []


def ok(c, m):
    print(f"{'ok  ' if c else 'FAIL'} {m}")
    if not c:
        fails.append(m)


# What is moving now, by name; and whatever text someone could not read (hidden by an animation that has not run).
MOVING = "() => document.getAnimations().filter((a) => a.playState === 'running').map((a) => a.animationName || a.transitionProperty || 'burst')"
HIDDEN = """() => [...document.querySelectorAll('main *')].filter((e) => { const r = e.getBoundingClientRect(); if (!r.width || !e.childNodes.length) return false
  if (![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) return false
  if (e.closest('.sr-only,[aria-hidden=true],[class*=opacity-0]')) return false
  for (let x = e; x; x = x.parentElement) if (+getComputedStyle(x).opacity < 0.2) return true
  return false }).map((e) => e.textContent.trim().slice(0, 30))"""
LEVEL = "() => document.documentElement.dataset.motion"
S = lambda p, k: json.loads(p.evaluate("k => localStorage.getItem('studyhub.v1.' + k)", k) or "null")
FRAMES = """(ms) => new Promise((done) => { const t = []; const go = (n) => { t.push(n); if (n - t[0] < ms) requestAnimationFrame(go); else { const d = t.slice(1).map((x, i) => x - t[i]).sort((a, b) => a - b); done({ fps: 1000 * d.length / (t.at(-1) - t[0]), p95: d[Math.floor(d.length * 0.95)], worst: d.at(-1) }) } }; requestAnimationFrame(go) })"""

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])

    def page(**kw):
        p = b.new_context(**{"viewport": {"width": 1366, "height": 860}, **kw}).new_page()
        p.on("pageerror", lambda e: errs.append(str(e)))
        return p

    # --- the homepage's opening
    p = page()
    p.add_init_script("window.jumps = 0; new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.jumps += e.value }).observe({ type: 'layout-shift', buffered: true })")
    p.goto(B + "#/welcome"); p.get_by_role("link", name="Start Your Journey").wait_for()
    on = set(p.evaluate(MOVING))
    ok(p.evaluate(LEVEL) == "full" and {"lamp-dark", "lamp-bulb", "lit", "write-window"} <= on, f"the lamp and the headline play when the homepage opens")
    start = p.get_by_role("link", name="Start Your Journey")
    ok(start.evaluate("(e) => { const r = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) }"), "its button can be pressed while they play")
    p.wait_for_timeout(3600)
    ok(p.evaluate("() => window.jumps") < 0.02, f"the page does not jump ({p.evaluate('() => window.jumps'):.4f})")
    ok(not p.evaluate(HIDDEN), "and everything on screen can be read afterwards")
    hero = p.locator("main section").first
    was = hero.locator(".hero-depth").evaluate("(e) => getComputedStyle(e).transform")
    p.mouse.move(300, 300); p.wait_for_timeout(100); p.mouse.move(1200, 500); p.wait_for_timeout(900)
    ok(hero.locator(".hero-depth").evaluate("(e) => getComputedStyle(e).transform") != was, "the desk moves in depth with the pointer")
    letters = p.evaluate("() => document.querySelector('header svg path').getAttribute('d').length")
    ok(letters > 500, "the logo keeps its own letters")
    smooth = p.evaluate(FRAMES, 2500)
    ok(smooth["fps"] >= 45, f"the homepage at rest runs at {smooth['fps']:.0f} frames a second (slowest 5%: {smooth['p95']:.0f} ms)")
    h = p.evaluate("() => document.documentElement.scrollHeight")
    p.evaluate("() => { const t0 = performance.now(), h = document.documentElement.scrollHeight - innerHeight; const go = (n) => { scrollTo({ top: h * Math.min(1, (n - t0) / 4000), behavior: 'instant' }); if (n - t0 < 4000) requestAnimationFrame(go) }; requestAnimationFrame(go) }")
    smooth = p.evaluate(FRAMES, 4000)
    ok(smooth["fps"] >= 40, f"scrolling through all of it runs at {smooth['fps']:.0f} (slowest 5%: {smooth['p95']:.0f} ms)")
    for y in range(0, h, 500):
        p.evaluate("(y) => scrollTo({ top: y, behavior: 'instant' })", y); p.wait_for_timeout(450)
    p.evaluate("() => scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' })"); p.wait_for_timeout(900)
    ok(not p.evaluate(HIDDEN), "after scrolling to the end nothing on it is left hidden")

    # --- inside: marks slide, bars and numbers settle on the right value
    p.goto(B + "#/course-planner"); p.get_by_test_id("setup-wizard").wait_for(timeout=60000)
    p.get_by_test_id("setup-wizard").get_by_role("button", name="Use the example plan").click(); p.wait_for_timeout(2500)
    nav = p.get_by_role("navigation", name="Sections", exact=True)
    mark = nav.locator("[data-glide]")
    y0 = mark.bounding_box()["y"]
    nav.get_by_role("link", name="Settings").click()
    mid = [mark.bounding_box()["y"] for _ in range(6) if not p.wait_for_timeout(45)]
    p.wait_for_timeout(700)
    box, item = mark.bounding_box(), nav.locator("[aria-current=page]").bounding_box()
    ok(any(y0 + 4 < y < item["y"] - 4 for y in mid), "the menu's highlight slides to the new page")
    ok(all(abs(box[k] - item[k]) < 1 for k in ("x", "y", "width", "height")), "and lands exactly on it")
    p.goto(B + "#/"); p.wait_for_timeout(3500)
    bars = p.evaluate("() => [...document.querySelectorAll('[role=progressbar]')].map((b) => { const o = b.getBoundingClientRect(), i = b.firstChild.getBoundingClientRect(); return [+b.getAttribute('aria-valuenow'), Math.round((i.right - o.left) / o.width * 100)] })")
    ok(len(bars) >= 4 and all(abs(a - v) <= 1 for a, v in bars), f"progress bars end at their value ({bars[:4]})")
    for w in (390, 800):
        p.set_viewport_size({"width": w, "height": 860}); p.wait_for_timeout(700)
        n = p.get_by_role("navigation", name="Sections", exact=True)
        a, c = n.locator("[data-glide]").bounding_box(), n.locator("[data-on]").bounding_box()
        ok(abs(a["x"] - c["x"]) < 1 and abs(a["y"] - c["y"]) < 1, f"at {w}px the highlight is on the current page too")
    p.set_viewport_size({"width": 1366, "height": 860})

    # --- a card grows into its page
    p.goto(B + "#/classroom"); p.wait_for_timeout(2500)
    p.evaluate("() => { const was = document.startViewTransition.bind(document); window.grown = 0; document.startViewTransition = (f) => { const t = was(f); t.ready.then(() => { window.grown = document.getAnimations().filter((a) => String(a.effect.pseudoElement).includes('group(stage)')).length; window.took = performance.now() }); return t } }")
    p.get_by_test_id("playlist-card").first.get_by_role("link").first.click(); p.wait_for_timeout(900)
    ok("r=plan" in p.url and p.evaluate("() => window.grown") >= 1, "a playlist card grows into its page")
    row = p.get_by_test_id("lecture-row").nth(1)
    row.get_by_role("link").first.click(); p.wait_for_timeout(1300)
    ok("v=" in p.url and p.evaluate("() => window.grown") >= 1 and p.get_by_role("heading", level=1).count() == 1, "a lecture grows into the player")
    p.go_back(); p.wait_for_timeout(1000)
    ok("at=" in p.url and p.get_by_test_id("lecture-row").count() > 3, "Back returns to your place in the list")
    ok(p.evaluate("() => [...document.querySelectorAll('*')].every((e) => !e.style.viewTransitionName)"), "nothing is left marked")

    # --- ticks and windows
    tick = p.get_by_test_id("lecture-row").nth(2).get_by_role("checkbox")
    tick.click(); names = p.evaluate(MOVING)
    ok("tick-draw" in names and "tick-ring" in names, "a tick is drawn")
    p.wait_for_timeout(900)
    ok(tick.is_checked() and tick.get_attribute("data-ticked") is None, "and stays ticked")
    p.reload(); p.wait_for_timeout(2500)
    ok("tick-draw" not in p.evaluate(MOVING), "ticks already there do not play again")
    p.keyboard.press("?"); p.wait_for_timeout(60)
    ok("spring-in" in p.evaluate(MOVING), "a window springs open")
    p.wait_for_timeout(500); p.keyboard.press("Escape"); p.wait_for_timeout(500)
    ok(p.locator("dialog[open]").count() == 0 and p.evaluate("() => [...document.querySelectorAll('dialog')].every((d) => !d.checkVisibility())"), "and is gone after it closes")

    # --- the last of today's list
    p.evaluate("() => { const was = Element.prototype.animate; window.sparks = 0; Element.prototype.animate = function (...a) { window.sparks++; return was.apply(this, a) } }")
    p.goto(B + "#/course-planner"); p.wait_for_timeout(3000)
    boxes = p.locator("main#main").get_by_role("checkbox")
    items = p.locator("main#main").get_by_role("checkbox", name=re.compile("Lectures? \\d"))
    n = items.count()
    for i in range(n - 1):
        items.nth(i).check(); p.wait_for_timeout(350)
    p.wait_for_timeout(800)
    ok(p.evaluate("() => window.sparks") == 0, "ticking the first of today's list is quiet")
    items.nth(n - 1).check(); p.wait_for_timeout(1500)
    ok(p.evaluate("() => window.sparks") > 30 and p.get_by_text("Today's list is finished").count() == 1, "ticking the last one lets the sparks rise and says so")
    p.wait_for_timeout(3500)
    ok(p.locator("[data-sparks]").count() == 0, "and they are cleared away")

    # --- Calm and Off
    p.goto(B + "#/settings"); p.wait_for_timeout(1200)
    p.get_by_role("radiogroup", name="Animations").get_by_role("radio", name="Calm").click(); p.wait_for_timeout(600)
    ok(p.evaluate(LEVEL) == "calm" and S(p, "prefs")["motion"] == "calm", "Calm is kept with your settings")
    p.goto(B + "#/welcome"); p.reload(); p.wait_for_timeout(300)
    ok(p.evaluate(LEVEL) == "calm" and not p.evaluate(MOVING) and not p.evaluate(HIDDEN), "on Calm the homepage is still and complete")
    p.goto(B + "#/settings"); p.wait_for_timeout(1200)
    p.get_by_role("radiogroup", name="Animations").get_by_role("radio", name="Off").click(); p.wait_for_timeout(300)
    still = []
    for r in ("welcome", "", "classroom", "course-planner", "subjects", "analytics", "settings"):
        p.goto(B + "#/" + r); p.wait_for_timeout(250)
        still += p.evaluate(MOVING)
        p.wait_for_timeout(1200)
        still += p.evaluate(MOVING) + p.evaluate(HIDDEN)
    ok(not still, f"on Off nothing moves on any page, and nothing is missing {still[:4]}")
    q = page(reduced_motion="reduce")
    q.goto(B + "#/welcome"); q.wait_for_timeout(500)
    ok(q.evaluate(LEVEL) == "off" and not q.evaluate(MOVING) and not q.evaluate(HIDDEN), "a device that asks for less motion starts on Off, with a complete homepage")
    q.goto(B + "#/settings"); q.wait_for_timeout(1200)
    q.get_by_role("radiogroup", name="Animations").get_by_role("radio", name="Full").click(); q.wait_for_timeout(300)
    ok(q.evaluate(LEVEL) == "full", "and you can still choose Full")
    b.close()
print("\npage errors:", errs or "none")
print("FAILED:\n" + "\n".join(fails) if fails or errs else "ALL PASSED")
raise SystemExit(1 if fails or errs else 0)
