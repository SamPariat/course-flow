"""Browser check that the sections stay in step (local build at :4173): ticking a planned book section's questions in
the Question Bank ticks off its planned session (shown as done elsewhere), clearing a tick reopens it, and ticking the
session in the planner ticks the section's questions in the bank."""
import datetime as dt, json, os, re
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


def S(p, k):
    p.wait_for_timeout(450)
    return p.evaluate(f"() => JSON.parse(localStorage.getItem('studyhub.v1.{k}') || 'null')")


def go(p, route, wait=1200):
    p.goto(B + route)
    p.wait_for_timeout(wait)


def done_ids(p):
    last = {}
    for a in sorted(S(p, "attempts") or [], key=lambda a: a["at"]):
        last[a["questionId"]] = a.get("mode")
    return {q for q, m in last.items() if m != "unmark"}


with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1366, "height": 900}, timezone_id="UTC", locale="en-US")
    p = ctx.new_page()
    p.on("pageerror", lambda e: errs.append(f"pageerror: {e}"))
    p.on("console", lambda m: m.type == "error" and "ERR_TUNNEL" not in m.text and errs.append(m.text))
    p.clock.install(time=dt.datetime(2027, 1, 4, 9, tzinfo=dt.timezone.utc))
    p.clock.resume()

    # A plan of Silberschatz's syllabus questions, starting today.
    go(p, "#/planner/new", 1500)
    p.get_by_label("Plan name").fill("Linked")
    fs = p.locator("fieldset", has=p.get_by_text("Questions from your books", exact=True))
    fs.get_by_text("Silberschatz 10e", exact=False).first.wait_for(timeout=20000)
    fs.get_by_role("radiogroup", name="Silberschatz 10e: questions to schedule").get_by_role("radio", name=re.compile(r"^Syllabus")).click()
    p.get_by_label("Start date").fill("2027-01-04"); p.wait_for_timeout(200)
    p.get_by_role("radio", name="45 days").click(); p.wait_for_timeout(300)
    for d in ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]:
        f = p.get_by_label(f"{d} study time", exact=True); f.fill("2:00"); f.blur()
    p.wait_for_timeout(800)
    p.get_by_role("button", name="Generate plan").click(); p.wait_for_timeout(700)
    p.locator("dialog[open]").last.get_by_role("button", name=re.compile(r"^(Confirm and schedule|Schedule anyway)$")).click(); p.wait_for_timeout(1500)
    pid = next(x for x in S(p, "plans") if x["name"] == "Linked")["id"]
    task = sorted([t for t in S(p, "planTasks") if t.get("planId") == pid and t["kind"] != "revision"], key=lambda t: t["date"])[0]
    key = task["itemKey"]
    sid = key[3:].rstrip("~")
    ok(task["date"] == "2027-01-04", f"today's first session: {task['title']} ({key})")
    tasks = lambda: [t for t in S(p, "planTasks") if t.get("itemKey") == key and t.get("planId") == pid]

    # Tick that section's questions in the bank.
    go(p, f"#/questions?section={sid}", 1800)
    boxes = p.locator("main ul.card > li input[type=checkbox]")
    n = boxes.count()
    ok(n > 0, f"the bank lists the section's {n} questions")
    for i in range(n):
        if not boxes.nth(i).is_checked():
            boxes.nth(i).click(); p.wait_for_timeout(120)
    ok(all(t["status"] == "done" and t.get("doneElsewhere") for t in tasks()), "ticking them all ticks off the planned session")
    go(p, f"#/planner/{pid}?tab=day&date=2027-01-04", 1500)
    row = p.locator("main li", has=p.locator(f"input[aria-label='Mark not done: {task['title']}']")).first
    ok(row.count() == 1 and "done elsewhere in the app" in row.inner_text(), "the planner shows it done, ticked elsewhere")
    p.screenshot(path=SHOTS + "ln-01-day-done.png")
    go(p, "#/analytics", 1200)
    p.screenshot(path=SHOTS + "ln-02-progress.png")

    # Clear one tick: the session reopens.
    go(p, f"#/questions?section={sid}", 1800)
    p.locator("main ul.card > li input[type=checkbox]").first.click(); p.wait_for_timeout(300)
    ok(all(t["status"] == "pending" for t in tasks()), "clearing one tick reopens the session")

    # Tick the session in the planner: all the section's questions are ticked in the bank.
    go(p, f"#/planner/{pid}?tab=day&date=2027-01-04", 1500)
    p.get_by_label(f"Mark done: {task['title']}").first.click(); p.wait_for_timeout(700)
    go(p, f"#/questions?section={sid}", 1800)
    boxes = p.locator("main ul.card > li input[type=checkbox]")
    ok(all(boxes.nth(i).is_checked() for i in range(boxes.count())), "ticking it in the planner ticks every question of the section")
    p.screenshot(path=SHOTS + "ln-03-bank-ticked.png")
    b.close()

print("\nconsole errors:", errs or "none")
print("FAILED:\n" + "\n".join(fails) if fails or errs else "ALL PASSED")
raise SystemExit(1 if fails or errs else 0)
