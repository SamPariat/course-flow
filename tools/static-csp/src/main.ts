import { readFileSync, writeFileSync } from 'node:fs';
import { glob } from 'node:fs/promises';
import { join } from 'node:path';

import { ContentPolicy } from './content-policy.ts';

const [folder] = process.argv.slice(2);
if (folder === undefined) throw new Error('Usage: static-csp <folder with the built site>');

const policy = new ContentPolicy();
let pages = 0;
const names = glob('**/*.html', { cwd: folder });
for await (const name of names) {
  const path = join(folder, name);
  writeFileSync(path, policy.addTo(readFileSync(path, 'utf8')));
  pages += 1;
}
if (pages === 0) throw new Error(`No pages found in ${folder}`);
console.log(`Content policy added to ${String(pages)} pages`);
