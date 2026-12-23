"""Browser check that nothing is scheduled without the user (local build at :4173): a new browser has subjects, syllabi,
estimates and book questions but no plan, task or date; adding a subject, topic or resource schedules nothing; the
new-plan form starts blank and previews only once everything is chosen; Generate plan needs confirmation (cancel saves
nothing); holidays are left free; manual tasks can be added, edited, moved and deleted without a plan; phone width."""
import datetime as dt, os, re
from playwright.sync_api import sync_playwright

B = "http://localhost:4173/"
HERE = os.path.dirname(os.path.abspath(__file__))
SHOTS = os.path.join(HERE, "shots") + "/"
os.makedirs(SHOTS, exist_ok=True)
fails, errs = [], []
CONF = re.compile(r"^(Confirm and schedule|Schedule anyway)$")


def ok(c, m):
    print(f"{'ok  ' if c else 'FAIL'} {m}")
    if not c:
        fails.append(m)


def att(p, tag):
    p.on("pageerror", lambda e: errs.append(f"{tag} pageerror: {e}"))
    p.on("console", lambda m: m.type == "error" and "ERR_TUNNEL" not in m.text and errs.append(f"{tag}: {m.text}"))


def S(p, k):
    p.wait_for_timeout(350)
    return p.evaluate(f"() => JSON.parse(localStorage.getItem('studyhub.v1.{k}') || 'null')")


def go(p, route, wait=900):
    p.goto(B + route)
    p.wait_for_timeout(wait)


def dlg(p):
    return p.locator("dialog[open]").last


def nothing_scheduled(p):
    return not (S(p, "plans") or []) and not (S(p, "planTasks") or [])


with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1366, "height": 900}, timezone_id="UTC", locale="en-US")
    p = ctx.new_page()
    att(p, "desk")
    p.clock.install(time=dt.datetime(2027, 1, 4, 9, tzinfo=dt.timezone.utc))
    p.clock.resume()

    # A new browser: academic content is there, the planner is empty.
    go(p, "#/questions?view=list", 400)
    p.get_by_text("7,443 questions", exact=True).wait_for(timeout=20000)
    syl = S(p, "syllabi") or {}
    meta = S(p, "topicMeta") or {}
    ok(len(syl) >= 4 and sum(1 for m in meta.values() if m.get("estimates")) > 50, f"subjects' syllabi ({len(syl)}) and reading-hour estimates ({sum(1 for m in meta.values() if m.get('estimates'))}) are in place")
    ok(nothing_scheduled(p) and [r["id"] for r in (S(p, "resources") or [])] == ["res-adc-gate-academy-comm"], "no plan and no task on first opening; the only resource is the lecture playlist you sent")
    go(p, "#/planner", 1000)
    ok(p.get_by_text("Your planner is empty", exact=True).count() == 1, "the planner opens empty")
    ok(p.get_by_role("link", name="Create your first study plan").count() == 1, "with Create your first study plan")
    p.screenshot(path=SHOTS + "bl-01-empty.png")
    go(p, "#/dashboard", 1000)
    ok(p.get_by_role("link", name=re.compile("Course Planner|Set up")).count() >= 1 and p.get_by_text("No active study plan").count() == 0, "the dashboard starts with setting up the Course Planner, not study plans")
    go(p, "#/planner/outside?date=2027-01-04", 1000)
    ok(p.locator("main input[aria-label^='Mark done']").count() == 0, "no task on today's calendar")
    ok(nothing_scheduled(p), "opening the planner, the dashboard and the calendar schedules nothing")

    # Adding a resource (with a duration) schedules nothing.
    go(p, "#/resources?tab=library", 1000)
    p.get_by_role("button", name="Add resource").first.click(); p.wait_for_timeout(400)
    d = dlg(p)
    d.get_by_label("Type").select_option("playlist")
    d.get_by_label("Name").fill("OS lectures")
    d.get_by_label("Subject", exact=True).select_option("os")
    d.get_by_label("Videos (optional)").fill("1. Introduction 12:30\n2. Processes 45:00")
    d.get_by_role("button", name="Add resource").click(); p.wait_for_timeout(600)
    ok(len(S(p, "resources") or []) == 2 and nothing_scheduled(p), "adding a resource schedules nothing")

    # The new-plan form starts blank.
    go(p, "#/planner/new", 1500)
    ok(p.get_by_label("Plan name").input_value() == "", "no plan name filled in")
    ok(p.get_by_label("Start date").input_value() == "", "no start date filled in")
    ok(p.locator("[role=radiogroup][aria-label=Duration] [aria-checked=true]").count() == 0 and p.get_by_label("Custom number of days").input_value() == "", "no duration chosen")
    ok(all(p.get_by_label(f"{d} study time", exact=True).input_value() == "" for d in ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]), "no study hours filled in")
    ok(p.locator("main input[type=checkbox]:checked").count() == 5, "only the kinds of work are ticked; no subject is chosen")
    ok(p.get_by_text(re.compile(r"^Nothing is scheduled yet\. To see a preview, choose a plan name, subjects, topics or books, a start date, a duration")).count() == 1, "the preview says what is still to choose")
    p.screenshot(path=SHOTS + "bl-02-new-blank.png", full_page=True)
    p.get_by_role("button", name="Generate plan").click(); p.wait_for_timeout(500)
    ok(p.get_by_text(re.compile(r"^Still to choose:")).count() >= 1 and dlg(p).count() == 0 and nothing_scheduled(p), "Generate plan with nothing chosen only says what is missing")

    p.get_by_label("Plan name").fill("OS from February")
    p.locator("li", has=p.get_by_text("Operating Systems", exact=True)).first.locator("input[type=checkbox]").first.check()
    p.get_by_label("Start date").fill("2027-02-01"); p.wait_for_timeout(200)
    p.get_by_role("radio", name="30 days").click(); p.wait_for_timeout(300)
    ok("Mon Feb 1 to Tue Mar 2" in p.get_by_text("days, both ends included").inner_text(), "dates appear once chosen")
    for dname, v in [("Mon", "2:00"), ("Tue", "2:00"), ("Wed", "2:00"), ("Thu", "2:00"), ("Fri", "2:00"), ("Sat", "1:00")]:
        f = p.get_by_label(f"{dname} study time", exact=True); f.fill(v); f.blur()
    p.wait_for_timeout(500)
    waiting = p.locator("text=/^Nothing is scheduled yet/")
    ok(waiting.count() == 1 and waiting.inner_text().endswith("your study time for every weekday (0:00 for a rest day)."), f"still waiting for Sunday: no preview yet ('{waiting.inner_text() if waiting.count() else ''}')")
    f = p.get_by_label("Sun study time", exact=True); f.fill("0:00"); f.blur()
    p.get_by_label("Holiday date").fill("2027-02-03")
    p.get_by_role("button", name="Add holiday").click(); p.wait_for_timeout(900)
    ok(p.get_by_role("button", name="Remove holiday Feb 3").count() == 1, "a holiday added")
    feas = p.locator("text=/^(Fits\\.|Does not fit)/").first
    ok(feas.count() == 1, f"the preview appears once everything is chosen: '{feas.inner_text() if feas.count() else ''}'")
    ok(nothing_scheduled(p), "the preview saves nothing")
    p.screenshot(path=SHOTS + "bl-03-new-preview.png", full_page=True)

    p.get_by_role("button", name="Generate plan").click(); p.wait_for_timeout(600)
    ok(dlg(p).get_by_text("added to your calendar", exact=False).count() == 1, "Generate plan shows the proposed schedule for confirmation")
    p.screenshot(path=SHOTS + "bl-04-confirm.png")
    dlg(p).get_by_role("button", name="Cancel").click(); p.wait_for_timeout(500)
    ok(nothing_scheduled(p), "cancelling saves nothing")
    p.get_by_role("button", name="Generate plan").click(); p.wait_for_timeout(600)
    dlg(p).get_by_role("button", name=CONF).click(); p.wait_for_timeout(1200)
    plans = S(p, "plans") or []
    tasks = S(p, "planTasks") or []
    ok(len(plans) == 1 and plans[0]["name"] == "OS from February" and plans[0]["originalStart"] == "2027-02-01" and plans[0]["originalEnd"] == "2027-03-02", f"after confirming, the plan is saved with the chosen dates ({plans[0]['originalStart'] if plans else ''} to {plans[0]['originalEnd'] if plans else ''})")
    dates = sorted({t["date"] for t in tasks})
    ok(tasks and dates[0] >= "2027-02-01", f"its {len(tasks)} sessions start on the chosen start date or later ({dates[0] if dates else ''})")
    ok("2027-02-03" not in dates and not any(dt.date.fromisoformat(x).weekday() == 6 for x in dates), "nothing on the holiday or on Sundays (0:00)")
    ok(plans[0]["availability"]["weekdayMin"] == [0, 120, 120, 120, 120, 120, 60] and plans[0]["availability"].get("dateMin") == {"2027-02-03": 0}, "the plan keeps the hours and the holiday")

    # A visible Delete plan button; deleting leaves the academic content.
    go(p, f"#/planner/{plans[0]['id']}", 1200)
    p.get_by_role("button", name="Delete plan").click(); p.wait_for_timeout(400)
    dlg(p).get_by_role("button", name="Delete plan").click(); p.wait_for_timeout(800)
    ok(nothing_scheduled(p) and len(S(p, "syllabi") or {}) >= 4 and len(S(p, "resources") or []) == 2, "Delete plan removes the plan and its sessions, and keeps syllabi and resources")
    ok(p.get_by_text("Your planner is empty", exact=True).count() == 1, "the planner is empty again")

    # Manual tasks, without a plan: add, edit, move, delete.
    go(p, "#/planner/outside?date=2027-01-06", 1000)
    p.get_by_role("button", name="New task").first.click(); p.wait_for_timeout(400)
    d = dlg(p)
    d.get_by_label("Task", exact=True).fill("Revise deadlocks")
    d.get_by_label("Duration (h:mm)").fill("1:15")
    d.get_by_label("Plan").select_option("")
    d.get_by_role("button", name="Add task").click(); p.wait_for_timeout(600)
    mine = [t for t in S(p, "planTasks") if t.get("manual")]
    ok(len(mine) == 1 and mine[0]["date"] == "2027-01-06" and mine[0]["estimateMin"] == 75 and not mine[0].get("planId"), "a task added by hand on a chosen date, outside any plan")
    row = p.locator("main li", has=p.locator("input[aria-label^='Mark done: Revise deadlocks']")).first
    row.hover(); row.get_by_role("button", name="More actions").click(); p.wait_for_timeout(200)
    p.get_by_role("menuitem", name="Edit…").click(); p.wait_for_timeout(400)
    d = dlg(p)
    d.get_by_label("Task", exact=True).fill("Revise deadlocks and starvation")
    d.get_by_label("Duration (h:mm)").fill("1:30")
    d.get_by_label("Date").fill("2027-01-07")
    d.get_by_role("button", name="Save task").click(); p.wait_for_timeout(600)
    mine = [t for t in S(p, "planTasks") if t.get("manual")]
    ok(mine[0]["title"] == "Revise deadlocks and starvation" and mine[0]["estimateMin"] == 90 and mine[0]["date"] == "2027-01-07", "edited: name, duration and date")
    go(p, "#/planner/outside?date=2027-01-07", 1000)
    row = p.locator("main li", has=p.locator("input[aria-label^='Mark done: Revise deadlocks']")).first
    row.hover(); row.get_by_role("button", name="More actions").click(); p.wait_for_timeout(200)
    p.get_by_role("menuitem", name="Delete").click(); p.wait_for_timeout(300)
    dlg(p).get_by_role("button", name="Delete").click(); p.wait_for_timeout(500)
    ok(not [t for t in S(p, "planTasks") if t.get("manual")], "deleted")

    # Phone width of the blank form.
    m = b.new_context(viewport={"width": 390, "height": 844}, timezone_id="UTC", locale="en-US")
    mp = m.new_page(); att(mp, "phone")
    go(mp, "#/planner/new", 2500)
    wide = mp.evaluate("() => document.documentElement.scrollWidth")
    ok(wide <= 392, f"no sideways scrolling on a phone ({wide}px)")
    mp.screenshot(path=SHOTS + "bl-05-phone.png", full_page=True)
    m.close()
    b.close()

print("\nconsole errors:", errs or "none")
print("FAILED:\n" + "\n".join(fails) if fails or errs else "ALL PASSED")
raise SystemExit(1 if fails or errs else 0)
