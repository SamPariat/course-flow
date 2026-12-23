"""End-to-end check of the 35 workflows in the spec (Part 23), on the local (browser-storage) build at :4173.
Dates are controlled with Playwright's clock (UTC). Workflows 33 and 35 are also covered by e2e_sync.py, rls.test.mjs and
the Vercel build check."""
import datetime as dt, json, os, re
from playwright.sync_api import sync_playwright

B = "http://localhost:4173/"
HERE = os.path.dirname(os.path.abspath(__file__))
SHOTS = os.path.join(HERE, "shots") + "/"
os.makedirs(SHOTS, exist_ok=True)
fails, errs = [], []


def ok(n, c, m):
    print(f"{'ok  ' if c else 'FAIL'} [{n:>2}] {m}")
    if not c:
        fails.append(f"[{n}] {m}")


def at(y, mo, d, h=9, mi=0):
    return dt.datetime(y, mo, d, h, mi, tzinfo=dt.timezone.utc)


def att(p, tag):
    p.on("pageerror", lambda e: errs.append(f"{tag} pageerror: {e}"))
    p.on("console", lambda m: m.type == "error" and "ERR_TUNNEL" not in m.text and errs.append(f"{tag}: {m.text}"))


def S(p, k):
    p.wait_for_timeout(450)
    return p.evaluate(f"() => JSON.parse(localStorage.getItem('studyhub.v1.{k}') || 'null')")


def go(p, route, wait=900):
    p.goto(B + route)
    p.wait_for_timeout(wait)


def day(p, y, mo, d, h=9):
    p.clock.set_system_time(at(y, mo, d, h))
    p.reload()
    p.wait_for_timeout(1100)


def plan_of(p, pid):
    return next(x for x in S(p, "plans") if x["id"] == pid)


def tasks_of(p, pid, version=True):
    pl = plan_of(p, pid)
    return [t for t in S(p, "planTasks") if t.get("planId") == pid and (not version or t.get("versionId") == pl["versionId"])]


def dlg(p):
    return p.locator("dialog[open]").last


def q(text):
    return text.replace("\\", "\\\\").replace("'", "\\'")


def menu_task(p, title_start, item):
    row = p.locator("main li", has=p.locator(f"input[aria-label^='Mark done: {q(title_start)}']")).first
    row.hover()
    row.get_by_role("button", name="More actions").click()
    p.wait_for_timeout(200)
    p.get_by_role("menuitem", name=item).click()
    p.wait_for_timeout(300)


def change(p, item):
    """Opens the plan's Change plan menu and picks an item."""
    p.get_by_role("button", name="Change plan").click(); p.wait_for_timeout(200)
    p.get_by_role("menuitem", name=re.compile("^" + re.escape(item))).click()


LECTURES_ID = "res-adc-gate-academy-comm"


def hm(p, label, value):
    f = p.get_by_label(label, exact=True)
    f.fill(value)
    f.blur()


with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.environ.get("CHROME") or None, args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1366, "height": 900}, timezone_id="UTC", accept_downloads=True, locale="en-US")
    p = ctx.new_page(); att(p, "desk")
    p.clock.install(time=at(2027, 1, 4))
    p.clock.resume()

    # 1. Every workspace opens directly.
    routes = {"#/": None, "#/dashboard": None, "#/subjects": "Subjects", "#/topics": None, "#/resources": None, "#/planner": None,
              "#/planner/new": None, "#/questions": None, "#/practice": None, "#/analytics": "Progress", "#/settings": "Settings", "#/search?q=process": None}
    bad = []
    for r, h in routes.items():
        go(p, r, 800)
        broken = p.get_by_text("Something went wrong").count() > 0 or p.locator("main").count() == 0
        if broken or (h and p.get_by_role("heading", name=h, exact=True).count() == 0):
            bad.append(r)
    ok(1, not bad, f"all {len(routes)} workspaces open directly{'; failed: ' + ', '.join(bad) if bad else ''}")
    # A name may start with the shorter word shown on narrower screens ("Home, Dashboard"), so screen and voice agree.
    links = [a.get_attribute("aria-label").split(", ")[-1] for a in p.get_by_role("navigation", name="Sections").locator("a").all()]
    ok(1, links == ["Dashboard", "Course Planner", "Subjects", "Course Classroom", "Question Bank", "Progress", "Settings"], f"top bar: the section links, no Learning Resources ({links})")

    # 2. Subjects and syllabus information are there (fresh browser), and survive the update from version 1.
    go(p, "#/subjects", 900)
    names = [p.locator("main").inner_text()]
    want = ["Design and Analysis of Algorithms", "Operating Systems", "Analog and Digital Communication", "Software Engineering", "Computer Networks"]
    syl = S(p, "syllabi")
    units = {k: len(syl[k]["units"]) for k in ["os", "cn", "daa", "adc"]}
    ok(2, all(any(w in n for n in names) for w in want) and all(v > 0 for v in units.values()), f"the five subjects are listed, with the supplied syllabi ({units} units)")
    fx = json.load(open(os.path.join(HERE, "..", "fixtures", "seeded-v1.json")))
    mctx = b.new_context(viewport={"width": 1366, "height": 900}, timezone_id="UTC")
    mctx.add_init_script("""(() => { if (sessionStorage.getItem('fx')) return; const d = %s; for (const k in d) localStorage.setItem(k, d[k]); sessionStorage.setItem('fx', '1') })()""" % json.dumps(fx))
    m = mctx.new_page(); att(m, "migrated")
    go(m, "#/subjects/os", 1200)
    old_syl = json.loads(fx["studyhub.v1.syllabi"])
    new_syl = S(m, "syllabi")
    same_titles = all([t["title"] for u in old_syl[k]["units"] for t in u["topics"]] == [t["title"] for u in new_syl[k]["units"] for t in u["topics"]] for k in old_syl)
    ok(2, same_titles and S(m, "schema") == 2, f"version-1 data: every subject's units and topics kept word for word ({len(old_syl)} syllabi)")
    mres = S(m, "resources")
    mres = [r for r in mres if r["id"] != LECTURES_ID]
    ok(3, all(r["type"] != "book" or "Galvin" not in r["title"] for r in mres) and len(mres) <= 1, f"version-1 data: the auto-added resources are gone; kept only what was added by hand ({[r['title'][:30] for r in mres]})")
    mctx.close()

    # 3. The resource library starts empty.
    go(p, "#/resources?tab=library")
    ok(3, [r["id"] for r in (S(p, "resources") or [])] == [LECTURES_ID] and p.get_by_role("button", name="Add resource").count() >= 1, "fresh browser: only the lecture playlist you sent, and Add resource")

    # 4. A playlist with each video's length, added by hand.
    p.get_by_role("button", name="Add resource").first.click(); p.wait_for_timeout(400)
    d = dlg(p)
    d.get_by_label("Type").select_option("playlist")
    d.get_by_label("Name").fill("OS lectures")
    d.get_by_label("Subject", exact=True).select_option("os")
    d.get_by_label("Videos (optional)").fill("1. Introduction 12:30\n2. Processes 45:00\n3. Threads (1:02:10)")
    d.get_by_role("button", name="Add resource").click(); p.wait_for_timeout(600)
    pl = next(r for r in S(p, "resources") if r["type"] == "playlist" and r["id"] != LECTURES_ID)
    ok(4, [v["sec"] for v in pl["videos"]] == [750, 2700, 3730] and [v["title"] for v in pl["videos"]][0].startswith("Introduction"), f"playlist saved with 3 videos of 12:30, 45:00 and 1:02:10 ({[v['sec'] for v in pl['videos']]} s)")
    p.get_by_role("button", name="Show videos").first.click(); p.wait_for_timeout(300)
    p.get_by_label("Paste videos").first.fill("Scheduling 20:00\nDeadlocks 33:15")
    p.get_by_role("button", name="Add 2").click(); p.wait_for_timeout(500)
    pl = next(r for r in S(p, "resources") if r["type"] == "playlist" and r["id"] != LECTURES_ID)
    ok(4, len(pl["videos"]) == 5 and pl["videos"][-1]["sec"] == 1995, "more videos pasted into the playlist later")

    # 5. Reading hours are there for every topic, from the stored rule.
    tm = S(p, "topicMeta")
    topics = [(t, s) for s, sy in syl.items() for u in sy["units"] for t in u["topics"]]
    rule = all(tm[t["id"]]["estimates"][0]["min"] == 30 + 10 * len(t["subtopics"]) for t, _ in topics)
    ok(5, len(tm) >= len(topics) and rule, f"{len(topics)} topics, each with its reading estimate (30 min + 10 per subtopic)")
    tid = syl["os"]["units"][1]["topics"][0]["id"]
    go(p, "#/topics/" + tid, 1300)
    t0 = syl["os"]["units"][1]["topics"][0]
    want_est = 30 + 10 * len(t0["subtopics"])
    ok(5, p.get_by_role("heading", level=1).inner_text().strip().endswith(t0["title"].strip()), "the topic page opens with the topic's title (the estimate itself is stored, as checked above)")

    # 6-11. A 30-day plan for OS and some CN topics, from a chosen date, with different hours per weekday.
    go(p, "#/planner/new", 1200)
    p.get_by_label("Plan name").fill("Semester push")
    os_row = p.locator("li", has=p.get_by_text("Operating Systems", exact=True)).first
    os_row.locator("input[type=checkbox]").first.check()
    p.get_by_role("button", name="Choose CN topics").click(); p.wait_for_timeout(300)
    cn_topics = p.locator("li", has=p.get_by_text("Computer Networks", exact=True)).first.locator("label.pl-14 input[type=checkbox]")
    cn_topics.nth(0).check(); cn_topics.nth(1).check(); cn_topics.nth(2).check()
    ok(6, p.get_by_text("3 of", exact=False).count() > 0, "several subjects and topics chosen: all of OS, three CN topics")
    p.get_by_label("Start date").fill("2027-01-11"); p.wait_for_timeout(200)
    p.get_by_role("radio", name="30 days").click(); p.wait_for_timeout(300)
    span = p.get_by_text("days, both ends included").inner_text()
    ok(7, "Jan 11" in span and "30" in span, f"30 days from a chosen start date: '{span.strip()}'")
    ok(8, "Feb 9" in span, "the end date counts both ends: Jan 11 + 29 days = Feb 9")
    for dname, v in [("Mon", "3:00"), ("Tue", "2:00"), ("Wed", "1:30"), ("Thu", "2:00"), ("Fri", "2:30"), ("Sat", "1:00"), ("Sun", "0:00")]:
        hm(p, f"{dname} study time", v)
    p.wait_for_timeout(900)
    feas = p.locator("text=/^(Fits\\.|Does not fit|No study time)/").first.inner_text()
    ok(10, feas.startswith("Fits") or feas.startswith("Does not fit"), f"the simulation says whether it fits before anything is saved: '{feas}'")
    ok(10, (S(p, "plans") or []) == [], "nothing is saved during the simulation")
    p.screenshot(path=SHOTS + "07-plan-new.png", full_page=True)
    p.get_by_role("button", name="Generate plan").click(); p.wait_for_timeout(700)
    ok(10, (S(p, "plans") or []) == [] and dlg(p).get_by_text("added to your calendar", exact=False).count() == 1, "Generate plan asks for confirmation first, and nothing is saved yet")
    dlg(p).get_by_role("button", name=re.compile(r"^(Confirm and schedule|Schedule anyway)$")).click(); p.wait_for_timeout(900)
    plan = S(p, "plans")[0]
    pid = plan["id"]
    ok(9, plan["availability"]["weekdayMin"] == [0, 180, 120, 90, 120, 150, 60], f"different daily limits saved: {plan['availability']['weekdayMin']} (Sun..Sat, minutes)")
    ok(8, plan["originalStart"] == "2027-01-11" and plan["originalEnd"] == "2027-02-09", f"stored dates {plan['originalStart']} to {plan['originalEnd']}")
    ts = tasks_of(p, pid)
    per = {}
    for t in ts:
        per[t["date"]] = per.get(t["date"], 0) + t["estimateMin"]
    cap = plan["availability"]["weekdayMin"]
    over = [(dd, mm) for dd, mm in per.items() if dd <= plan["currentEnd"] and mm > cap[dt.date.fromisoformat(dd).isoweekday() % 7]]
    ok(11, len(ts) > 20 and not any(dt.date.fromisoformat(t["date"]).isoweekday() == 7 for t in ts), f"schedule generated: {len(ts)} tasks, none on Sundays (rest)")
    ok(9, not over, f"no day holds more than its limit{'; over: ' + str(over[:3]) if over else ''}")
    ok(11, min(t["date"] for t in ts) == "2027-01-11", "work starts on the chosen start date")

    # 12. Move a task to another date (before the plan starts, from the day view of its first day).
    go(p, f"#/planner/{pid}?tab=day&date=2027-01-11", 1200)
    first = sorted([t for t in tasks_of(p, pid) if t["date"] == "2027-01-11"], key=lambda t: t["title"])
    t1, t2 = first[0], first[-1] if len(first) > 1 else None
    menu_task(p, t1["title"][:25], "Move to another day…")
    dlg(p).get_by_label("Date").fill("2027-01-13")
    dlg(p).get_by_role("button", name="Move").click(); p.wait_for_timeout(500)
    mv = next(t for t in tasks_of(p, pid) if t["id"] == t1["id"])
    ok(12, mv["date"] == "2027-01-13" and mv["originalDate"] == "2027-01-11" and mv.get("pinned") and mv["moves"][0]["from"] == "2027-01-11", "task moved from Jan 11 to Jan 13: new date, original date kept, move recorded")
    go(p, f"#/planner/{pid}?tab=week&date=2027-01-11", 1200)
    p.screenshot(path=SHOTS + "12-week.png")

    # Plan starts: Monday 11 January.
    day(p, 2027, 1, 11)
    go(p, f"#/planner/{pid}?tab=day&date=2027-01-11", 1200)
    # 13. Partial completion.
    t2 = sorted([t for t in tasks_of(p, pid) if t["date"] == "2027-01-11" and t["status"] == "pending"], key=lambda t: -t["estimateMin"])[0]
    menu_task(p, t2["title"][:25], "Record progress…")
    dlg(p).get_by_label("Percent done").fill("40")
    dlg(p).get_by_role("button", name="Save").click(); p.wait_for_timeout(500)
    t2n = next(t for t in tasks_of(p, pid) if t["id"] == t2["id"])
    ok(13, t2n["status"] == "partial" and t2n["doneMin"] == round(t2["estimateMin"] * 0.4), f"partial completion: {t2n['doneMin']} of {t2['estimateMin']} min (40%), status partial")

    # 14-15. Timer: start, pause, resume, finish; workload and actual time kept apart.
    t3 = next(t for t in tasks_of(p, pid) if t["date"] == "2027-01-11" and t["status"] == "pending")
    row = p.locator("main li", has=p.locator(f"input[aria-label^='Mark done: {q(t3['title'][:25])}']")).first
    row.hover(); row.get_by_role("button", name="Start timer").click(); p.wait_for_timeout(500)
    ok(14, S(p, "timer") is not None and S(p, "timer")["taskId"] == t3["id"], "timer started on a task")
    p.clock.set_system_time(at(2027, 1, 11, 9, 50)); p.wait_for_timeout(1200)
    p.get_by_role("button", name="Pause timer").click(); p.wait_for_timeout(300)
    p.clock.set_system_time(at(2027, 1, 11, 10, 20)); p.wait_for_timeout(600)
    p.reload(); p.wait_for_timeout(1200)
    ok(14, S(p, "timer")["runningSince"] is None and round(S(p, "timer")["accumulatedMs"] / 60000) == 50, "paused at 50 minutes; the pause survives a refresh")
    p.get_by_role("button", name="Resume timer").click(); p.wait_for_timeout(300)
    p.clock.set_system_time(at(2027, 1, 11, 11, 0)); p.wait_for_timeout(1200)
    p.get_by_role("button", name="Finish session").click(); p.wait_for_timeout(400)
    mins = dlg(p).get_by_label("Actual minutes").input_value()
    dlg(p).get_by_label("Completed").check()
    dlg(p).get_by_role("button", name="Record session").click(); p.wait_for_timeout(600)
    ses = S(p, "sessions")[-1]
    t3n = next(t for t in tasks_of(p, pid) if t["id"] == t3["id"])
    ok(14, mins == "90" and ses["minutes"] == 90 and S(p, "timer") is None, f"finished: 90 minutes recorded (50 before the pause + 40 after; dialog showed {mins})")
    ok(15, t3n["status"] == "done" and t3n["doneMin"] == t3["estimateMin"] and ses["taskId"] == t3["id"], f"the task counts its {t3['estimateMin']}-minute estimate as done workload; the 90 minutes are study time")
    hdr = p.locator("main").inner_text()
    ok(15, re.search(r"Time studied|studied", hdr) is not None, "the day view shows study time separately from the planned estimate")

    # 16-17. Pause for three days: paused days are not missed.
    p.get_by_role("button", name="Pause", exact=True).click(); p.wait_for_timeout(300)
    dlg(p).get_by_text("For a number of days").click()
    dlg(p).get_by_label("Days to pause").fill("3")
    dlg(p).get_by_role("button", name="Pause plan").click(); p.wait_for_timeout(600)
    pl = plan_of(p, pid)
    ok(16, pl["status"] == "paused" and pl["pauses"][-1]["start"] == "2027-01-11" and pl["pauses"][-1]["end"] == "2027-01-13", f"paused for three days: {pl['pauses'][-1]['start']} to {pl['pauses'][-1].get('end')}")
    day(p, 2027, 1, 14)
    go(p, f"#/planner/{pid}?tab=day&date=2027-01-14", 1200)
    ok(17, p.get_by_role("button", name="Handle missed work").count() == 0, "after the pause, nothing on the paused days counts as missed (no missed-work prompt)")
    go(p, f"#/planner/{pid}?tab=review", 1200)
    ok(17, p.locator("section:has(h3:text('By day')) td:text('Missed')").count() == 0, "the weekly review shows no missed days for the paused days")

    # 18. Resume with the deadline shifted.
    go(p, f"#/planner/{pid}?tab=day&date=2027-01-14", 1000)
    end_before = plan_of(p, pid)["currentEnd"]
    p.get_by_role("button", name="Resume…").first.click(); p.wait_for_timeout(500)
    dlg(p).get_by_text("Continue with the schedule shifted").click()
    dlg(p).get_by_role("button", name="Resume").click(); p.wait_for_timeout(800)
    pl = plan_of(p, pid)
    open_paused = [t for t in tasks_of(p, pid) if t["status"] in ("pending", "partial") and "2027-01-11" <= t["date"] <= "2027-01-13"]
    ok(18, pl["status"] == "active" and pl["currentEnd"] > end_before and not open_paused, f"resumed, schedule shifted: deadline {end_before} -> {pl['currentEnd']}, nothing left on the paused days")

    # 19. Resume keeping the deadline.
    p.get_by_role("button", name="Pause", exact=True).click(); p.wait_for_timeout(300)
    dlg(p).get_by_text("For today only").click()
    dlg(p).get_by_role("button", name="Pause plan").click(); p.wait_for_timeout(500)
    day(p, 2027, 1, 15)
    go(p, f"#/planner/{pid}?tab=day&date=2027-01-15", 1000)
    end_before = plan_of(p, pid)["currentEnd"]
    p.get_by_role("button", name="Resume…").first.click(); p.wait_for_timeout(500)
    dlg(p).get_by_text("Keep the deadline").click()
    dlg(p).get_by_role("button", name="Resume").click(); p.wait_for_timeout(800)
    pl = plan_of(p, pid)
    opn = [t for t in tasks_of(p, pid) if t["status"] in ("pending", "partial")]
    ok(19, pl["currentEnd"] == end_before and min(t["date"] for t in opn) >= "2027-01-15", f"resumed keeping the deadline ({end_before}); remaining work from today")

    # 20. Resume from a chosen date, and with a new duration.
    p.get_by_role("button", name="Pause", exact=True).click(); p.wait_for_timeout(300)
    dlg(p).get_by_text("Until I resume it").click()
    dlg(p).get_by_role("button", name="Pause plan").click(); p.wait_for_timeout(500)
    day(p, 2027, 1, 18)
    go(p, f"#/planner/{pid}?tab=day&date=2027-01-18", 1000)
    p.get_by_role("button", name="Resume…").first.click(); p.wait_for_timeout(500)
    dlg(p).get_by_text("Resume from a date").click()
    dlg(p).get_by_label("Resume on").fill("2027-01-20")
    dlg(p).get_by_role("button", name="Resume").click(); p.wait_for_timeout(800)
    opn = [t for t in tasks_of(p, pid) if t["status"] in ("pending", "partial")]
    ok(20, min(t["date"] for t in opn) >= "2027-01-20", f"resumed from a chosen date: remaining work starts {min(t['date'] for t in opn)}")
    p.get_by_role("button", name="Pause", exact=True).click(); p.wait_for_timeout(300)
    dlg(p).get_by_text("For today only").click()
    dlg(p).get_by_role("button", name="Pause plan").click(); p.wait_for_timeout(500)
    day(p, 2027, 1, 19)
    go(p, f"#/planner/{pid}?tab=day&date=2027-01-19", 1000)
    p.get_by_role("button", name="Resume…").first.click(); p.wait_for_timeout(500)
    dlg(p).get_by_text("Resume with a new duration").click()
    dlg(p).get_by_label("New duration in days").fill("25")
    dlg(p).get_by_role("button", name="Resume").click(); p.wait_for_timeout(800)
    pl = plan_of(p, pid)
    ok(20, pl["currentEnd"] == "2027-02-12", f"resumed with a new duration of 25 days from Jan 19: deadline {pl['currentEnd']} (both ends counted)")

    # 21. Miss a study day, then spread the missed work over the coming week.
    day(p, 2027, 1, 21)
    go(p, f"#/planner/{pid}?tab=day&date=2027-01-21", 1200)
    ok(21, p.get_by_role("button", name="Handle missed work").count() >= 1, "a missed study day shows the missed-work prompt")
    p.get_by_role("button", name="Handle missed work").first.click(); p.wait_for_timeout(500)
    dlg(p).get_by_text("Spread it across the coming week").click(); p.wait_for_timeout(300)
    dlg(p).get_by_role("button", name="Apply").click(); p.wait_for_timeout(800)
    overdue = [t for t in tasks_of(p, pid) if t["status"] in ("pending", "partial") and t["date"] < "2027-01-21"]
    ok(21, not overdue and len(S(p, "missed")) >= 1 and S(p, "missed")[-1]["resolution"] == "spread-week", f"missed work spread over the coming week; record kept ({S(p, 'missed')[-1]['dates']})")

    # 22. A planned holiday.
    end_before = plan_of(p, pid)["currentEnd"]
    change(p, "Breaks…"); p.wait_for_timeout(400)
    dlg(p).get_by_label("First day").fill("2027-01-25"); dlg(p).get_by_label("Last day").fill("2027-01-26")
    dlg(p).get_by_label("Label (optional)").fill("Republic Day trip")
    dlg(p).get_by_text("Extend the deadline by the study days the break takes").click()
    dlg(p).get_by_role("button", name="Add break").click(); p.wait_for_timeout(800)
    pl = plan_of(p, pid)
    on_break = [t for t in tasks_of(p, pid) if t["status"] != "done" and "2027-01-25" <= t["date"] <= "2027-01-26"]
    ok(22, not on_break and pl["breaks"][-1]["label"] == "Republic Day trip" and pl["currentEnd"] > end_before, f"holiday Jan 25-26: no work scheduled on it, deadline {end_before} -> {pl['currentEnd']}")

    # 25-26. Timed work for calibration, then the weekly review.
    todays = sorted([t for t in tasks_of(p, pid) if t["date"] >= "2027-01-21" and t["status"] == "pending" and t["kind"] == "reading"], key=lambda t: t["date"])[:3]
    for t in todays:
        go(p, f"#/planner/{pid}?tab=day&date={t['date']}", 1000)
        menu_task(p, t["title"][:25], "Log time…")
        dlg(p).get_by_label("Time studied (h:mm)").fill(f"{(t['estimateMin'] * 2) // 60}:{(t['estimateMin'] * 2) % 60:02d}")
        dlg(p).get_by_role("button", name="Log time").click(); p.wait_for_timeout(400)
        p.locator(f"main input[aria-label='Mark done: {q(t['title'])}']").first.check(); p.wait_for_timeout(300)
    ses_all = S(p, "sessions")
    timed = [t for t in S(p, "planTasks") if t["status"] == "done" and any(x.get("taskId") == t["id"] for x in ses_all)]
    print("   debug: reading tasks on Jan 21:", len(todays), "| done tasks with sessions:", [(t["kind"], t["estimateMin"], sum(x["minutes"] for x in ses_all if x.get("taskId") == t["id"]), t["createdAt"][:19]) for t in timed])
    day(p, 2027, 1, 25)
    go(p, f"#/planner/{pid}?tab=review", 1300)
    p.get_by_label("Week to review").select_option("2027-01-18"); p.wait_for_timeout(600)
    sugg = p.locator("section:has(h3:text('Suggested changes'))")
    texts = sugg.locator("p.text-\\[13px\\]").all_inner_texts()
    ok(25, p.locator("section:has(h3:text('What happened')) li").count() >= 2, f"weekly review of Jan 18-24: findings and {len(texts)} suggestions")
    if p.get_by_role("button", name="Save review").count():
        p.get_by_role("button", name="Save review").click(); p.wait_for_timeout(500)
    ok(25, any(r["weekStart"] == "2027-01-18" for r in S(p, "reviews")), "review saved to the history")
    ok(26, any("Reading" in t and "%" in t for t in texts) or any("estimate" in t for t in texts), f"calibration suggestion offered from the timed work: {[t[:70] for t in texts if 'Reading' in t or 'estimate' in t][:2]}")
    go(p, "#/analytics", 1500)
    p.locator("summary", has_text="Estimates and actual time").click(); p.wait_for_timeout(400)
    cal = p.locator("details", has=p.locator("summary", has_text="Estimates and actual time"))
    ok(26, cal.get_by_role("button", name="Approve").count() >= 1, "Progress lists the calibration suggestion with Approve and Dismiss")
    cal.get_by_role("button", name="Approve").first.click(); p.wait_for_timeout(600)
    calib = S(p, "calibration") or {}
    ok(26, (calib.get("reading") or {}).get("factor", 1) > 1 or any(len(m["estimates"]) > 1 for m in S(p, "topicMeta").values()), f"approved: reading pace {calib.get('reading', {}).get('factor')}; original estimates kept")
    p.screenshot(path=SHOTS + "26-analytics.png", full_page=True)

    # 27. Duplicate a plan.
    go(p, f"#/planner/{pid}", 1000)
    change(p, "Duplicate…"); p.wait_for_timeout(400)
    dlg(p).get_by_label("Name").fill("Semester push, copy")
    dlg(p).get_by_role("button", name="Duplicate").click(); p.wait_for_timeout(900)
    dup = next(x for x in S(p, "plans") if x["name"] == "Semester push, copy")
    dts = tasks_of(p, dup["id"])
    ok(27, len(dts) > 0 and all(t["doneMin"] == 0 for t in dts) and dup["scope"] == plan_of(p, pid)["scope"], f"duplicate: same selection, {len(dts)} fresh tasks, no progress copied")

    # 32. Work in one plan does not touch another.
    before_dup = json.dumps(sorted(tasks_of(p, dup["id"]), key=lambda t: t["id"]))
    t_any = next(t for t in sorted(tasks_of(p, pid), key=lambda t: t["date"]) if t["status"] == "pending" and t["date"] >= "2027-01-27")
    go(p, f"#/planner/{pid}?tab=day&date={t_any['date']}", 1000)
    menu_task(p, t_any["title"][:25], "Move to another day…")
    dlg(p).get_by_label("Date").fill("2027-02-01"); dlg(p).get_by_role("button", name="Move").click(); p.wait_for_timeout(500)
    ok(32, json.dumps(sorted(tasks_of(p, dup["id"]), key=lambda t: t["id"])) == before_dup, "moving a task in one plan leaves the other plan's tasks exactly as they were")

    # 31. Workload is never counted twice: the same topic finished in two plans counts once.
    def completed_stat():
        go(p, "#/dashboard", 1000)
        lab = p.get_by_text("Workload completed", exact=True).first
        return lab.locator("xpath=following-sibling::div[1]").inner_text() + " | " + lab.locator("xpath=following-sibling::div[2]").inner_text()
    main_keys = {t["itemKey"] for t in tasks_of(p, pid) if t["status"] == "pending" and (t.get("itemKey") or "").startswith("topic:")}
    dup_keys = {t["itemKey"] for t in tasks_of(p, dup["id"]) if t["status"] == "pending" and (t.get("itemKey") or "").startswith("topic:")}
    key = sorted(main_keys & dup_keys)[0]
    tmeta = S(p, "topicMeta")
    est = tmeta[key[6:]]["estimates"][-1]["min"]
    def finish_all(plan_id):
        for t in [t for t in tasks_of(p, plan_id) if t.get("itemKey") == key and t["status"] != "done"]:
            go(p, f"#/planner/{plan_id}?tab=day&date={t['date']}", 900)
            p.locator(f"main input[aria-label='Mark done: {q(t['title'])}']").first.check(); p.wait_for_timeout(300)
    before_first = completed_stat()
    finish_all(pid)
    after_first = completed_stat()
    finish_all(dup["id"])
    after_second = completed_stat()
    ok(31, before_first != after_first and after_first == after_second, f"workload completed: {before_first} -> {after_first} after the first plan, unchanged after the second ({after_second})")
    go(p, f"#/topics/{key[6:]}", 1200)
    ok(31, S(p, "progress")[key[6:]]["status"] == "completed" and "200%" not in p.locator("main").inner_text(), "the topic shows as completed once, not beyond 100%")
    raw = S(p, "itemProgress")[key]["doneMin"]
    print(f"   note: stored contributions {raw:.0f} min; every total reads them capped at the topic's {est} min, so undoing one plan's work stays exact")

    # 24. Continue the duplicate with its remaining workload.
    go(p, f"#/planner/{dup['id']}", 1000)
    rem_before = sum(t["estimateMin"] - t["doneMin"] for t in tasks_of(p, dup["id"]) if t["status"] != "skipped")
    change(p, "Restart or continue…"); p.wait_for_timeout(500)
    dlg(p).get_by_text("Continue with the remaining workload").click(); p.wait_for_timeout(500)
    dlg(p).get_by_role("button", name="Continue plan").click(); p.wait_for_timeout(900)
    dupn = plan_of(p, dup["id"])
    new_total = sum(t["estimateMin"] for t in tasks_of(p, dup["id"]))
    ok(24, len(dupn["versions"]) == 2 and dupn["versions"][-1]["reason"] == "continue" and new_total <= rem_before + 5 and all(t["status"] == "pending" for t in tasks_of(p, dup["id"])), f"continued: version 2 schedules only the remaining {new_total} min (was {rem_before} min left)")

    # 23. Restart the main plan; history stays.
    sessions_before = len(S(p, "sessions"))
    done_before = [t["id"] for t in tasks_of(p, pid) if t["status"] == "done"]
    go(p, f"#/planner/{pid}", 1000)
    change(p, "Restart or continue…"); p.wait_for_timeout(500)
    dlg(p).get_by_text("Restart from the beginning").click()
    dlg(p).get_by_text("I understand the new version starts from zero").click()
    dlg(p).get_by_role("button", name="Restart plan").click(); p.wait_for_timeout(900)
    pln = plan_of(p, pid)
    all_tasks = S(p, "planTasks")
    ok(23, pln["versions"][-1]["reason"] == "restart" and all(any(t["id"] == i for t in all_tasks) for i in done_before) and len(S(p, "sessions")) == sessions_before, f"restarted: version {pln['versions'][-1]['n']} begins; {len(done_before)} completed tasks and all {sessions_before} sessions kept in history")
    ok(23, all(t["doneMin"] == 0 for t in tasks_of(p, pid)), "the new version starts at 0%")

    # 28. Original against revised schedule.
    go(p, f"#/planner/{pid}?tab=history", 1300)
    hist = p.locator("main").inner_text()
    ok(28, "Planned, revised and actual" in hist and "Version 1" in hist and p.get_by_label("Version to compare with").count() == 1, "history compares a version's original schedule with the schedule now and what was done")
    p.screenshot(path=SHOTS + "28-history.png", full_page=True)

    # 30. Refresh: everything persists.
    keys = ["subjects", "syllabi", "topicMeta", "resources", "plans", "planTasks", "sessions", "reviews", "missed", "calibration", "itemProgress"]
    snap = {k: S(p, k) for k in keys}
    p.reload(); p.wait_for_timeout(1500)
    ok(30, all(S(p, k) == snap[k] for k in keys), "after a refresh every kind of data is exactly as before")

    # 29. Export and restore.
    go(p, "#/settings", 1000)
    with p.expect_download() as dl:
        p.locator("#data").get_by_role("button", name=re.compile("^Download")).first.click()
    path = dl.value.path()
    backup = json.load(open(path))
    ok(29, backup.get("app") == "studyhub" and len(backup["data"]["plans"]) == len(snap["plans"]), f"backup downloaded: {len(backup['data']['plans'])} plans, {len(backup['data']['planTasks'])} tasks, {len(backup['data']['sessions'])} sessions")
    p.get_by_role("button", name="Reset…").click(); p.wait_for_timeout(1200)
    dlg(p).get_by_text("Delete all my data").first.click()
    dlg(p).get_by_label("to confirm", exact=False).fill("DELETE")
    dlg(p).get_by_role("button", name="Delete all my data").click(); p.wait_for_timeout(3000)
    ok(29, (S(p, "plans") or []) == [] and all(r["id"].startswith("res-adc-gate") for r in S(p, "resources") or []), "reset: plans and added resources gone; only the site's own playlist stays")
    with p.expect_file_chooser() as fc:
        p.get_by_role("button", name="Choose file").click()
    fc.value.set_files(path); p.wait_for_timeout(700)
    warn = dlg(p).inner_text()
    ok(29, "checks out" in warn and "replaced" in warn, "restore checks the file and warns before replacing")
    dlg(p).get_by_role("button", name="Replace and restore").click(); p.wait_for_timeout(900)
    ok(29, all(S(p, k) == snap[k] for k in ["plans", "planTasks", "sessions", "resources", "reviews", "topicMeta"]), "restored: plans, tasks, sessions, resources, reviews and estimates back exactly")

    # 34. Desktop and phone layouts.
    for r, name in [("#/", "home"), ("#/dashboard", "dashboard"), (f"#/planner/{pid}?tab=week", "week"), ("#/analytics", "analytics")]:
        go(p, r, 1200); p.screenshot(path=SHOTS + f"34-desktop-{name}.png")
    ph = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, timezone_id="UTC")
    q = ph.new_page(); att(q, "phone")
    q.clock.install(time=at(2027, 1, 25)); q.clock.resume()
    go(q, "#/settings", 800)
    with q.expect_file_chooser() as fc:
        q.get_by_role("button", name="Choose file").click()
    fc.value.set_files(path); q.wait_for_timeout(600)
    dlg(q).get_by_role("button", name="Replace and restore").click(); q.wait_for_timeout(900)
    overflow = []
    for r in ["#/", "#/dashboard", "#/subjects", "#/subjects/os", "#/topics", "#/resources", f"#/planner/{pid}", f"#/planner/{pid}?tab=week", f"#/planner/{pid}?tab=month", f"#/planner/{pid}?tab=review", f"#/planner/{pid}?tab=history", "#/planner/new", "#/analytics", "#/settings", "#/questions"]:
        go(q, r, 900)
        w = q.evaluate("() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]")
        if w[0] > w[1] + 1:
            # Name the widest element, to say what to fix.
            culprit = q.evaluate("() => { const cw = document.documentElement.clientWidth; let best = null; for (const el of document.querySelectorAll('main *')) { const r = el.getBoundingClientRect(); if (r.right > cw + 1 && (!best || el.contains(best) === false)) best = el } return best ? best.tagName + '.' + String(best.className).slice(0, 80) + ' ' + (best.textContent || '').slice(0, 60) : '' }")
            overflow.append((r, w, culprit))
    ok(34, not overflow, f"phone (390 px): no page wider than the screen{'; ' + str(overflow) if overflow else ''}")
    for r, name in [("#/dashboard", "dashboard"), (f"#/planner/{pid}", "planner"), ("#/analytics", "analytics")]:
        go(q, r, 1000); q.screenshot(path=SHOTS + f"34-phone-{name}.png")
    b.close()

real = [e for e in errs if "Failed to load resource" not in e]
print("console errors:", real[:8])
print(f"\n{len(fails)} FAILED:\n" + "\n".join(fails) if fails else "\nALL PASSED")
raise SystemExit(1 if fails else 0)
