import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { SettingsFile, type Stage } from './settings-file.ts';

const root = fileURLToPath(new URL('../../..', import.meta.url));
const OTHER = { beta: 'prod', prod: 'beta' } as const;
/** What `mise run dev` sets itself. */
const FIXED = { beta: { SITE_URL: 'http://localhost:4300', COOKIE_SECURE: 'false' }, prod: {} };

function read(stage: Stage): SettingsFile | undefined {
  const path = `${root}/.env.${stage}`;
  return existsSync(path) ? new SettingsFile(stage, readFileSync(path, 'utf8')) : undefined;
}

function isRight(stage: Stage): boolean {
  const file = read(stage);
  if (file === undefined) {
    console.error(`There is no .env.${stage}. Copy .env.${stage}.example to .env.${stage} and fill it in.`);
    return false;
  }
  const problems = file.problems(read(OTHER[stage]));
  for (const problem of problems) console.error(`.env.${stage}: ${problem}`);
  if (problems.length > 0) return false;
  if (process.argv.includes('--file-only')) return true;
  // The API judges the rest by its own rules, and connects to the database once.
  // A program cannot be given such a value, and the error for it would show the value.
  if (Object.values(file.values).some((value) => value.includes('\0'))) {
    console.error(`.env.${stage}: a value holds a character that cannot be used`);
    return false;
  }
  // eslint-disable-next-line sonarjs/no-os-command-from-path -- mise puts the pinned Go first in the path.
  const { status } = spawnSync('go', ['run', './cmd/api', 'settings'], {
    cwd: `${root}/apps/api`,
    env: { ...process.env, ...FIXED[stage], ...file.values },
    stdio: 'inherit',
  });
  return status === 0;
}

const [stage] = process.argv.slice(2);
if (stage !== 'beta' && stage !== 'prod') {
  console.error('Usage: mise run env:check beta, or: mise run env:check prod');
  process.exitCode = 1;
} else if (isRight(stage)) {
  console.log(`.env.${stage} is right.`);
} else {
  process.exitCode = 1;
}
