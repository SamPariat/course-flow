"""Browser check of the welcome page (local build at :4173): it opens at #/welcome outside the app shell with the headline and buttons
of the redesign, its menu and every link work, it shows no study data, it fits every width, and the first visit starts there."""
import os, re
from playwright.sync_api import sync_playwright

B = "http://localhost:4173/"
fails, errs = [], []


def ok(c, m):
    print(f"{'ok  ' if c else 'FAIL'} {m}")
    if not c:
        fails.append(m)


def att(p, tag):
    p.on("pageerror", lambda e: errs.append(f"{tag} pageerror: {e}"))
    p.on("console", lambda m: m.type == "error" and "youtube" not in m.text.lower() and "Failed to load resource" not in m.text and errs.append(f"{tag}: {m.text}"))


with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    p = b.new_context(viewport={"width": 1440, "height": 900}).new_page()
    att(p, "desk")
    p.goto(B + "#/welcome"); p.wait_for_timeout(2000)
    head = " ".join(p.get_by_role("heading", level=1).inner_text().split())
    ok(head == "Your Study Journey, Now in Flow.", f"the welcome page opens with its headline ({head!r})")
    ok(p.get_by_text("Plan. Learn. Track. Achieve.", exact=True).is_visible(), "the tagline is above it")
    ok(p.get_by_role("navigation", name="Sections", exact=True).count() == 0, "it has no app menu (its own layout)")
    menu = p.get_by_role("navigation", name="Page sections")
    ok(menu.get_by_role("button").all_inner_texts() == ["Home", "Features", "How it works", "About"], f"the menu is Home, Features, How it works, About ({menu.get_by_role('button').all_inner_texts()})")
    ok(p.get_by_role("link", name="Sign In").count() == 0, "no Sign In when this build has no accounts")
    ok(p.get_by_role("link", name="Get Started").count() >= 1 and p.get_by_role("link", name="Start Your Journey").is_visible(), "Get Started and Start Your Journey are there")
    ok(p.get_by_text("Watch Demo").count() == 0 and p.get_by_text("Premium").count() == 0 and p.get_by_text("Contact").count() == 0, "nothing that does not work: no demo, premium or contact")
    ok(p.locator("main").get_by_text("Operating Systems", exact=True).count() == 0, "no list of the owner's subjects")
    ok(p.locator("img:not([alt])").count() == 0 and p.locator("img[alt]:not([alt=''])").count() >= 4, "the previews have descriptions for screen readers")
    ok(p.evaluate("() => [...document.querySelectorAll('img')].slice(0,1).every(i => i.complete && i.naturalWidth > 0)"), "the desk picture loads")
    for name, title in (("How it works", "How it works"), ("Features", "What you can do"), ("About", "Bring structure to your learning.")):
        menu.get_by_role("button", name=name).click(); p.wait_for_timeout(1100)
        h = p.get_by_role("heading", level=2, name=title)
        ok(h.count() == 1 and h.bounding_box() is not None and 0 <= h.bounding_box()["y"] < 500, f"the menu's {name} scrolls to its section")
    ok(menu.get_by_role("button", name="About").get_attribute("aria-current") == "true", "the menu marks where you are")
    menu.get_by_role("button", name="Home").click(); p.wait_for_timeout(1100)
    p.get_by_role("button", name="See how it works").click(); p.wait_for_timeout(1100)
    ok(p.get_by_role("heading", level=2, name="How it works").bounding_box()["y"] < 500, "See how it works scrolls down")
    ok(p.get_by_role("contentinfo").get_by_role("button").count() >= 3, "the footer's section links are there")

    cards = p.locator("#features li")
    ok(cards.locator("svg[data-icon]").count() == 4 and p.locator("#features .rounded-full").count() == 0, "the four cards use the site's solid icons, with no rings")
    ok(p.get_by_role("img", name=re.compile("Course Classroom")).count() == 1, "there is a picture of the new Classroom")
    shots = p.locator("figure img")
    for i in range(shots.count()):
        shots.nth(i).scroll_into_view_if_needed(); p.wait_for_timeout(250)
    ok(shots.count() == 5 and shots.evaluate_all("els => els.every(i => i.complete && i.naturalWidth > 0)"), f"all five pictures of the app load ({shots.count()})")
    words = p.locator("main").inner_text()
    ok(all(w in words for w in ("up to 4x", "timer", "tick")) and "Reading" not in words, "the wording speaks of the faster speeds, the timer and your ticks")

    for title, address in (("Plan your days", "#/course-planner"), ("Watch your lectures", "#/classroom"), ("See real progress", "#/subjects"), ("Time your study", "#/analytics")):
        p.goto(B + "#/welcome"); p.wait_for_timeout(700)
        p.get_by_role("link", name=title, exact=True).click(); p.wait_for_timeout(1500)
        ok(p.url.endswith(address) and p.get_by_text("This page does not exist").count() == 0 and p.get_by_role("navigation", name="Sections", exact=True).is_visible(), f"the {title} card opens {address}")
    # Once you have been inside, its buttons take you back to your study.
    for label in ("Continue studying", "Open"):
        p.goto(B + "#/welcome"); p.wait_for_timeout(700)
        p.get_by_role("link", name=label).first.click(); p.wait_for_timeout(1200)
        ok(p.url.endswith("#/"), f"{label} goes to the dashboard")

    # Every control in the app's top bar still shows a word, at wide, middle and narrow widths.
    for w in (1500, 1100, 700):
        p.set_viewport_size({"width": w, "height": 800}); p.wait_for_timeout(500)
        bar = p.locator("header").first
        bad = []
        for a in bar.locator("a, button").all():
            if not a.is_visible():
                continue
            if not a.inner_text().strip() and a.get_attribute("aria-label") not in (None, "CourseFlow, home"):
                bad.append(a.get_attribute("aria-label"))
        ok(not bad, f"top bar at {w}px: every control shows a name{'; without: ' + ', '.join(map(str, bad)) if bad else ''}")
        ok(p.evaluate("() => document.documentElement.scrollWidth - innerWidth") <= 0, f"top bar at {w}px: nothing overflows sideways")


    # A person (not an automated browser) sees the welcome page first, once per page load.
    def person():
        c = b.new_context(viewport={"width": 1440, "height": 900})
        c.add_init_script("Object.defineProperty(navigator,'webdriver',{get:()=>false})")
        return c.new_page()
    h = person(); h.goto(B); h.wait_for_timeout(1800)
    ok(h.url.endswith("#/welcome"), "opening the app lands on the welcome page first")
    h.get_by_role("link", name="Start Your Journey").first.click(); h.wait_for_timeout(1200)
    ok(h.url.endswith("#/"), "Start Your Journey enters the app")
    h.get_by_role("link", name="Course Planner").first.click(); h.wait_for_timeout(600)
    h.get_by_role("link", name="Dashboard").first.click(); h.wait_for_timeout(600)
    ok(h.url.endswith("#/"), "going back to the dashboard does not show the welcome page again")
    h.reload(); h.wait_for_timeout(1500)
    ok(h.url.endswith("#/") and h.get_by_role("navigation", name="Sections", exact=True).is_visible(), "reloading the tab you are working in stays there")
    h2 = h.context.new_page(); h2.goto(B); h2.wait_for_timeout(1800)
    ok(h2.url.endswith("#/welcome"), "opening the site again starts at the homepage, every time")
    h3 = h.context.new_page(); h3.goto(B + "#/subjects"); h3.wait_for_timeout(1800)
    ok(h3.url.endswith("#/subjects"), "a link to a page inside opens that page")
    d = person(); d.goto(B + "#/welcome"); d.wait_for_timeout(1200)
    d.get_by_role("link", name="Start Your Journey").first.click(); d.wait_for_timeout(1200)
    ok(d.url.endswith("#/"), "welcome opened first by address still enters the app")

    for w, h_ in ((360, 800), (390, 844), (430, 932), (768, 1024), (1024, 768), (1280, 800), (1920, 1080)):
        m = b.new_context(viewport={"width": w, "height": h_}).new_page()
        att(m, f"w{w}")
        m.goto(B + "#/welcome"); m.wait_for_timeout(1500)
        ok(m.evaluate("() => document.documentElement.scrollWidth - innerWidth") <= 0, f"the welcome page fits {w}px")
        if w == 390:
            src = m.evaluate("() => document.querySelector('img').currentSrc")
            ok("desk-small" in src, "a phone gets the smaller desk picture")
            m.get_by_role("button", name="Menu").click(); m.wait_for_timeout(300)
            m.get_by_role("navigation", name="Page sections").get_by_role("button", name="About").click(); m.wait_for_timeout(1100)
            ok(m.get_by_role("heading", level=2, name="Bring structure to your learning.").bounding_box()["y"] < 500, "the phone menu scrolls to a section")
            ok(m.get_by_role("navigation", name="Page sections").count() == 0, "and closes itself")
        m.context.close()
    b.close()

print("\nconsole errors:", errs or "none")
print("FAILED:\n" + "\n".join(fails) if fails or errs else "ALL PASSED")
raise SystemExit(1 if fails or errs else 0)
