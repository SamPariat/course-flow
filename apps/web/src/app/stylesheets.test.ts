import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const OLD = '../../../../legacy/src';

const read = (file: string) => readFileSync(`${import.meta.dirname}/${file}`, 'utf8');

// Every colour, size and animation comes from these, so a change here would change screens nobody has compared yet.
describe('the stylesheets', () => {
  it.each(['index.css', 'motion.css', 'depth.css'])('%s is still the old app’s, letter for letter', (file) => {
    expect(read(file)).toBe(read(`${OLD}/${file}`));
  });
});

describe('the additions', () => {
  // `.field` takes the outline away and marks focus with a shadow, which forced colours do not paint.
  it('give whatever has the focus a real outline under forced colours', () => {
    const forced = read('additions.css').split('@media (forced-colors: active)').slice(1).join('');
    expect(forced).toMatch(/\*:focus-visible\s*\{[^}]*outline:\s*2px solid Highlight/u);
  });
});
