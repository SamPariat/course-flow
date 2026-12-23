"""Browser check of reset, undo, Restore and backups (local build at :4173): real counts before anything is cleared, a copy kept
first, undo from the message and from Settings, nothing cleared when no copy can be kept, the site's own content always there,
and one backup file for everything from every page."""
import json
from playwright.sync_api import sync_playwright

B = "http://localhost:4173/"
fails, errs = [], []


def ok(c, m):
    print(f"{'ok  ' if c else 'FAIL'} {m}")
    if not c:
        fails.append(m)


def S(p, k):
    return json.loads(p.evaluate("k => localStorage.getItem('studyhub.v1.' + k)", k) or "null")


def go(p, route, wait=1500):
    p.goto(B + route); p.wait_for_timeout(wait)


def watched(p):
    return sum(len(m) for m in ((S(p, "coursePlan") or {}).get("watched") or {}).values())


with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    p = b.new_context(viewport={"width": 1366, "height": 900}, accept_downloads=True, timezone_id="UTC").new_page()
    p.on("pageerror", lambda e: errs.append(str(e)))
    main, dlg = p.locator("main#main"), p.locator("dialog[open]")

    # --- before the planner is set up, the Classroom is not empty
    go(p, "#/classroom", 3500)
    ok(p.get_by_test_id("playlist-card").count() == 6, "before setup the Classroom lists five courses and Saket Sir's playlist")
    go(p, "#/classroom?r=plan%3Aos_full&v=L1", 2500)
    p.get_by_role("button", name="Mark watched").click(); p.wait_for_timeout(900)
    ok(watched(p) == 1 and S(p, "coursePlan").get("needsSetup") is True, "a lecture ticked before setup is kept")
    go(p, "#/course-planner", 2500)
    p.get_by_test_id("setup-wizard").get_by_role("button", name="Use the example plan").click(); p.wait_for_timeout(2000)
    ok(watched(p) == 1, "and setting the planner up keeps it")

    # --- some work of your own
    go(p, "#/classroom?r=plan%3Acn_full&v=L2", 2500)
    p.get_by_role("button", name="Mark watched").click(); p.wait_for_timeout(600)
    p.get_by_label("New note at this moment").fill("remember this"); p.get_by_role("button", name="Add note").click(); p.wait_for_timeout(700)
    os1 = S(p, "syllabi")["os"]["units"][0]["topics"][0]["id"]
    p.evaluate("""t => { const k = 'studyhub.v1.'; const now = new Date().toISOString();
        localStorage.setItem(k + 'progress', JSON.stringify({ [t]: { status: 'completed', completedAt: now } }));
        localStorage.setItem(k + 'attempts', JSON.stringify([{ id: 'a1', questionId: JSON.parse(localStorage.getItem(k + 'questions'))[0].id, at: now, response: '', result: 'correct', mode: 'bank' }])) }""", os1)
    p.reload(); p.wait_for_timeout(1500)
    minutes = sum(s["minutes"] for s in S(p, "sessions"))

    # --- the window
    go(p, "#/settings", 2500)
    p.get_by_role("button", name="Reset…").click(); p.wait_for_timeout(1500)
    text = dlg.inner_text()
    clears, keeps = dlg.get_by_role("region", name="Clears").inner_text(), dlg.get_by_role("region", name="Keeps").inner_text()
    ok(all(x in text for x in ("Start over", "New term", "Delete all my data", "30 days")), "the window offers three choices and says it can be undone")
    ok("Lecture ticks" in clears and "\n2" in clears and "Topic ticks" in clears and "Notes and bookmarks" in keeps and "\n1" in keeps, f"it shows real counts ({clears!r} / {keeps!r})")
    dlg.get_by_label("Clear in").select_option("cn"); p.wait_for_timeout(300)
    ok("\n1" in dlg.get_by_role("region", name="Clears").inner_text(), "the counts follow the subject chosen")
    dlg.get_by_label("Clear in").select_option("")
    dlg.get_by_role("button", name="Start over").click(); p.wait_for_timeout(1200)
    ok(watched(p) == 0 and not S(p, "progress") and not S(p, "attempts"), "Start over clears lecture ticks, topic ticks and answers")
    ok(sum(s["minutes"] for s in S(p, "sessions")) == minutes and any(l["notes"] for l in S(p, "classroom").values()), "and keeps study hours and notes")
    ok(len(S(p, "questions")) == 7443 and len(S(p, "syllabi")) == 5 and S(p, "resources")[0]["id"] == "res-adc-gate-academy-comm", "the site's own content is untouched")

    # --- undo from the message, after doing something new
    p.get_by_role("button", name="Undo").first.click(); p.wait_for_timeout(1200)
    ok(watched(p) == 2 and os1 in S(p, "progress") and len(S(p, "attempts")) == 1, "Undo in the message brings it all back")
    ok("Nothing was cleared" in main.inner_text(), "and the copy is used up")

    # --- delete everything, undone later from Settings
    p.get_by_role("button", name="Reset…").click(); p.wait_for_timeout(1000)
    dlg.get_by_text("Delete all my data").first.click()
    btn = dlg.get_by_role("button", name="Delete all my data")
    ok(btn.is_disabled(), "Delete all my data waits for the word DELETE")
    dlg.get_by_label("to confirm", exact=False).fill("DELETE"); btn.click(); p.wait_for_timeout(3000)
    ok(not S(p, "sessions") and not S(p, "classroom") and S(p, "coursePlan").get("needsSetup") is True, "everything of yours is gone")
    ok(len(S(p, "questions")) == 7443 and len(S(p, "syllabi")) == 5 and len(S(p, "resources")) == 1, "the site's content is still there")
    go(p, "#/classroom", 3000)
    ok(p.get_by_test_id("playlist-card").count() == 6, "and the Classroom still lists everything")
    go(p, "#/classroom?r=plan%3Aos_full&v=L5", 2500)
    p.get_by_role("button", name="Mark watched").click(); p.wait_for_timeout(700)
    go(p, "#/settings", 2000)
    p.get_by_role("button", name="Undo").first.click(); p.wait_for_timeout(1500)
    ok(watched(p) == 3 and sum(s["minutes"] for s in S(p, "sessions")) >= minutes and any(l["notes"] for l in S(p, "classroom").values()), f"Undo in Settings brings it back and keeps the lecture watched since ({watched(p)})")

    # --- no room for a copy: nothing is cleared
    p.evaluate("() => { indexedDB.open = () => { throw new Error('no room') } }")
    p.get_by_role("button", name="Reset…").click(); p.wait_for_timeout(1000)
    dlg.get_by_role("button", name="Start over").click(); p.wait_for_timeout(1000)
    ok("nothing was cleared" in dlg.inner_text() and watched(p) == 3, "when no copy can be kept, nothing is cleared and it says why")
    with p.expect_download() as dl:
        dlg.get_by_role("button", name="Download a backup, then clear").click()
    kept = json.load(open(dl.value.path())); p.wait_for_timeout(900)
    ok(watched(p) == 0 and sum(len(m) for m in kept["data"]["coursePlan"]["watched"].values()) == 3, "with a backup file saved instead, it clears")

    # --- one backup file for everything, from the planner too
    p.reload(); go(p, "#/course-planner", 2500)
    p.get_by_role("button", name="More").first.click(); p.wait_for_timeout(300)
    with p.expect_download() as dl:
        p.get_by_text("Download a full backup").click()
    saved = json.load(open(dl.value.path()))
    ok(saved.get("app") == "studyhub" and len(saved["data"]["syllabi"]) == 5 and saved["data"]["classroom"], "the planner's backup saves everything, not only the plan")
    full = "/tmp/e2e-reset-full.json"; json.dump(kept, open(full, "w"))
    p.locator("input[type=file][accept='.json']").set_input_files(full); p.wait_for_timeout(800)
    dlg.get_by_role("button", name="Replace and restore").click(); p.wait_for_timeout(1500)
    ok(watched(p) == 3, "and loads the full file")
    old = "/tmp/e2e-reset-plan.json"; plan = dict(S(p, "coursePlan")); plan["watched"] = {}; json.dump(plan, open(old, "w"))
    p.locator("input[type=file][accept='.json']").set_input_files(old); p.wait_for_timeout(800)
    ok("older Course Planner backup" in dlg.inner_text(), "an older planner-only file is recognised")
    dlg.get_by_role("button", name="Replace and restore").click(); p.wait_for_timeout(1500)
    ok(watched(p) == 0 and any(l["notes"] for l in S(p, "classroom").values()), "and replaces only the plan")
    p.get_by_role("button", name="More").first.click(); p.wait_for_timeout(300)
    p.get_by_text("Reset…", exact=True).click(); p.wait_for_timeout(1200)
    ok("Delete all my data" in dlg.inner_text(), "the planner's Reset opens the same window")
    dlg.get_by_role("button", name="Cancel").click()
    go(p, "#/settings", 1800)
    ok(main.get_by_text("Before a backup was restored").count() >= 1, "what a restored backup replaced can be undone too")

    # --- what the old reset deleted comes back with one click
    p.evaluate("""() => { const k = 'studyhub.v1.'; for (const s of ['syllabi', 'topicMeta', 'progress', 'notes', 'classroom']) localStorage.setItem(k + s, '{}');
        for (const s of ['questions', 'resources', 'sessions', 'attempts']) localStorage.setItem(k + s, '[]'); localStorage.setItem(k + 'coursePlan', 'null') }""")
    p.reload(); go(p, "#/", 2500)
    card = main.get_by_role("region", name="Missing content")
    ok(card.count() == 1 and "5 syllabi" in card.inner_text(), f"after the old reset the Dashboard offers to bring the content back ({card.inner_text()!r})")
    p.screenshot(path="tests/e2e/shots/restore-card.png")
    card.get_by_role("button", name="Restore").click(); p.wait_for_timeout(3500)
    ok(len(S(p, "syllabi")) == 5 and len(S(p, "questions")) == 7443 and len(S(p, "resources")[0]["videos"]) == 31 and card.count() == 0, "one click brings back 5 syllabi, 7,443 questions and 31 lectures, and the card goes")
    go(p, "#/classroom", 3000)
    ok(p.get_by_test_id("playlist-card").count() == 6, "with all six playlists in the Classroom")

    # --- phone
    m = b.new_context(viewport={"width": 390, "height": 844}).new_page()
    m.on("pageerror", lambda e: errs.append(str(e)))
    go(m, "#/settings", 2500)
    m.get_by_role("button", name="Reset…").click(); m.wait_for_timeout(1500)
    m.screenshot(path="tests/e2e/shots/reset-390.png")
    ok(m.evaluate("() => { const d = document.querySelector('dialog[open]'); return d.scrollWidth <= d.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth }"), "the window fits a phone")
    b.close()

print("\npage errors:", errs or "none")
print("FAILED:\n" + "\n".join(fails) if fails or errs else "ALL PASSED")
raise SystemExit(1 if fails or errs else 0)
