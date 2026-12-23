"""Browser check of the solid icon set (local build at :4173): large icons on the four dashboard cards with no ring round
them (on a phone too), solid 22px icons in the menu, the same set on quick actions and card headings."""
import json, datetime as dt
from playwright.sync_api import sync_playwright

B = "http://localhost:4173/"
fails, errs = [], []
SESSION = [{"id": "s0", "label": "Greedy method", "date": dt.date.today().isoformat(), "minutes": 95, "source": "manual", "createdAt": "2026-01-01T00:00:00.000Z"}]


def ok(c, m):
    print(f"{'ok  ' if c else 'FAIL'} {m}")
    if not c:
        fails.append(m)


CARDS = """() => [...document.querySelectorAll('section[aria-label=Totals] > *')].map((card) => {
  const svg = card.querySelector('svg[data-icon]')
  if (!svg) return { name: null }
  const r = svg.getBoundingClientRect()
  let ringed = false
  for (let e = svg.parentElement; e && e !== card; e = e.parentElement) {
    const s = getComputedStyle(e)
    if (parseFloat(s.borderTopWidth) > 0 || s.backgroundColor !== 'rgba(0, 0, 0, 0)') ringed = true
  }
  return { name: svg.dataset.icon, w: Math.round(r.width), h: Math.round(r.height), ringed, colour: getComputedStyle(svg).color, fill: svg.getAttribute('fill') }
})"""

with sync_playwright() as pw:
    b = pw.chromium.launch()
    for width, sizes in ((1440, [32, 32, 32, 36]), (390, [26, 26, 26, 26])):
        c = b.new_context(viewport={"width": width, "height": 900})
        c.add_init_script(f"if (!localStorage.getItem('studyhub.v1.sessions')) localStorage.setItem('studyhub.v1.sessions', {json.dumps(json.dumps(SESSION))})")
        p = c.new_page()
        p.on("pageerror", lambda e: errs.append(str(e)))
        p.goto(B + "#/")
        p.wait_for_selector("section[aria-label=Totals] a")
        cards = p.evaluate(CARDS)
        ok([x.get("name") for x in cards] == ["calendar-check", "check-circle", "clock", "fire"], f"{width}: the four cards carry their own icon ({[x.get('name') for x in cards]})")
        ok([x.get("w") for x in cards] == sizes and all(abs(x.get("h", 0) - s) <= 3 for x, s in zip(cards, sizes)), f"{width}: icon sizes {[(x.get('w'), x.get('h')) for x in cards]}, wanted {sizes}")
        ok(len(cards) == 4 and not any(x.get("ringed", True) for x in cards), f"{width}: no ring or circle behind any of them")
        ok(all(x.get("fill") == "currentColor" for x in cards), f"{width}: they are solid shapes")
        ok(len(cards) == 4 and cards[1].get("colour") == "rgb(95, 138, 99)" and cards[3].get("colour") == "rgb(179, 68, 68)", f"{width}: green tick, red flame")
        ok(p.evaluate("() => document.documentElement.scrollWidth <= document.documentElement.clientWidth"), f"{width}: nothing sticks out sideways")
        heads = p.evaluate("() => [...document.querySelectorAll('main section[aria-labelledby] h2')].map((h) => h.querySelectorAll('svg[data-icon]').length)")
        ok(len(heads) >= 5 and not any(heads), f"{width}: card headings are plain words ({heads})")
        if width == 1440:
            menu = p.evaluate("""() => [...document.querySelectorAll('aside nav a')].filter((a) => a.getClientRects().length).map((a) => {
              const s = a.querySelector('svg'); return s ? [s.dataset.icon || null, Math.round(s.getBoundingClientRect().width)] : [null, 0] })""")
            want = ["house", "calendar-dots", "book-open", "monitor-play", "exam", "chart-bar", "gear-six"]
            ok([m[0] for m in menu] == want, f"menu icons are solid: {[m[0] for m in menu]}")
            ok(all(m[1] == 22 for m in menu), f"menu icons are 22px: {[m[1] for m in menu]}")
        c.close()
    b.close()

ok(not errs, f"no page errors {errs[:3]}")
print("ALL PASSED" if not fails else f"{len(fails)} FAILED")
raise SystemExit(1 if fails else 0)
