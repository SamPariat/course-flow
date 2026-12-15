// Takes the screenshots in web/screenshots/ with headless Chromium. It runs inside the
// Playwright container (see compose.web.yaml) against the Vite dev server and a fresh backend
// database (see `make -f make/web.mk web-shots`), and checks that nothing scrolls sideways.
//
// The database holds only labelled sample data: one admin made for this run, a sample payee and a
// sample access request. Nothing here is real.
import { chromium, request } from "@playwright/test";

const TARGET = process.env.TARGET_URL ?? "http://localhost:5180";
const OUT = "/work/screenshots";
const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL ?? "";
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? "";
// 15 Dec 2026, 02:30 local: the reference screenshots' "Up late." greeting.
const FIXED_TIME = new Date(2026, 11, 15, 2, 30);
// A 1x1 PNG standing in for a payment screenshot.
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);

const SHOTS = [
  { name: "dashboard-1440-en", path: "/", auth: true, locale: "en", width: 1440, height: 1300 },
  { name: "dashboard-1440-hi", path: "/", auth: true, locale: "hi", width: 1440, height: 1300 },
  { name: "dashboard-390-en", path: "/", auth: true, locale: "en", width: 390, height: 2500 },
  { name: "shell-360-en", path: "/planner", auth: true, locale: "en", width: 360, height: 780 },
  { name: "shell-360-hi", path: "/planner", auth: true, locale: "hi", width: 360, height: 780 },
  { name: "dashboard-360-hi", path: "/", auth: true, locale: "hi", width: 360, height: 2700 },
  {
    name: "sign-in-1440-en",
    path: "/sign-in",
    auth: false,
    locale: "en",
    width: 1440,
    height: 900,
  },
  { name: "sign-in-390-en", path: "/sign-in", auth: false, locale: "en", width: 390, height: 780 },
  { name: "sign-in-360-hi", path: "/sign-in", auth: false, locale: "hi", width: 360, height: 780 },
  {
    name: "sign-up-1440-en",
    path: "/sign-up",
    auth: false,
    locale: "en",
    width: 1440,
    height: 1500,
  },
  { name: "sign-up-390-en", path: "/sign-up", auth: false, locale: "en", width: 390, height: 2400 },
  { name: "sign-up-360-hi", path: "/sign-up", auth: false, locale: "hi", width: 360, height: 2600 },
  {
    name: "access-requests-1440-en",
    path: "/admin/access-requests",
    auth: true,
    locale: "en",
    width: 1440,
    height: 900,
  },
  {
    name: "access-requests-390-en",
    path: "/admin/access-requests",
    auth: true,
    locale: "en",
    width: 390,
    height: 1200,
  },
  {
    name: "access-requests-360-hi",
    path: "/admin/access-requests",
    auth: true,
    locale: "hi",
    width: 360,
    height: 1300,
  },
  {
    name: "payment-settings-1440-en",
    path: "/admin/payment",
    auth: true,
    locale: "en",
    width: 1440,
    height: 900,
  },
  {
    name: "payment-settings-390-en",
    path: "/admin/payment",
    auth: true,
    locale: "en",
    width: 390,
    height: 1900,
  },
  {
    name: "payment-settings-360-hi",
    path: "/admin/payment",
    auth: true,
    locale: "hi",
    width: 360,
    height: 2000,
  },
];

/**
 * Prepares the throwaway database with labelled sample data: a payee and one pending request.
 */
async function seed() {
  const headers = { Origin: TARGET };
  const admin = await request.newContext({ baseURL: TARGET, extraHTTPHeaders: headers });
  const signIn = await admin.post("/api/v1/auth/sign-in", {
    data: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD },
  });
  if (!signIn.ok()) {
    throw new Error(`admin sign-in failed: ${signIn.status()}`);
  }
  const saved = await admin.put("/api/v1/admin/settings/payment", {
    data: {
      upi_id: "sample@bank",
      payee_name: "Sample payee (test data)",
      amount_inr: "100",
      payment_note: "Sample note",
      signup_mode: "both",
    },
  });
  if (!saved.ok()) {
    throw new Error(`payment settings failed: ${saved.status()} ${await saved.text()}`);
  }
  await admin.dispose();
  const visitor = await request.newContext({ baseURL: TARGET, extraHTTPHeaders: headers });
  const sent = await visitor.post("/api/v1/auth/request-access", {
    multipart: {
      email: "sample.person@example.com",
      display_name: "Sample person (test data)",
      password: `sample-${Math.random().toString(36).slice(2)}-pw`,
      upi_reference: "SAMPLE123456",
      message: "Sample request for the screenshots.",
      website: "",
      proof: { name: "proof.png", mimeType: "image/png", buffer: TINY_PNG },
    },
  });
  if (!sent.ok()) {
    throw new Error(`sample request failed: ${sent.status()} ${await sent.text()}`);
  }
  await visitor.dispose();
}

await seed();

// Chromium's own sandbox needs user namespaces, which a container with every capability
// dropped and the default seccomp profile cannot create. The container itself is the boundary
// here: it runs as the unprivileged pwuser, with no capabilities and no-new-privileges, and only
// loads our own dev server.
const browser = await chromium.launch({ chromiumSandbox: false });
let failed = false;
for (const shot of SHOTS) {
  const context = await browser.newContext({
    baseURL: TARGET,
    viewport: { width: shot.width, height: shot.height },
    locale: shot.locale === "hi" ? "hi-IN" : "en-IN",
    reducedMotion: "reduce",
    deviceScaleFactor: 1,
    extraHTTPHeaders: { Origin: TARGET },
  });
  await context.clock.setFixedTime(FIXED_TIME);
  if (shot.auth) {
    // The session cookie lands in the browser context, so the page below is signed in.
    const signIn = await context.request.post("/api/v1/auth/sign-in", {
      data: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD },
    });
    if (!signIn.ok()) {
      throw new Error(`sign-in failed: ${signIn.status()}`);
    }
    await context.request.patch("/api/v1/me/preferences", { data: { locale: shot.locale } });
  }
  const page = await context.newPage();
  await page.goto(shot.path, { waitUntil: "networkidle" });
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
  await page.screenshot({ path: `${OUT}/${shot.name}.png`, fullPage: false });
  await context.close();
}
await browser.close();
process.exit(failed ? 1 : 0);
