import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { SettingsFile } from './settings-file.ts';

const BETA = "DATABASE_URL='postgres://canary-beta'\nOWNER_SETUP_CODE='canary-code-of-beta'\n";
const PROD = `DATABASE_URL='postgres://canary-prod'
OWNER_SETUP_CODE='canary-code-of-prod'
SITE_URL=https://canary.example
NEXT_PUBLIC_SITE_ORIGIN=https://canary.example
SITE_PROXY_SECRET=canary-secret
`;

void describe('a settings file', () => {
  void it('two files that are complete and differ are right', () => {
    const beta = new SettingsFile('beta', BETA);
    const prod = new SettingsFile('prod', PROD);
    assert.deepEqual(beta.problems(prod), []);
    assert.deepEqual(prod.problems(beta), []);
  });

  void it('a password with signs that a shell would read stays as it is', () => {
    const { values } = new SettingsFile('beta', "DATABASE_URL='postgres://u:a$b#c`d@host/db'\n");
    assert.equal(values['DATABASE_URL'], 'postgres://u:a$b#c`d@host/db');
  });

  for (const [what, stage, text, expected] of [
    ['an empty example', 'beta', 'DATABASE_URL=\nOWNER_SETUP_CODE=\n', ['DATABASE_URL', 'OWNER_SETUP_CODE']],
    ['a site address in beta', 'beta', `${BETA}SITE_URL=https://canary.example\n`, ['SITE_URL']],
    ['a colon in the place of the equals sign', 'beta', `${BETA}SUPABASE_SECRET_KEY:canary==\n`, ['a']],
    ['the key that may do everything', 'beta', `${BETA}SUPABASE_SECRET_KEY=canary\n`, ['SUPABASE_SECRET_KEY']],
    ['two site addresses', 'prod', PROD.replace('ORIGIN=https://', 'ORIGIN=https://www.'), ['SITE_URL']],
  ] as const) {
    void it(`${what} is found, and no value is shown`, () => {
      const problems = new SettingsFile(stage, text).problems();
      assert.deepEqual(
        problems.map((problem) => problem.split(' ', 1)[0]),
        expected,
      );
      assert.doesNotMatch(problems.join('\n'), /canary/u);
    });
  }

  void it('beta and prod with one database are refused', () => {
    const problems = new SettingsFile('prod', PROD).problems(new SettingsFile('beta', PROD));
    assert.equal(problems.length, 2);
    assert.doesNotMatch(problems.join('\n'), /canary/u);
  });
});
