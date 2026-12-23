"""End-to-end: sign-in, sync, persistence across refresh / sign-out / devices, privacy (mock Supabase on 54329)."""
import datetime as dt, json, os, re, urllib.request
from playwright.sync_api import sync_playwright

APP = "http://localhost:4174/"
API = "http://127.0.0.1:54329"
fails = []
errs = []


def ok(c, m):
    print(("ok   " if c else "FAIL ") + m)
    if not c:
        fails.append(m)


def api(path, body=None):
    req = urllib.request.Request(API + path, data=json.dumps(body).encode() if body is not None else None, headers={"content-type": "application/json"}, method="POST" if body is not None else "GET")
    return json.loads(urllib.request.urlopen(req).read() or b"{}")


def count(table, email="me@example.com"):
    return api(f"/test/count?table={table}&email={email}")["n"]


def sql(q, params=None):
    return api("/test/sql", {"sql": q, "params": params or []})["rows"]


def wait_for(fn, ms=15000, step=250, page=None):
    import time
    end = time.time() + ms / 1000
    while time.time() < end:
        try:
            if fn():
                return True
        except Exception:
            pass
        time.sleep(step / 1000)
    return False


def att(p, tag):
    p.on("pageerror", lambda e: errs.append(f"{tag} pageerror: {e}"))
    p.on("console", lambda m: m.type == "error" and "ERR_TUNNEL" not in m.text and errs.append(f"{tag}: {m.text}"))


def sign_in(p, email, pw):
    p.get_by_label("E-mail").fill(email)
    p.get_by_label("Password").fill(pw)
    p.get_by_role("button", name="Sign in").click()


def synced(p):
    return p.locator("footer a[aria-label^='Synced']").count() > 0


def ls(p, key):
    return p.evaluate(f"() => JSON.parse(localStorage.getItem('studyhub.v1.{key}') || 'null')")


with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.environ.get("CHROME") or None, args=["--no-sandbox"])
    d1 = b.new_context(viewport={"width": 1280, "height": 860})
    p = d1.new_page(); att(p, "d1")
    p.goto(APP); p.wait_for_timeout(1500)
    ok(p.get_by_role("heading", name="CourseFlow").count() == 1 and p.locator("nav").count() == 0, "signed out: only the sign-in screen, no app or data")
    ok(p.get_by_text("by invitation only").count() == 1, "the sign-in screen says accounts are by invitation")

    sign_in(p, "me@example.com", "wrong"); p.wait_for_timeout(800)
    ok(p.get_by_role("alert").inner_text().startswith("That e-mail and password do not match"), "a wrong password is refused with a clear message")
    p.get_by_label("Password").fill("garden-pass-1"); p.get_by_role("button", name="Sign in").click()
    ok(wait_for(lambda: synced(p)), "signed in: the new account is set up and synced")
    ok(count("subjects") >= 5 and count("topics") > 50 and count("workload_estimates") > 50, f"the account received the subjects, {count('topics')} topics and their estimates")

    # The Course Planner's plan: an exam date set, saved to the account as one document.
    def set_exam(page, idx, days):
        page.goto(APP + "#/course-planner"); page.wait_for_timeout(1500)
        if page.get_by_role("button", name="Use the example plan").count():
            page.get_by_role("button", name="Use the example plan").click(); page.wait_for_timeout(700)
        page.get_by_role("button", name="Setup", exact=True).first.click(); page.wait_for_timeout(500)
        inputs = page.locator('input[type=date][aria-label^="Exam date"]')
        if inputs.count() == 0:
            page.get_by_text("Exam dates").first.click(); page.wait_for_timeout(300)
        inputs.nth(idx).fill((dt.date.today() + dt.timedelta(days=days)).isoformat()); page.wait_for_timeout(600)

    def exams(plan):
        return sorted(x["examDate"] for x in (plan or {}).get("engLibrary", []) if x.get("examDate"))

    set_exam(p, 0, 30)
    ok(wait_for(lambda: count("course_plan") == 1 and len(exams(sql("select state from public.course_plan")[0]["state"])) == 1), "the Course Planner plan and its exam date reached the database (one document)")
    plan_name = exams(ls(p, "coursePlan"))[0]

    # Questions from the books: all 7,443 are added once for the account and reach the database.
    plan_url = APP + "#/course-planner"
    ok(wait_for(lambda: count("questions") == 7443, 90000), f"the 7,443 book questions reached the database ({count('questions')})")
    ok(wait_for(lambda: count("playlist_videos") == 31, 30000), f"the ADC lecture playlist reached the database ({count('playlist_videos')} lectures)")
    tv = sql("select topic_ids, unit_id from public.playlist_videos where video_id = 'yt-fTDuDxDLgME'")
    ok(tv and tv[0]["topic_ids"] == ["adc-chat-u2-t1"] and tv[0]["unit_id"] == "adc-chat-u2", f"with each lecture's topic ({tv})")
    ok(sql("select count(*)::int as n from public.questions where type = 'book' and difficulty is null and unit_id is not null")[0]["n"] == 3825, "stored as book questions, not rated; the 3,825 syllabus ones linked to units")
    p.goto(plan_url); p.wait_for_timeout(1000)

    p.reload(); p.wait_for_timeout(2000)
    ok(wait_for(lambda: synced(p), 30000) and exams(ls(p, "coursePlan")) == [plan_name], "after a refresh: still signed in, the plan and its exam date are there")

    # Another device.
    d2 = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2)
    q = d2.new_page(); att(q, "d2")
    q.goto(APP); q.wait_for_timeout(1000)
    sign_in(q, "me@example.com", "garden-pass-1")
    ok(wait_for(lambda: synced(q) and exams(ls(q, "coursePlan")) == [plan_name]), "second device: signed in, the plan arrived")
    ok(wait_for(lambda: len(ls(q, "questions") or []) == 7443, 30000), "second device: the 7,443 book questions arrived, not added a second time")
    set_exam(q, 1, 12)
    ok(wait_for(lambda: len(exams(sql("select state from public.course_plan")[0]["state"])) == 2), "second device: another exam date, saved to the account")
    p.goto(APP + "#/settings#account"); p.wait_for_timeout(800)
    p.get_by_role("button", name="Sync now").click()
    ok(wait_for(lambda: len(exams(ls(p, "coursePlan"))) == 2), "first device: Sync now brings in the change from the second device")

    # Sign out: nothing of the data remains in the browser.
    p.get_by_role("button", name="Sign out", exact=True).click(); p.wait_for_timeout(300)
    p.locator("dialog[open]").get_by_role("button", name="Sign out", exact=True).click()
    ok(wait_for(lambda: p.get_by_role("heading", name="CourseFlow").count() == 1), "signed out: back to the sign-in screen")
    ok(wait_for(lambda: ls(p, "coursePlan") is None and ls(p, "sync.owner") is None), "signed out: the browser holds none of the data")

    # A friend on the same browser gets their own, separate account.
    sign_in(p, "friend@example.com", "friend-pass-2")
    ok(wait_for(lambda: synced(p)), "friend signed in on the same browser")
    ok(ls(p, "coursePlan") is None and count("course_plan", "friend@example.com") == 0 and count("course_plan") == 1, "the friend sees none of my plan; mine is untouched")
    # Access revoked: the friend can no longer write (or read) anything.
    api("/test/revoke", {"email": "friend@example.com"})
    set_exam(p, 0, 20)
    ok(wait_for(lambda: p.locator("footer a[aria-label^='Sync problem']").count() > 0, 12000), "after the owner removes the friend from the allow-list, the server refuses their changes")
    ok(count("course_plan", "friend@example.com") == 0, "nothing was written for the removed friend")

    # Sign-in with an e-mailed code, on the second device.
    q.goto(APP + "#/settings#account"); q.wait_for_timeout(800)
    q.get_by_role("button", name="Sign out", exact=True).click(); q.wait_for_timeout(300)
    q.locator("dialog[open]").get_by_role("button", name="Sign out", exact=True).click(); q.wait_for_timeout(800)
    q.get_by_role("button", name="Forgot your password? E-mail me a code").click()
    q.get_by_label("E-mail").fill("me@example.com"); q.get_by_role("button", name="Send the code").click(); q.wait_for_timeout(800)
    q.get_by_label("Code from the e-mail").fill("246810"); q.get_by_role("button", name="Sign in").click()
    ok(wait_for(lambda: synced(q) and len(exams(ls(q, "coursePlan"))) == 2), "signed in with an e-mailed code; data restored")

    # Someone not on the allow-list.
    d3 = b.new_context()
    r = d3.new_page(); att(r, "d3")
    r.goto(APP); r.wait_for_timeout(800)
    r.get_by_role("button", name="Forgot your password? E-mail me a code").click()
    r.get_by_label("E-mail").fill("stranger@example.com"); r.get_by_role("button", name="Send the code").click(); r.wait_for_timeout(800)
    ok("not allowed" in r.get_by_role("alert").inner_text(), "a stranger cannot get a sign-in code (no account can be created)")
    b.close()

info = api("/test/info")
ok("not allowed" in info["strangerRefused"], "the database refuses accounts for e-mails not on the allow-list")
real_errs = [e for e in errs if "Failed to load resource" not in e]
print("console errors:", real_errs[:6])
print(f"\n{len(fails)} FAILED" if fails else "\nALL PASSED")
raise SystemExit(1 if fails else 0)
