"""Browser check of reading book questions in the owner's own PDFs (local build at :4173). Needs the PDFs: set BOOKS_DIR
(default /mnt/user-data/uploads). Links Silberschatz (text), Forouzan (JBIG2 scan) and Lathi (fax scan), checks the
wrong edition is refused, the page is drawn with the question outlined, links survive a reload, and removal."""
import glob, os, re
from playwright.sync_api import sync_playwright

B = "http://localhost:4173/"
BOOKS = os.environ.get("BOOKS_DIR", "/mnt/user-data/uploads")
HERE = os.path.dirname(os.path.abspath(__file__))
SHOTS = os.path.join(HERE, "shots") + "/"
os.makedirs(SHOTS, exist_ok=True)
fails, errs = [], []


def ok(c, m):
    print(f"{'ok  ' if c else 'FAIL'} {m}")
    if not c:
        fails.append(m)


def book(name):
    return [f for f in glob.glob(f"{BOOKS}/*.pdf") if f.endswith(name)][0]


def att(p, tag):
    p.on("pageerror", lambda e: errs.append(f"{tag} pageerror: {e}"))
    p.on("console", lambda m: m.type == "error" and "ERR_TUNNEL" not in m.text and errs.append(f"{tag}: {m.text}"))


def drawn(p):
    """Share of inked (non-white) pixels on the drawn page (0 = blank)."""
    return p.evaluate("""() => { const c = document.querySelector('main canvas'); if (!c || !c.width) return 0
      const s = document.createElement('canvas'); s.width = 200; s.height = Math.round(200 * c.height / c.width)
      const x = s.getContext('2d'); x.drawImage(c, 0, 0, s.width, s.height); const d = x.getImageData(0, 0, s.width, s.height).data
      let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] < 600) n++; return n / (d.length / 4) }""")


def wait_page(p, n, timeout=60000):
    p.get_by_text(re.compile(rf"^Page {n} of \d+")).first.wait_for(timeout=timeout)
    p.wait_for_function("() => !document.body.innerText.includes('Opening page')", timeout=timeout)
    p.wait_for_timeout(400)


def choose(p, button, path):
    with p.expect_file_chooser() as fc:
        p.get_by_role("button", name=button).first.click()
    fc.value.set_files(path)


with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1366, "height": 900})
    p = ctx.new_page()
    att(p, "desk")
    p.goto(B + "#/questions?view=list")
    p.get_by_text("7,443 questions", exact=True).wait_for(timeout=20000)

    # Silberschatz 10e, Exercise 5.13: not linked yet.
    p.goto(B + "#/questions/bk-os-S-5.13")
    p.get_by_role("button", name="Choose your Silberschatz 10e PDF").wait_for(timeout=10000)
    ok(True, "an unlinked book offers to choose its PDF")
    choose(p, "Choose your Silberschatz 10e PDF", book("Abraham_Silberschatz-Operating_System_Concepts_9th_2012_12.pdf"))
    p.get_by_role("alert").filter(has_text="That PDF has").wait_for(timeout=60000)
    ok("questions were mapped to your Silberschatz 10e file (1273 pages)" in p.get_by_role("alert").filter(has_text="That PDF has").inner_text(), "the 9th edition is refused: page numbers would not match")
    choose(p, "Choose your Silberschatz 10e PDF", book("operating-system-concepts-10th-edition-by-abraham-silberschatz-and-peter-baer-galvin.pdf"))
    wait_page(p, 317)
    ok(p.get_by_text("Page 317 of 1273").is_visible(), "the right file is linked; page 317 is shown")
    d = drawn(p)
    ok(d > 0.01, f"the page is drawn ({d:.3f} dark)")
    outline = p.locator("main div.border-accent-500")
    ok(outline.count() == 1 and outline.is_visible(), "the question is outlined")
    box = outline.bounding_box(); sc = p.locator("main div[aria-label^='Silberschatz 10e, page']").bounding_box()
    ok(box and sc and box["y"] >= sc["y"] - 2 and box["y"] < sc["y"] + sc["height"], "and scrolled into view")
    p.screenshot(path=SHOTS + "p01-silberschatz.png")
    # Next question: the page follows the question, outlined.
    nav = p.get_by_role("navigation", name="Questions in this book")
    nav.get_by_role("button", name="Next", exact=True).click()
    p.wait_for_url(re.compile(r".*/questions/(?!bk-os-S-5\.13$).+"), timeout=10000)
    p.wait_for_timeout(800); p.wait_for_function("() => !document.body.innerText.includes('Opening page')", timeout=60000); p.wait_for_timeout(400)
    nxt = p.url.rsplit("/", 1)[-1]
    ok(nxt != "bk-os-S-5.13" and p.locator("main div.border-accent-500").count() == 1 and re.search(r"Page \d+ of 1273", p.locator("main").inner_text()) is not None, f"Next question opens {nxt} with its page drawn and the question outlined")
    p.screenshot(path=SHOTS + "p01b-next-question.png")
    nav.get_by_role("button", name="Previous").click()
    wait_page(p, 317)
    ok(p.url.endswith("bk-os-S-5.13") and p.get_by_text("Page 317 of 1273").is_visible(), "Previous comes back to page 317")
    p.get_by_label("Go to page (1 to 1273)").fill("400"); p.get_by_role("button", name="Go", exact=True).click()
    wait_page(p, 400)
    ok(p.get_by_text("Page 400 of 1273").is_visible() and p.get_by_role("button", name="Back to the question").count() == 1, "Go to page opens any page, with a way back to the question")
    p.get_by_role("button", name="Back to the question").click()
    wait_page(p, 317)
    p.get_by_role("button", name="Next page").click()
    wait_page(p, 318)
    ok(p.get_by_text("(the question starts on page 317)").is_visible() and p.locator("main div.border-accent-500").count() == 0, "next page: no outline, a note where it starts")
    p.get_by_role("button", name="Back to the question").click()
    wait_page(p, 317)
    ok(p.locator("main div.border-accent-500").count() == 1, "back to the question")

    # Another Silberschatz question opens at its page without asking again; a reload keeps the link.
    p.goto(B + "#/questions/bk-os-S-1.1")
    wait_page(p, 76)
    ok(drawn(p) > 0.01 and p.locator("main div.border-accent-500").count() == 1, "Practice exercise 1.1: page 76, outlined, no new file needed")
    p.reload()
    wait_page(p, 76)
    ok(True, "after a reload the PDF is still linked")
    p.screenshot(path=SHOTS + "p02-practice-1-1.png")

    # Forouzan (JBIG2 scan), linked from the books dialog.
    p.goto(B + "#/questions?view=list")
    p.get_by_role("button", name="From your books").click()
    row = p.locator("dialog[open] li", has_text="Forouzan 4e")
    with p.expect_file_chooser() as fc:
        row.get_by_role("button", name="Link your PDF to read the questions here").click()
    fc.value.set_files(book("Data_Communications_and_Networking_By_Behrouz_A.Forouzan.pdf"))
    row.get_by_text("PDF on this device").wait_for(timeout=60000)
    ok(True, "Forouzan linked from the dialog")
    p.keyboard.press("Escape")
    p.goto(B + "#/questions/bk-cn-F-10.7")
    wait_page(p, 340)
    d = drawn(p)
    ok(d > 0.01, f"Forouzan scan page 340 drawn ({d:.3f} dark)")
    p.screenshot(path=SHOTS + "p03-forouzan.png")

    # Lathi (fax-compressed scan, no text layer: the box comes from OCR).
    p.goto(B + "#/questions/bk-adc-L-3.7-6")
    choose(p, "Choose your Lathi 3e PDF", book("modern-digital-analog-communication-system-b_p-lathi-3e.pdf"))
    wait_page(p, 165)
    d = drawn(p)
    ok(d > 0.01 and p.locator("main div.border-accent-500").count() == 1, f"Lathi scan page 165 drawn ({d:.3f}) and outlined")
    p.screenshot(path=SHOTS + "p04-lathi.png")

    # Remove: the choice comes back.
    p.get_by_role("button", name="Remove the PDF from this device").click()
    p.get_by_role("button", name="Choose your Lathi 3e PDF").wait_for(timeout=10000)
    ok(True, "removing the PDF brings back the choice")
    ctx.close()

    # Phone.
    ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2)
    p = ctx.new_page()
    att(p, "phone")
    p.goto(B + "#/questions?view=list")
    p.get_by_text("7,443 questions", exact=True).wait_for(timeout=20000)
    p.goto(B + "#/questions/bk-os-S-5.13")
    choose(p, "Choose your Silberschatz 10e PDF", book("operating-system-concepts-10th-edition-by-abraham-silberschatz-and-peter-baer-galvin.pdf"))
    wait_page(p, 317)
    w = p.evaluate("() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]")
    ok(w[0] <= w[1] and drawn(p) > 0.01, f"on a phone the page fits and is drawn {w}")
    p.screenshot(path=SHOTS + "p05-phone.png")
    ctx.close()
    b.close()

ok(not errs, f"no console errors {errs[:3]}")
print("\nALL PASSED" if not fails else f"\n{len(fails)} FAILED:\n" + "\n".join(fails))
raise SystemExit(1 if fails else 0)
