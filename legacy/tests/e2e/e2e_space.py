"""Settings says how full this browser's storage is, and warns before it runs out.

Run against a preview build:  APP_URL=http://localhost:4173/ python3 tests/e2e/e2e_space.py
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


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    p = browser.new_page(viewport={"width": 390, "height": 800})
    p.goto(B + "#/settings")
    meter = p.get_by_test_id("storage-meter")
    meter.wait_for(timeout=60000)
    p.wait_for_function("(localStorage.getItem('studyhub.v1.questions') || '').length > 100000", timeout=60000)
    ok("% of the space" in meter.inner_text(), "it says what share of the space is used")
    ok(meter.get_by_role("progressbar").count() == 1 and meter.get_by_role("alert").count() == 0, "with a bar, and no warning while there is room")
    p.evaluate("() => { const have = Object.entries(localStorage).reduce((n, [k, v]) => n + k.length + v.length, 0); localStorage.setItem('studyhub.v1.filler', 'x'.repeat(4_300_000 - have)) }")
    p.reload()
    meter.wait_for(timeout=60000)
    ok(meter.get_by_role("alert").count() == 1 and "From your books" in meter.inner_text(), "nearly full: warns and says what to remove")
    ok(p.evaluate("document.documentElement.scrollWidth") <= 390, "fits a phone")
    browser.close()

print("ALL PASSED" if not fails else f"{len(fails)} FAILED")
sys.exit(1 if fails else 0)
