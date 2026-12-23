"""Browser check of the questions from your books (local build at :4173): all 7,443 added once on first opening, the
bank with thousands of questions, removing and re-adding a book, a book question's page and attempt, practice, storage
footprint, and phone width."""
import os, re
from playwright.sync_api import sync_playwright

B = "http://localhost:4173/"
HERE = os.path.dirname(os.path.abspath(__file__))
SHOTS = os.path.join(HERE, "shots") + "/"
os.makedirs(SHOTS, exist_ok=True)
fails, errs = [], []


def ok(c, m):
    print(f"{'ok  ' if c else 'FAIL'} {m}")
    if not c:
        fails.append(m)


def att(p, tag):
    p.on("pageerror", lambda e: errs.append(f"{tag} pageerror: {e}"))
    p.on("console", lambda m: m.type == "error" and "ERR_TUNNEL" not in m.text and errs.append(f"{tag}: {m.text}"))


def S(p, k):
    p.wait_for_timeout(450)
    return p.evaluate(f"() => JSON.parse(localStorage.getItem('studyhub.v1.{k}') || 'null')")


def go(p, route, wait=900):
    p.goto(B + route)
    p.wait_for_timeout(wait)


def dlg(p):
    return p.locator("dialog[open]").last


def footer_count(p):
    t = dlg(p).get_by_role("button", name=re.compile(r"^Add [\d,]+ questions$")).inner_text()
    return int(re.sub(r"\D", "", t))


with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1366, "height": 900})
    p = ctx.new_page()
    att(p, "desk")

    # A new browser: the received syllabi are imported and every question in the books goes into the bank, once.
    go(p, "#/questions?view=list", 400)
    p.get_by_text("7,443 questions", exact=True).wait_for(timeout=15000)
    qs = S(p, "questions")
    ok(len(qs) == 7443, f"on first opening, the bank holds all {len(qs)} questions from the 15 books")
    ok(sum(1 for q in qs if q.get("unitId")) == 3825, "the 3,825 on syllabus sections are linked to their units")
    ok("book-questions-2026-12-11" in (S(p, "prefs") or {}).get("added", []), "the account is marked as having them")
    ok(all(q["type"] == "book" and "difficulty" not in q for q in qs), "all are book questions, not rated")
    rows = p.locator("main ul.card > li")
    ok(rows.count() == 100, f"the list shows one page of 100 ({rows.count()})")
    more = p.get_by_role("button", name=re.compile(r"Show 100 more"))
    ok(more.is_visible(), "with a button for more")
    more.click()
    p.wait_for_timeout(300)
    ok(rows.count() == 200, "the next 100 appear")
    p.screenshot(path=SHOTS + "b02-bank.png")
    kb = len(p.evaluate("() => localStorage.getItem('studyhub.v1.questions')")) / 1024
    used = p.evaluate("() => { let n = 0; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); n += k.length + localStorage.getItem(k).length } return n }") / 1024
    ok(kb < 2800, f"stored: {kb:.0f} K characters for the bank, {used:.0f} K for all app data")
    ok(not p.get_by_text("not being saved").count() and not p.get_by_text("Could not save").count(), "no storage warning")
    p.reload(); p.wait_for_timeout(1500)
    ok(len(S(p, "questions")) == 7443, "after a reload: still 7,443 (nothing added twice)")

    # The dialog: everything is in; take Stallings out, reload, put it back.
    p.get_by_role("button", name="From your books").click()
    dlg(p).get_by_text("Silberschatz 10e").wait_for(timeout=8000)
    ok(dlg(p).locator("li").count() == 15, "15 books listed")
    ok(dlg(p).get_by_text("no books shared yet").count() == 0, "no subject is left without books, SE included")
    ok("Nothing new selected" in dlg(p).inner_text(), "nothing new to add")
    li = dlg(p).locator("li", has_text="Stallings 6e")
    ok("388 already in your bank" in li.inner_text(), "Stallings: 388 already in the bank")
    p.screenshot(path=SHOTS + "b01-dialog.png")
    li.get_by_role("button", name="Remove").click()
    p.locator("dialog[open]").last.get_by_role("button", name="Remove").click()
    p.wait_for_timeout(700)
    ok(len(S(p, "questions")) == 7443 - 388, "Stallings removed")
    p.keyboard.press("Escape")
    p.reload(); p.wait_for_timeout(2000)
    ok(len(S(p, "questions")) == 7443 - 388, "after a reload it stays removed")
    p.get_by_role("button", name="From your books").click()
    dlg(p).get_by_text("Stallings 6e").wait_for(timeout=8000)
    ok(footer_count(p) == 388, "Stallings can be added back (388)")
    dlg(p).get_by_role("radiogroup", name="Stallings 6e: which questions").get_by_role("radio", name="Syllabus").click()
    ok(footer_count(p) == 314, "or only its 314 syllabus questions")
    dlg(p).get_by_role("radiogroup", name="Stallings 6e: which questions").get_by_role("radio", name="Whole book").click()
    dlg(p).get_by_role("button", name=re.compile(r"^Add [\d,]+ questions$")).click()
    p.wait_for_timeout(1200)
    ok(len(S(p, "questions")) == 7443, "all 7,443 again")

    # Filters: OS, Unit II; search.
    p.get_by_label("Subject", exact=True).select_option("os")
    p.wait_for_timeout(300)
    p.get_by_label("Unit", exact=True).select_option(label="Unit II")
    p.wait_for_timeout(300)
    cnt = p.locator("main p", has_text=re.compile(r"of 7,443 questions")).inner_text()
    ok(re.match(r"^\d[\d,]* of 7,443", cnt) is not None, f"OS Unit II filter: {cnt}")
    p.get_by_label("Search questions").fill("Silberschatz Exercise 5.13")
    p.wait_for_timeout(400)
    row = p.locator("main ul.card > li").first
    ok("Silberschatz 10e — Exercise 5.13 · §5.3 Scheduling Algorithms · PDF page 317" in row.inner_text(), f"search finds it: {row.inner_text()[:90]}")
    ok("Book question" in row.inner_text(), "badge: Book question")

    # Its page: where it is printed; attempt it.
    row.get_by_role("link").click()
    p.wait_for_timeout(900)
    body = p.locator("main").inner_text()
    ok("Printed in Operating System Concepts, 10th ed. (Silberschatz, Galvin, Gagne), on page 317 of your PDF." in body, "book, page")
    ok("Chapter 5: CPU Scheduling · §5.3 Scheduling Algorithms" in body, "chapter and section")
    ok("operating-system-concepts-10th-edition-by-abraham-silberschatz-and-peter-baer-galvin.pdf" in body, "file name")
    crumb = p.locator("main").locator("div").first.inner_text()
    ok("Silberschatz 10e" in crumb and "Chapter 5" in crumb, f"breadcrumb shows its book and chapter ('{crumb.strip()}')")
    ok(p.get_by_role("button", name="Reveal solution").count() == 0, "no empty 'Reveal solution' for a book question")
    p.screenshot(path=SHOTS + "b03-question.png")
    p.get_by_role("button", name="Got it").click()
    p.wait_for_timeout(500)
    at = [a for a in S(p, "attempts") if a["questionId"] == "bk-os-S-5.13"]
    ok(len(at) == 1 and at[0]["result"] == "correct", "attempt recorded")

    # Editing keeps it unrated unless a difficulty is chosen.
    p.get_by_role("button", name="Edit").click()
    dlg(p).get_by_role("radio", name="Not rated").wait_for()
    ok(dlg(p).get_by_role("radio", name="Not rated").get_attribute("aria-checked") == "true", "edit form shows Not rated")
    dlg(p).get_by_role("button", name="Save changes").click()
    p.wait_for_timeout(500)
    q513 = next(q for q in S(p, "questions") if q["id"] == "bk-os-S-5.13")
    ok("difficulty" not in q513 and q513["type"] == "book", "saved without inventing a difficulty")

    # Silberschatz 17.1: not printed in the PDF; the note says so.
    go(p, "#/questions/" + "bk-os-S-17.1".replace("#", "%23"))
    ok("Not printed in your PDF" in p.locator("main").inner_text(), "17.1 explains it is not in the PDF")

    # Practice: DAA book questions.
    go(p, "#/practice?subject=daa&type=book")
    ok(p.get_by_role("checkbox", name="Not rated").is_checked(), "practice includes not-rated questions")
    p.get_by_role("checkbox", name=re.compile("open beside me")).check()
    p.get_by_role("button", name="Start session").click()
    p.wait_for_timeout(700)
    ok("Printed in" in p.locator("main").inner_text(), "practice shows where the question is printed")
    p.screenshot(path=SHOTS + "b04-practice.png")

    go(p, "#/questions?view=list")
    t0 = p.evaluate("() => performance.now()")
    p.get_by_label("Search questions").fill("Cormen Problem 15-")
    p.wait_for_timeout(600)
    ok(p.locator("main ul.card > li").count() > 5, "search across 7,443 questions works")
    go(p, "#/subjects/daa")
    ok(p.get_by_role("tab", name="Questions").count() == 0 and p.get_by_role("tab", name="Resources").count() == 0, "the subject page is the syllabus only (no Questions or Resources tabs)")
    go(p, "#/analytics")
    go(p, "#/")
    p.screenshot(path=SHOTS + "b05-dashboard.png")
    ctx.close()

    # Phone width.
    ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2)
    p = ctx.new_page()
    att(p, "phone")
    go(p, "#/questions?view=list", 400)
    p.get_by_text("7,443 questions", exact=True).wait_for(timeout=15000)
    p.get_by_role("button", name="From your books").click()
    dlg(p).get_by_text("Lathi 3e").wait_for(timeout=8000)
    w = p.evaluate("() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]")
    dw = dlg(p).evaluate("(d) => [d.scrollWidth, d.clientWidth]")
    ok(w[0] <= w[1] and dw[0] <= dw[1], f"no sideways overflow on a phone (page {w}, dialog {dw})")
    p.screenshot(path=SHOTS + "b06-dialog-phone.png")
    p.keyboard.press("Escape")
    go(p, "#/questions/bk-cn-K-4.R30")
    w = p.evaluate("() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]")
    ok(w[0] <= w[1], f"a book question's page fits a phone {w}")
    p.screenshot(path=SHOTS + "b07-question-phone.png", full_page=True)
    ctx.close()
    b.close()

ok(not errs, f"no console errors {errs[:3]}")
print("\nALL PASSED" if not fails else f"\n{len(fails)} FAILED:\n" + "\n".join(fails))
raise SystemExit(1 if fails else 0)
