"""Browser check of the weekly backup (local build at :4173): the Dashboard asks only when there is something to lose, one choice of
a folder writes a full file there, and a week later the next one is written by itself. The browser's private folder stands in for
one on your computer."""
import json
from playwright.sync_api import sync_playwright

B = "http://localhost:4173/"
fails, errs = [], []


def ok(c, m):
    print(f"{'ok  ' if c else 'FAIL'} {m}")
    if not c:
        fails.append(m)


FILES = """async () => { const d = await navigator.storage.getDirectory(); const out = {}; for await (const e of d.values()) if (e.kind === 'file' && e.name.startsWith('courseflow-backup')) out[e.name] = (await (await e.getFile()).text()); return out }"""
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    c = b.new_context(viewport={"width": 1366, "height": 900}, timezone_id="UTC")
    c.add_init_script("window.showDirectoryPicker = () => navigator.storage.getDirectory()")
    p = c.new_page(); p.on("pageerror", lambda e: errs.append(str(e)))
    card = p.get_by_role("region", name="Backup")
    p.goto(B + "#/"); p.wait_for_timeout(3500)
    ok(card.count() == 0, "a new user is not asked to back up")
    p.evaluate("""() => localStorage.setItem('studyhub.v1.sessions', JSON.stringify([1,2,3,4,5].map(i => ({ id: 's' + i, date: '2026-12-2' + i, minutes: 30, source: 'manual', createdAt: new Date().toISOString() }))))""")
    p.reload(); p.wait_for_timeout(2500)
    ok(card.count() == 1 and "no backup yet" in card.inner_text(), "with work to lose and no backup, the Dashboard says so")
    card.get_by_role("button", name="Choose a folder").click(); p.wait_for_timeout(1500)
    files = p.evaluate(FILES)
    ok(len(files) == 1 and len(json.loads(list(files.values())[0])["data"]["sessions"]) == 5, f"choosing a folder saves a full backup there ({list(files)})")
    ok(card.count() == 0, "and the card goes away")

    old = "2026-12-01T10:00:00.000Z"
    p.evaluate("""old => { const k = 'studyhub.v1.prefs'; localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k)), lastBackupAt: old })) }""", old)
    p.reload(); p.wait_for_timeout(17500)
    last = p.evaluate("() => JSON.parse(localStorage.getItem('studyhub.v1.prefs')).lastBackupAt")
    ok(last > "2026-12-20" and card.count() == 0, f"a week later the next backup is written by itself ({last})")
    p.goto(B + "#/settings"); p.wait_for_timeout(1500)
    ok(p.get_by_role("button", name="Back up now").count() == 1, "Settings shows the folder, with Back up now")
    p.get_by_role("button", name="Stop", exact=True).click(); p.wait_for_timeout(600)
    ok(p.get_by_role("button", name="Choose a folder").count() == 1, "and it can be stopped")
    b.close()
print("\npage errors:", errs or "none")
print("FAILED:\n" + "\n".join(fails) if fails or errs else "ALL PASSED")
raise SystemExit(1 if fails or errs else 0)
