// Takes the screenshots in web/screenshots/ with headless Chromium. It runs inside the
// Playwright container (see compose.web.yaml), against the Vite dev server, and checks that
// nothing scrolls sideways while it is there.
import { createRequire } from "node:module";

const require = createRequire("/tmp/pw/package.json");
const { chromium } = require("playwright");

const TARGET = process.env.TARGET_URL ?? "http://web:5180";
const OUT = "/work/screenshots";
// 15 Dec 2026, 02:30 local: the reference screenshots' "Up late." greeting.
const FIXED_TIME = new Date(2026, 11, 15, 2, 30);

const SHOTS = [
  { name: "dashboard-1440-en", locale: "en-IN", width: 1440, height: 1300, fullPage: false },
  { name: "dashboard-1440-hi", locale: "hi-IN", width: 1440, height: 1300, fullPage: false },
  { name: "dashboard-390-en", locale: "en-IN", width: 390, height: 844, fullPage: true },
  { name: "shell-360-en", locale: "en-IN", width: 360, height: 780, fullPage: false },
  { name: "shell-360-hi", locale: "hi-IN", width: 360, height: 780, fullPage: false },
  { name: "dashboard-360-hi", locale: "hi-IN", width: 360, height: 844, fullPage: true },
];

async function waitForServer() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const response = await fetch(TARGET);
      if (response.ok) {
        return;
      }
    } catch {
      // Not up yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(`${TARGET} did not come up`);
}

await waitForServer();

// Keep Chromium's sandbox on; Playwright turns it off unless asked.
const browser = await chromium.launch({ chromiumSandbox: true });
let failed = false;
for (const shot of SHOTS) {
  const context = await browser.newContext({
    viewport: { width: shot.width, height: shot.height },
    locale: shot.locale,
    reducedMotion: "reduce",
    deviceScaleFactor: 1,
  });
  await context.clock.setFixedTime(FIXED_TIME);
  const page = await context.newPage();
  await page.goto(TARGET, { waitUntil: "networkidle" });
  await page.getByRole("main").waitFor();
  await page.waitForTimeout(600);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  if (overflow > 0) {
    failed = true;
    console.error(`${shot.name}: scrolls sideways by ${overflow}px`);
  } else {
    console.log(`${shot.name}: no sideways scroll`);
  }
  await page.screenshot({ path: `${OUT}/${shot.name}.png`, fullPage: shot.fullPage });
  await context.close();
}
await browser.close();
process.exit(failed ? 1 : 0);
