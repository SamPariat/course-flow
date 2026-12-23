"""Settings shows what went wrong on this device, without anything the person wrote.

Run against a preview build:  APP_URL=http://localhost:4173/ python3 tests/e2e/e2e_problems.py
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
    ctx = browser.new_context(viewport={"width": 390, "height": 800}, permissions=["clipboard-read", "clipboard-write"])
    p = ctx.new_page()
    p.goto(B + "#/settings")
    box = p.get_by_test_id("problem-report")
    box.wait_for(timeout=60000)
    ok("No problems recorded" in box.inner_text(), "a healthy browser says so")
    p.evaluate("() => setTimeout(() => { throw new TypeError(\"broke while saving 'My secret topic'\") }, 0)")
    p.evaluate("() => { Promise.reject(new Error('upload failed')) }")
    p.wait_for_timeout(300)
    p.reload()
    box.wait_for(timeout=60000)
    ok("2 problems recorded" in box.inner_text(), "errors the page did not handle are recorded")
    box.get_by_role("button", name="Copy report").click()
    p.wait_for_timeout(300)
    text = p.evaluate("navigator.clipboard.readText()")
    ok("TypeError" in text and "upload failed" in text and "/settings" in text, "the copied report says what and where")
    ok("secret" not in text, "and not what was written")
    box.get_by_role("button", name="Show report").click()
    ok("upload failed" in box.locator("pre").inner_text(), "it can be read before sending")
    ok(p.evaluate("document.documentElement.scrollWidth") <= 390, "fits a phone")
    box.get_by_role("button", name="Clear").click()
    ok("No problems recorded" in box.inner_text(), "and cleared")
    browser.close()

print("ALL PASSED" if not fails else f"{len(fails)} FAILED")
sys.exit(1 if fails else 0)
