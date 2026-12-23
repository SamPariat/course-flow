"""Data safety: two tabs, two devices and signing out offline must never lose saved work.

Needs the sync build and the stand-in Supabase (tests/run_sync_e2e.sh runs this), and the local build on :4173.
"""
import json
import sys

src = open('tests/e2e/e2e_sync.py').read()
exec(src.split('with sync_playwright() as pw:')[0])  # APP, sign_in, wait_for, synced, count, ls

LOCAL = "http://localhost:4173/"
BOX = "main input[type=checkbox][aria-label^='Done:']"
FAILS = []


def check(cond, msg):
    print(("ok   " if cond else "FAIL ") + msg)
    if not cond:
        FAILS.append(msg)


def open_list(pg, base):
    pg.goto(base + "#/questions?view=list")
    pg.locator(BOX).first.wait_for(timeout=60000)


def tick(pg, i):
    pg.locator(BOX).nth(i).click()
    pg.wait_for_timeout(900)


def attempts(pg):
    return ls(pg, "attempts") or []


with sync_playwright() as pw:
    b = pw.chromium.launch(args=["--no-sandbox"])

    # ---- two tabs of the same browser
    c = b.new_context(viewport={"width": 1280, "height": 860})
    t1, t2 = c.new_page(), c.new_page()
    open_list(t1, LOCAL)
    open_list(t2, LOCAL)
    tick(t1, 0)
    tick(t2, 1)
    check(len(attempts(t1)) == 2, f"two tabs: both ticks are saved (got {len(attempts(t1))})")
    check(t1.locator(BOX).nth(1).is_checked(), "two tabs: the first tab shows the second tab's tick")
    t1.reload(); open_list(t1, LOCAL)
    check(len(attempts(t1)) == 2, "two tabs: both ticks survive a reload")
    # unticking in one tab is not undone by the other
    tick(t2, 0)
    tick(t1, 2)
    done = [t1.locator(BOX).nth(i).is_checked() for i in range(3)]
    check(done == [False, True, True], f"two tabs: an untick stays unticked (got {done})")
    c.close()

    # ---- two tabs on the Course planner (its plan is one saved document)
    c = b.new_context(viewport={"width": 1280, "height": 860})
    t1, t2 = c.new_page(), c.new_page()
    PL = "#main input[type=checkbox]"
    for t in (t1, t2):
        t.goto(LOCAL + "#/course-planner")
        t.locator(PL).first.wait_for(timeout=60000)
        t.wait_for_timeout(800)
        if t.get_by_role("button", name="Use the example plan").count():
            t.get_by_role("button", name="Use the example plan").click(); t.wait_for_timeout(1200)
    n = lambda t: t.locator(PL + ":checked").count()
    before = n(t1)
    t1.locator(PL + ":not(:checked)").first.click(); t1.wait_for_timeout(1200)
    t2.locator(PL + ":not(:checked)").first.click(); t2.wait_for_timeout(1200)
    a, z = n(t1), n(t2)
    t1.reload(); t1.locator(PL).first.wait_for(timeout=60000); t1.wait_for_timeout(800)
    check(a == z == n(t1) and n(t1) >= before + 2, f"planner in two tabs: both ticks are kept and shown (started {before}, tabs {a}/{z}, after reload {n(t1)})")
    c.close()

    # ---- two devices on one account
    def device():
        c = b.new_context(viewport={"width": 1280, "height": 860})
        p = c.new_page()
        p.goto(APP)
        p.wait_for_timeout(1500)
        sign_in(p, "me@example.com", "garden-pass-1")
        wait_for(lambda: synced(p), 90000)
        p.wait_for_timeout(1500)
        return c, p

    A, p = device()
    check(wait_for(lambda: count("questions") > 7000, 120000), "devices: the bank reached the account")
    wait_for(lambda: synced(p), 90000)
    B, q = device()
    open_list(p, APP)
    open_list(q, APP)
    p.wait_for_timeout(2500)
    q.wait_for_timeout(2500)
    start = count("question_attempts")
    A.set_offline(True)
    tick(p, 2)
    tick(q, 4)
    tick(q, 6)
    check(wait_for(lambda: count("question_attempts") == start + 2, 30000), "devices: B's two ticks reach the account")
    A.set_offline(False)
    p.reload()
    check(wait_for(lambda: count("question_attempts") == start + 3, 60000),
          f"devices: after A comes back the account holds all three ticks (got {count('question_attempts') - start})")
    open_list(p, APP)
    wait_for(lambda: len(attempts(p)) == start + 3, 30000)
    check(len(attempts(p)) == start + 3, f"devices: A shows B's ticks (got {len(attempts(p)) - start})")
    # A removes one tick; B, which has not heard yet, adds another: the removal must stick
    q.reload(); open_list(q, APP); wait_for(lambda: len(attempts(q)) == start + 3, 60000)
    # B is still running (no reload) while A changes things
    tick(p, 8)
    wait_for(lambda: count("question_attempts") == start + 4, 30000)
    tick(q, 10)
    check(wait_for(lambda: count("question_attempts") == start + 5, 30000),
          f"devices: a device that is behind does not delete the other's newer work (got {count('question_attempts') - start} of 5)")

    # ---- signing out while offline
    n0 = count("question_attempts")
    # open Settings once while online: pages are loaded when first opened
    q.evaluate("location.hash='#/settings'"); q.get_by_role("button", name="Sign out", exact=True).first.wait_for()
    q.evaluate("location.hash='#/questions?view=list'"); q.locator(BOX).first.wait_for()
    B.set_offline(True)
    q.wait_for_timeout(400)
    tick(q, 12)
    mine = len(attempts(q))
    q.evaluate("location.hash='#/settings'")
    q.get_by_role("button", name="Sign out", exact=True).first.click()
    q.wait_for_timeout(400)
    q.locator("dialog[open]").get_by_role("button", name="Sign out", exact=True).click()
    q.wait_for_timeout(3500)
    check(len(attempts(q)) == mine, f"sign out offline: unsynced work is still in the browser (got {len(attempts(q))} of {mine})")
    check(q.get_by_text("not been saved to your account").count() > 0, "sign out offline: the app says why it did not sign out")
    check(q.get_by_role("button", name="Download a backup").count() > 0, "sign out offline: a backup download is offered")
    q.keyboard.press("Escape")
    B.set_offline(False)
    check(wait_for(lambda: count("question_attempts") == n0 + 1, 60000), "sign out offline: the work syncs once back online")
    b.close()

print("ALL PASSED" if not FAILS else f"{len(FAILS)} FAILED")
sys.exit(1 if FAILS else 0)
