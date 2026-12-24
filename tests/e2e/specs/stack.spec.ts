import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { expect, test } from '@playwright/test';
import { z } from 'zod';

const root = fileURLToPath(new URL('../../..', import.meta.url));

test('the page reaches the API, and its content policy blocks none of its own scripts', async ({ page }) => {
  const complaints: string[] = [];
  page.on('console', (message) => {
    if (message.type() !== 'info' && message.type() !== 'log') complaints.push(message.text());
  });
  page.on('pageerror', (error) => {
    complaints.push(error.message);
  });
  await page.goto('/', { waitUntil: 'networkidle' });
  const status = await page.evaluate(async () => {
    const response = await fetch('/api/v1/status');
    return response.status;
  });
  expect(status).toBe(200);
  expect(complaints).toEqual([]);
});

test('a script that was not there when the site was built does not run', async ({ page }) => {
  await page.goto('/');
  const ran = await page.evaluate(() => {
    const script = document.createElement('script');
    script.textContent = 'document.title = "injected"';
    document.head.append(script);
    return document.title === 'injected';
  });
  expect(ran).toBe(false);
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('the page still has its text', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Your Study Journey');
  });
});

test('sends the headers that vercel.json promises', async ({ request }) => {
  const hosting = z
    .object({
      headers: z.array(
        z.object({ source: z.string(), headers: z.array(z.object({ key: z.string(), value: z.string() })) }),
      ),
    })
    .parse(JSON.parse(readFileSync(`${root}/vercel.json`, 'utf8')));
  const promised = hosting.headers.find(({ source }) => source === '/((?!api/).*)')?.headers ?? [];
  expect(promised.length).toBeGreaterThan(0);
  const response = await request.get('/');
  for (const { key, value } of promised) expect.soft(response.headers()[key.toLowerCase()], key).toBe(value);
});

test('an unknown address is a real 404', async ({ page }) => {
  const response = await page.goto('/nothing-here');
  expect(response?.status()).toBe(404);
});

test('an unknown API address answers with the shape the site expects', async ({ request }) => {
  const response = await request.get('/api/v1/nothing-here');
  expect(response.status()).toBe(404);
  expect(await response.json()).toMatchObject({ code: 'NOT_FOUND', requestId: expect.any(String) });
});

test("every line of the API's log is JSON with the shared fields", async ({ request }) => {
  await request.get('/api/v1/status', { headers: { 'X-Request-Id': 'log-test-0001' } });
  const output = execFileSync('docker', ['compose', 'logs', 'api', '--no-log-prefix', '--tail', '500'], { cwd: root });
  const line = z.object({
    time: z.iso.datetime(),
    level: z.enum(['DEBUG', 'INFO', 'WARN', 'ERROR']),
    msg: z.string(),
    service: z.literal('api'),
    release: z.string(),
    request_id: z.string().optional(),
  });
  const lines = output
    .toString()
    .trim()
    .split('\n')
    .map((text) => line.parse(JSON.parse(text)));
  expect(lines.some((entry) => entry.request_id === 'log-test-0001')).toBe(true);
});
