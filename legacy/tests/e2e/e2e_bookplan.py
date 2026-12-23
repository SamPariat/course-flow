"""Browser check of book questions in reading order and in the planner (local build at :4173): the bank's default order
is the books' own, section by section; a plan made only of one book's syllabus questions schedules them section by
section; a planned task opens that section's questions; the minutes per question can be changed; phone width."""
import datetime as dt, json, os, re
from urllib.parse import unquote
from playwright.sync_api import sync_playwright

B = "http://localhost:4173/"
HERE = os.path.dirname(os.path.abspath(__file__))
SHOTS = os.path.join(HERE, "shots") + "/"
os.makedirs(SHOTS, exist_ok=True)
CAT = json.load(open(os.path.join(HERE, "..", "..", "src", "data", "bookQuestions.json")))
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


def book(sid, key):
    s = next(x for x in CAT["subjects"] if x["subjectId"] == sid)
    return next(b for b in s["books"] if b["key"] == key)


def in_order(b):
    return [r for _, r in sorted(zip(b["ord"], b["questions"]), key=lambda x: x[0])]


def sec(r):
    return r[3] or f"ch{r[2]}"


S10 = book("os", "S")
S_ORDER = in_order(S10)
SYL = [r for r in S_ORDER if r[6]]

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1366, "height": 900}, timezone_id="UTC", locale="en-US")
    p = ctx.new_page()
    att(p, "desk")
    p.clock.install(time=dt.datetime(2027, 1, 4, 9, tzinfo=dt.timezone.utc))  # Monday 4 January 2027
    p.clock.resume()

    # The bank opens in the books' reading order: Silberschatz first, section by section.
    go(p, "#/questions?view=list", 400)
    p.get_by_text("7,443 questions", exact=True).wait_for(timeout=20000)
    p.wait_for_timeout(800)
    sort = p.get_by_label("Sort")
    ok(sort.input_value() == "book" and sort.locator("option:checked").inner_text() == "As in your books", "the bank's default order is 'As in your books'")
    rows = p.locator("main ul.card > li")
    texts = [rows.nth(i).inner_text() for i in range(rows.count())]
    want = [f"{S10['short']} — {r[1]} ·" for r in S_ORDER[:100]]
    ok(len(texts) == 100 and all(w in t for w, t in zip(want, texts)), "the first 100 rows are Silberschatz's first 100 questions in reading order")
    secs = [sec(r) for r in S_ORDER[:100]]
    ok(all(secs.index(x) <= secs.index(y) for x, y in zip(secs, secs[1:])), f"each section's questions come together: {' '.join(dict.fromkeys(secs))}")
    p.screenshot(path=SHOTS + "bp-01-bank-order.png")

    # A new plan of Silberschatz's syllabus questions only.
    go(p, "#/planner/new", 1500)
    p.get_by_label("Plan name").fill("Silberschatz questions")
    fs = p.locator("fieldset", has=p.get_by_text("Questions from your books", exact=True))
    fs.get_by_text("Silberschatz 10e", exact=False).first.wait_for(timeout=15000)
    grp = fs.get_by_role("radiogroup", name="Silberschatz 10e: questions to schedule")
    syl = grp.get_by_role("radio", name=re.compile(r"^Syllabus"))
    ok(f"Syllabus · {len(SYL)} ·" in syl.inner_text(), f"Silberschatz offers its {len(SYL)} syllabus questions: '{syl.inner_text()}'")
    whole = grp.get_by_role("radio", name=re.compile(r"^Whole book"))
    ok(f"Whole book · {len(S10['questions'])} ·" in whole.inner_text(), f"or the whole book: '{whole.inner_text()}'")
    ok(re.search(r"\b70\s?h", syl.inner_text()) is not None, f"at 10 minutes a question, {len(SYL)} questions are 70 hours: '{syl.inner_text()}'")
    mins = fs.get_by_label("Minutes per book question")
    mins.fill("15"); p.wait_for_timeout(500)
    ok((S(p, "prefs") or {}).get("bookQuestionMin") == 15 and re.search(r"\b105\s?h", syl.inner_text()) is not None, f"15 minutes a question: saved, and 105 hours ('{syl.inner_text()}')")
    mins.fill("10"); p.wait_for_timeout(500)
    syl.click(); p.wait_for_timeout(300)
    ok(syl.get_attribute("aria-checked") == "true", "Syllabus chosen for Silberschatz")
    p.get_by_label("Start date").fill("2027-01-11"); p.wait_for_timeout(200)
    p.get_by_role("radio", name="45 days").click(); p.wait_for_timeout(300)
    for dname in ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]:
        f = p.get_by_label(f"{dname} study time", exact=True)
        f.fill("2:00"); f.blur()
    p.wait_for_timeout(900)
    feas = p.locator("text=/^(Fits\\.|Does not fit|No study time)/").first.inner_text()
    ok(feas.startswith("Fits"), f"the simulation counts the book's questions: '{feas}'")
    p.screenshot(path=SHOTS + "bp-02-plan-new.png", full_page=True)
    p.get_by_role("button", name="Generate plan").click(); p.wait_for_timeout(700)
    p.locator("dialog[open]").last.get_by_role("button", name=re.compile(r"^(Confirm and schedule|Schedule anyway)$")).click(); p.wait_for_timeout(1200)
    plan = next(x for x in S(p, "plans") if x["name"] == "Silberschatz questions")
    pid = plan["id"]
    ok(plan["scope"].get("books") == {"os-S": "syllabus"} and plan["scope"]["subjects"] == {}, f"the plan keeps the book choice: {plan['scope'].get('books')}, subjects {plan['scope']['subjects']}")
    tasks = [t for t in S(p, "planTasks") if t.get("planId") == pid]
    study = [t for t in tasks if t["kind"] != "revision"]
    ok(len(study) > 0 and all(t.get("itemKey", "").startswith("bq:os-S:") for t in study), f"its {len(study)} study sessions are Silberschatz sections")
    ok(sum(t["estimateMin"] for t in study) == len(SYL) * 10, f"together they are {len(SYL)} questions × 10 minutes ({sum(t['estimateMin'] for t in study)})")
    keys = list(dict.fromkeys(t["itemKey"] for t in sorted(study, key=lambda t: t["date"])))
    want_keys = list(dict.fromkeys(f"bq:os-S:{sec(r)}" for r in SYL))
    ok(keys == want_keys, f"scheduled in the book's reading order: {' '.join(k[8:] for k in keys[:8])} …")

    for tab in ["week", "month", "roadmap", "review", "history"]:
        go(p, f"#/planner/{pid}?tab={tab}&date=2027-01-11", 1000)
    p.screenshot(path=SHOTS + "bp-03b-history.png")
    go(p, f"#/planner/{pid}?tab=roadmap", 1200)
    row = p.locator("main tr, main li, main div.grid", has=p.get_by_text("Operating Systems", exact=True)).last
    ok("70 h" in row.inner_text(), f"the roadmap counts the 70 hours under Operating Systems: '{row.inner_text().strip()[:80]}'")
    p.screenshot(path=SHOTS + "bp-03a-roadmap.png", full_page=True)
    go(p, "#/dashboard", 1200)
    go(p, "#/analytics", 1200)

    # A planned task opens its section's questions in the bank.
    first = sorted(study, key=lambda t: t["date"])[0]
    go(p, f"#/planner/{pid}?tab=day&date={first['date']}", 1300)
    link = p.locator("main a[href*='questions?section=']").first
    ok(link.count() == 1 and link.inner_text().strip() == first["title"], f"the day view lists '{first['title']}' as a link")
    p.screenshot(path=SHOTS + "bp-03-day.png")
    link.click(); p.wait_for_timeout(1500)
    sid = first["itemKey"][3:]
    ok(unquote(p.url).endswith(f"/questions?section={sid}"), f"it opens the bank at that section: {unquote(p.url)[len(B):]}")
    n = sum(1 for r in S10["questions"] if f"os-S:{sec(r)}" == sid)
    ok(p.locator("main p", has_text=re.compile(rf"^{n} of 7,443 questions")).count() == 1, f"showing that section's {n} questions")
    chip = p.locator("main span", has_text=first["title"]).first
    ok(chip.count() == 1, "with the section named above the list")
    rows = p.locator("main ul.card > li")
    want = [f"{S10['short']} — {r[1]} ·" for r in S_ORDER if f"os-S:{sec(r)}" == sid]
    ok(all(w in rows.nth(i).inner_text() for i, w in enumerate(want)), "in the book's order")
    p.screenshot(path=SHOTS + "bp-04-section.png")
    p.get_by_role("button", name="← Back to sections").click(); p.wait_for_timeout(600)
    ok("section=" not in p.url and p.get_by_role("tablist", name="Subject").count() == 1, "Back to sections returns to the sections")

    # Phone width.
    m = b.new_context(viewport={"width": 390, "height": 844}, timezone_id="UTC", locale="en-US", storage_state=ctx.storage_state())
    mp = m.new_page(); att(mp, "phone")
    go(mp, "#/planner/new", 2500)
    fsm = mp.locator("fieldset", has=mp.get_by_text("Questions from your books", exact=True))
    fsm.scroll_into_view_if_needed(); mp.wait_for_timeout(300)
    wide = mp.evaluate("() => document.documentElement.scrollWidth")
    ok(wide <= 392, f"no sideways scrolling on a phone ({wide}px)")
    fsm.screenshot(path=SHOTS + "bp-05-phone-books.png")
    m.close()
    b.close()

print("\nconsole errors:", errs or "none")
print("FAILED:\n" + "\n".join(fails) if fails or errs else "ALL PASSED")
raise SystemExit(1 if fails or errs else 0)
