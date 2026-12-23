import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { expect, test } from '@playwright/test';
import { parse } from 'yaml';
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
  await page.goto('/');
  await expect(page.getByRole('status')).toHaveText('Connected.');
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
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('CourseFlow');
  });
});

test('sends the headers that render.yaml promises', async ({ request }) => {
  const blueprint = z
    .object({
      services: z.array(
        z.object({
          name: z.string(),
          headers: z.array(z.object({ path: z.string(), name: z.string(), value: z.string() })).default([]),
        }),
      ),
    })
    .parse(parse(readFileSync(`${root}/render.yaml`, 'utf8')));
  const promised = blueprint.services.flatMap(({ headers }) => headers).filter(({ path }) => path === '/*');
  expect(promised.length).toBeGreaterThan(0);
  const response = await request.get('/');
  for (const { name, value } of promised) expect.soft(response.headers()[name.toLowerCase()], name).toBe(value);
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
