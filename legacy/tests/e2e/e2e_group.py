"""Owner and students: members, announcements, shared courses, assigned tests, account deletion (mock Supabase)."""
import json, os, sys, urllib.request
from playwright.sync_api import sync_playwright

APP = "http://localhost:4174/"
API = "http://127.0.0.1:54329"
fails = []
errs = []


def ok(c, m):
    print(("ok   " if c else "FAIL ") + m)
    if not c:
        fails.append(m)


def sql(q, params=None):
    req = urllib.request.Request(API + "/test/sql", data=json.dumps({"sql": q, "params": params or []}).encode(), headers={"content-type": "application/json"}, method="POST")
    return json.loads(urllib.request.urlopen(req).read())["rows"]


def person(b, email, pw, width=1280):
    p = b.new_context(viewport={"width": width, "height": 860}).new_page()
    p.on("pageerror", lambda e: errs.append(f"{email}: {str(e)[:150]}"))
    p.goto(APP)
    p.get_by_label("E-mail").fill(email)
    p.get_by_label("Password").fill(pw)
    p.get_by_role("button", name="Sign in").click()
    # Wide screens show it in the sidebar, phones in the top bar; only one of the two is on screen.
    p.locator("a[aria-label^='Synced']:visible").wait_for(timeout=40000)
    return p


with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.environ.get("CHROME") or "/usr/bin/google-chrome", args=["--no-sandbox"])

    # ---- the owner
    me = person(b, "me@example.com", "garden-pass-1")
    nav = me.get_by_role("navigation", name="Sections")
    nav.get_by_role("link", name="Group").click()
    me.get_by_role("tab", name="Members").click()
    me.get_by_label("E-mail to invite").fill("New@Example.com")
    me.get_by_role("button", name="Add to the list").click()
    row = me.get_by_role("row").filter(has_text="new@example.com")
    row.wait_for()
    ok("Not joined" in row.inner_text(), "the owner adds someone, shown as not joined yet")
    ok("Authentication" in me.locator("main").inner_text(), "and is told the e-mail invitation is sent from Supabase")
    row.get_by_role("button", name="Remove").click()
    me.get_by_role("dialog").get_by_role("button", name="Remove").click()
    row.wait_for(state="detached")
    ok(sql("select count(*)::int as n from public.allowed_emails")[0]["n"] == 2, "and removes them")

    me.get_by_role("tab", name="Announcements").click()
    me.get_by_label("Title").fill("Mid-semester tests")
    me.get_by_label("Message").fill("They start on the 3rd. ![x](https://tracker.example/p.png)")
    me.get_by_role("button", name="Post").click()
    me.get_by_role("heading", name="Mid-semester tests").wait_for()
    ok(True, "the owner posts an announcement")

    me.get_by_role("tab", name="Courses").click()
    me.get_by_label("Subject to share").select_option(label="Operating Systems")
    me.get_by_role("button", name="Share this subject").click()
    me.get_by_test_id("shared-course").wait_for()
    ok("Operating Systems" in me.get_by_test_id("shared-course").inner_text(), "and shares a subject's syllabus")

    me.get_by_role("tab", name="Tests").click()
    me.get_by_label("Test title").fill("Scheduling quiz")
    me.get_by_label("Question 1", exact=True).fill("Which is non-preemptive?")
    me.get_by_label("Options for question 1").fill("Round robin\nFCFS")
    me.get_by_label("Right option for question 1").select_option(label="FCFS")
    me.get_by_role("button", name="Add a question").click()
    me.get_by_label("Question 2", exact=True).fill("Which can starve long jobs?")
    me.get_by_label("Options for question 2").fill("SJF\nFCFS")
    me.get_by_label("Right option for question 2").select_option(label="SJF")
    me.get_by_role("button", name="Set the test").click()
    me.get_by_test_id("test-card").wait_for()
    ok(sql("select count(*)::int as n from public.assignments")[0]["n"] == 1, "and sets a test")

    # ---- a student
    fr = person(b, "friend@example.com", "friend-pass-2", width=390)
    fr.set_viewport_size({"width": 360, "height": 860})
    box = fr.locator("a[aria-label^='Synced']:visible").bounding_box()
    ok(box["width"] >= 44 and box["height"] >= 44, f"on a phone the sync status is big enough to tap ({box['width']:.0f}x{box['height']:.0f})")
    ok(fr.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), "and the top bar fits a 360px screen")
    fr.get_by_test_id("group-panel").wait_for()
    ok("Mid-semester tests" in fr.get_by_test_id("group-panel").inner_text() and "1 test to take" in fr.get_by_test_id("group-panel").inner_text(), "a student's dashboard shows the announcement and the waiting test")
    fr.get_by_test_id("group-panel").get_by_role("link", name="Open Group").click()
    fr.get_by_role("heading", name="Mid-semester tests").wait_for()
    ok(fr.get_by_role("tab", name="Members").count() == 0 and fr.get_by_label("Message").count() == 0, "no member list or posting form for a student")
    ok(fr.locator("[data-remote-img]").count() == 1, "outside pictures in an announcement wait to be asked for")

    fr.get_by_role("tab", name="Courses").click()
    fr.get_by_test_id("shared-course").get_by_role("button", name="Add to my subjects").click()
    fr.wait_for_timeout(2000)
    subjects = fr.evaluate("JSON.parse(localStorage.getItem('studyhub.v1.subjects'))")
    new = subjects[-1]
    before = len([s for s in subjects if s["name"] == "Operating Systems"]) - 1
    syl = fr.evaluate("id => JSON.parse(localStorage.getItem('studyhub.v1.syllabi'))[id]", new["id"])
    ok(before == 1 and new["name"] == "Operating Systems" and syl and sum(len(u["topics"]) for u in syl["units"]) > 5, "a shared course becomes a subject of their own, with its topics")

    fr.get_by_role("tab", name="Tests").click()
    card = fr.get_by_test_id("test-card")
    ok(card.get_by_role("button", name="Submit answers").is_disabled(), "cannot submit an unfinished test")
    card.get_by_role("radio", name="FCFS").first.check()
    card.get_by_role("radio", name="FCFS").nth(1).check()
    card.get_by_role("button", name="Submit answers").click()
    fr.get_by_role("dialog").get_by_role("button", name="Submit").click()
    fr.get_by_text("Your score: 1 of 2").wait_for()
    ok(card.get_by_role("button", name="Submit answers").count() == 0, "marked once: 1 of 2, no second attempt")
    ok(fr.evaluate("document.documentElement.scrollWidth") <= 390, "fits a phone")

    me.reload()
    me.get_by_role("tab", name="Tests").click()
    me.get_by_text("friend@example.com").wait_for()
    ok("1 of 2" in me.get_by_test_id("test-card").inner_text(), "the owner sees the result")

    # ---- the student deletes the account
    fr.goto(APP + "#/settings")
    box = fr.locator("#account")
    box.get_by_role("button", name="Delete my account").click()
    dialog = fr.get_by_role("dialog")
    dialog.get_by_label("Your password").fill("friend-pass-2")
    ok(dialog.get_by_role("button", name="Delete for good").is_disabled(), "deleting asks for the word as well as the password")
    dialog.get_by_label("Type delete to confirm").fill("delete")
    dialog.get_by_label("Your password").fill("wrong-one")
    dialog.get_by_role("button", name="Delete for good").click()
    fr.wait_for_timeout(1500)
    ok(sql("select count(*)::int as n from auth.users where email = 'friend@example.com'")[0]["n"] == 1, "a wrong password deletes nothing")
    dialog.get_by_label("Your password").fill("friend-pass-2")
    dialog.get_by_role("button", name="Delete for good").click()
    fr.get_by_role("button", name="Sign in").wait_for(timeout=15000)
    left = sql("select (select count(*) from auth.users where email = 'friend@example.com')::int as u, (select count(*) from public.subjects where user_id = '22222222-2222-4222-8222-222222222222')::int as s")[0]
    ok(left == {"u": 0, "s": 0}, f"the account and its data are gone {left}")
    ok(sql("select count(*)::int as n from public.subjects")[0]["n"] > 0, "the owner's data is untouched")
    ok(not errs, f"no page errors {errs[:3]}")
    b.close()

print("ALL PASSED" if not fails else f"{len(fails)} FAILED")
sys.exit(1 if fails else 0)
