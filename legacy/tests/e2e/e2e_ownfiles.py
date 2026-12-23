"""A file chosen for a library resource is kept in this browser and can be opened again.

Run against a preview build:  APP_URL=http://localhost:4173/ python3 tests/e2e/e2e_ownfiles.py
"""
import os
import sys

from playwright.sync_api import sync_playwright

B = os.environ.get("APP_URL", "http://localhost:4173/")
fails = []


def ok(cond, name):
    print(("ok   " if cond else "FAIL ") + name)
    if not cond:
        fails.append(name)


PDF = b"%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\n%%EOF\n"
STORED = "new Promise((res) => { const r = indexedDB.open('courseflow-files'); r.onsuccess = () => { const d = r.result; if (!d.objectStoreNames.contains('files')) return res([]); const q = d.transaction('files').objectStore('files').getAll(); q.onsuccess = () => res(q.result.map((x) => x.name)) } })"

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    p = browser.new_page(viewport={"width": 390, "height": 800})
    errs = []
    p.on("pageerror", lambda e: errs.append(str(e)))
    p.goto(B + "#/classroom?view=library")
    dlg = p.get_by_role("dialog")

    def add(title, name, mime, body):
        p.get_by_role("button", name="Add resource").first.click()
        dlg.get_by_label("Type").select_option("custom")
        dlg.get_by_label("Name").fill(title)
        dlg.get_by_label("Subject", exact=True).select_option("os")
        dlg.locator("input[type=file]").set_input_files({"name": name, "mimeType": mime, "buffer": body})

    def row(title):
        return p.locator("li", has_text=title).first

    add("Paging notes", "paging.pdf", "application/pdf", PDF)
    dlg.get_by_role("button", name="Add resource").click()
    link = row("Paging notes").get_by_role("link", name="Open paging.pdf")
    link.wait_for(timeout=10000)
    ok(link.get_attribute("target") == "_blank" and link.get_attribute("download") is None, "a PDF opens in a new tab")
    ok(p.evaluate("async (u) => (await (await fetch(u)).text()).startsWith('%PDF')", link.get_attribute("href")), "and it is the file that was chosen")
    p.reload()
    row("Paging notes").get_by_role("link", name="Open paging.pdf").wait_for(timeout=20000)
    ok(True, "still there after a reload")

    # A web page could run with the app's own access if it were opened here, so it is only offered as a download.
    add("Saved page", "page.html", "text/html", b"<script>alert(1)</script>")
    dlg.get_by_role("button", name="Add resource").click()
    link = row("Saved page").get_by_role("link", name="Open page.html")
    link.wait_for(timeout=10000)
    ok(link.get_attribute("download") == "page.html", "other kinds of file download and never open inside the app")

    add("Too big", "big.pdf", "application/pdf", b"%PDF" + b"0" * (26 * 1024 * 1024))
    ok("25 MB" in dlg.inner_text(), "a file over 25 MB is refused with the limit")
    dlg.get_by_role("button", name="Cancel").click()
    ok("big.pdf" not in p.evaluate(STORED), "and not kept")

    row("Paging notes").get_by_role("button", name="Delete resource").click()
    p.get_by_role("dialog").get_by_role("button", name="Delete").click()
    p.wait_for_timeout(800)
    ok(p.evaluate(STORED) == ["page.html"], "deleting the resource deletes its stored file")
    ok(p.evaluate("document.documentElement.scrollWidth") <= 390, "fits a phone")
    ok(not errs, f"no page errors {errs[:2]}")
    browser.close()

print("ALL PASSED" if not fails else f"{len(fails)} FAILED")
sys.exit(1 if fails else 0)
