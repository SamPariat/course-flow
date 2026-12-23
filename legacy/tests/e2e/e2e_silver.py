"""Browser check of the silver logo and the background pattern (local build at :4173): sidebar logo and tagline, silver app
icons, light beams on every app page and on the top bar, sidebar curves, waves on the welcome page, nothing in the pattern
clickable or read aloud, off in focus mode and for higher contrast, and no sideways scroll at eight widths."""
import io, os
from PIL import Image, ImageChops
from playwright.sync_api import sync_playwright

B = "http://localhost:4173/"
HERE = os.path.dirname(os.path.abspath(__file__))
SHOTS = os.path.join(HERE, "shots") + "/"
os.makedirs(SHOTS, exist_ok=True)
fails, errs = [], []
ROUTES = ["", "course-planner", "subjects", "subjects/daa", "topics", "classroom", "questions", "practice", "mock", "rescue",
          "analytics", "settings", "search", "planner", "nowhere"]
WIDTHS = [360, 390, 430, 768, 1024, 1280, 1440, 1920]
TAG = "plan. learn. track. achieve"


def ok(c, m):
    print(f"{'ok  ' if c else 'FAIL'} {m}")
    if not c:
        fails.append(m)


def go(p, route, wait=900):
    p.goto(B + "#/" + route)
    p.wait_for_timeout(wait)


def sideways(p):
    return p.evaluate("() => document.documentElement.scrollWidth - document.documentElement.clientWidth")


def box(p, css):
    return p.evaluate("(s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height] }", css)


def shown(p, css):
    return p.evaluate("(s) => [...document.querySelectorAll(s)].some((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden')", css)


def painted(p):
    """How much brighter the pattern makes the plainest pixels of the page, and nothing else: (most, how many pixels)."""
    a = Image.open(io.BytesIO(p.screenshot(animations="disabled", caret="hide"))).convert("RGB")
    s = p.add_style_tag(content="[data-backdrop='page'],[data-backdrop='bar']{visibility:hidden!important}")
    b = Image.open(io.BytesIO(p.screenshot(animations="disabled", caret="hide"))).convert("RGB")
    s.evaluate("(e) => e.remove()")
    diff = ImageChops.difference(a, b).convert("L")
    hist = diff.histogram()
    return max((i for i, n in enumerate(hist) if n), default=0), sum(hist[3:])


# Every piece of visible text that lies over an element of the pattern that text must not cross (the red waves).
OVER = """(css) => {
  const waves = [...document.querySelectorAll(css)].map((e) => e.getBoundingClientRect()).filter((r) => r.width && r.height)
  const out = [], walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  while (walk.nextNode()) {
    const t = walk.currentNode, el = t.parentElement
    if (!t.textContent.trim() || el.closest('.sr-only, [aria-hidden="true"]')) continue
    const range = document.createRange(); range.selectNodeContents(t)
    for (const r of range.getClientRects())
      if (r.width && waves.some((w) => r.left < w.right && r.right > w.left && r.top < w.bottom && r.bottom > w.top)) out.push(t.textContent.trim().slice(0, 40))
  }
  return out
}"""

with sync_playwright() as pw:
    br = pw.chromium.launch()

    def page(w, h=900):
        c = br.new_context(reduced_motion="reduce", viewport={"width": w, "height": h}, service_workers="block")
        p = c.new_page()
        p.on("pageerror", lambda e: errs.append(f"pageerror: {e}"))
        p.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and errs.append(m.text))
        return c, p

    # --- logo in the sidebar and top bar
    c, p = page(1440)
    go(p, "")
    logo = box(p, "aside a svg")
    ok(logo and abs(logo[2] - 150) <= 1, f"wide sidebar: the logo is 150px wide ({logo and round(logo[2])})")
    tag = p.locator("aside").get_by_text(TAG)
    ok(tag.count() == 1 and tag.is_visible() and tag.evaluate("e => getComputedStyle(e).fontSize") == "12px" and not tag.evaluate("e => !!e.closest('a')"),
       "wide sidebar: the tagline is real 12px text under the logo, outside the home link")
    ok(tag.count() == 1 and tag.evaluate("e => e.scrollWidth <= e.clientWidth"), "the tagline fits the sidebar")
    c.close()
    c, p = page(1280, 720)
    go(p, "")
    ok(p.locator("aside nav").evaluate("n => n.scrollHeight - n.clientHeight") <= 0, "1280x720: every sidebar item still fits without scrolling")
    c.close()
    c, p = page(1000)
    go(p, "")
    ok(abs(box(p, "aside a svg")[2] - 64) <= 1 and not p.locator("aside").get_by_text(TAG).is_visible(), "narrow sidebar: 64px logo, no tagline")
    c.close()
    c, p = page(390, 844)
    go(p, "")
    ok(abs(box(p, "header a svg")[2] - 56) <= 1, "phone top bar: the logo is 56px wide")
    c.close()

    # --- app icons
    c, p = page(400)
    for name, side in (("favicon.png", 64), ("apple-touch-icon.png", 180), ("icon-192.png", 192), ("icon-512.png", 512)):
        im = Image.open(io.BytesIO(p.request.get(B + name).body())).convert("RGB")
        light = [sum(px) // 3 for px in im.getdata() if sum(px) // 3 > 150]
        red = sum(1 for r, g, bl in im.getdata() if r > 150 and g < 110 and bl < 110)
        ok(im.size == (side, side) and im.getpixel((side // 2, 2)) == (9, 7, 7) and light and max(light) - min(light) > 25 and red > side * side * 0.03,
           f"{name}: {side}px, silver 'f' and red 'C' on the page colour (shades {min(light)} to {max(light)}, {red} red pixels)")
    c.close()

    # --- beams on the app pages
    c, p = page(1440)
    for route in ROUTES:
        go(p, route)
        most, many = painted(p) if p.locator("[data-backdrop='page']").count() else (0, 0)
        ok(4 <= most <= 10 and many > 5000, f"/{route or 'dashboard'}: beams show, faintly (brightest +{most}, {many} pixels)")
    go(p, "")
    info = p.evaluate("""() => [...document.querySelectorAll('[data-backdrop]')].map((e) => { const s = getComputedStyle(e)
        return { part: e.dataset.backdrop, hidden: e.getAttribute('aria-hidden'), events: s.pointerEvents, position: s.position, focusable: e.querySelectorAll('a,button,input,[tabindex]').length } })""")
    ok({i["part"] for i in info} == {"page", "bar", "arcs"} and all(i["hidden"] == "true" and i["events"] == "none" and not i["focusable"] for i in info),
       f"the pattern is hidden from screen readers and takes no clicks or focus ({info})")
    hit = p.evaluate("""() => { let n = 0; for (let x = 5; x < innerWidth; x += 40) for (let y = 5; y < innerHeight; y += 30) if (document.elementFromPoint(x, y)?.closest('[data-backdrop]')) n++; return n }""")
    ok(hit == 0, f"no point of the screen lands on the pattern ({hit})")
    bar = p.locator("header").first.evaluate("e => getComputedStyle(e).backgroundColor")
    ok(bar in ("rgb(9, 7, 7)",), f"the top bar stays solid ({bar})")
    a, b = box(p, "[data-backdrop='page'] svg"), box(p, "[data-backdrop='bar'] svg")
    ok(bool(a and b) and all(abs(x - y) <= 0.5 for x, y in zip(a, b)), f"the top bar's beams line up with the page's ({a} / {b})")
    p.mouse.wheel(0, 500)
    p.wait_for_timeout(300)
    ok(box(p, "[data-backdrop='page'] svg") == a, "the beams stay put while the page scrolls")
    ok(shown(p, "[data-backdrop='arcs']"), "curves in the wide sidebar")
    p.screenshot(path=SHOTS + "silver-dashboard.png")
    p.emulate_media(contrast="more")
    ok(not shown(p, "[data-backdrop]"), "no pattern when the device asks for more contrast")
    p.emulate_media(contrast="no-preference", media="print")
    ok(not shown(p, "[data-backdrop]"), "no pattern on paper")
    p.emulate_media(media="screen")
    go(p, "classroom?r=plan%3Aos_full&v=L1", 2000)
    p.get_by_role("button", name="Focus", exact=True).click()
    p.wait_for_timeout(400)
    ok(p.get_by_role("button", name="Exit focus").count() == 1 and p.locator("[data-backdrop]").count() == 0, "focus mode: no pattern")
    c.close()

    # --- every width
    for w in WIDTHS:
        c, p = page(w, 844 if w < 700 else 900)
        go(p, "")
        most, _ = painted(p) if p.locator("[data-backdrop='page']").count() else (0, 0)
        side = [sideways(p)]
        ok(4 <= most <= 10 and shown(p, "[data-backdrop='arcs']") == (w >= 640), f"{w}px: beams (+{most}), curves only beside a sidebar")
        go(p, "course-planner")
        side.append(sideways(p))
        go(p, "welcome", 1400)
        side.append(sideways(p))
        waves = box(p, "[data-waves='cards']")
        cards = box(p, "#features ul")
        ok(bool(waves and cards) and waves[2] >= w - 1 and waves[1] >= cards[1] + cards[3] - 1 and not p.evaluate(OVER, "[data-waves='cards']"),
           f"{w}px: waves across the page under the four cards, with no text over them")
        ok(shown(p, "[data-waves='foot']") and not p.evaluate(OVER, "[data-waves='foot']"), f"{w}px: the closing waves have no text over them")
        ok(max(side) <= 0, f"{w}px: no sideways scroll ({side})")
        if w in (390, 1440):
            p.screenshot(path=f"{SHOTS}silver-welcome-{w}.png", full_page=True)
        c.close()

    c, p = page(1440)
    go(p, "welcome", 1400)
    ok(p.locator("[data-backdrop]").count() == 0, "the welcome page has its own picture and waves, no beams")
    ok(shown(p, "[data-waves='cards'][aria-hidden='true']"), "the waves are not read aloud")
    c.close()
    br.close()

ok(not errs, f"no page errors ({errs[:3]})")
print("ALL PASSED" if not fails else f"{len(fails)} FAILED")
raise SystemExit(1 if fails else 0)
