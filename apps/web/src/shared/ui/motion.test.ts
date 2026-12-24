import { afterEach, describe, expect, it } from 'vitest';

import { motion } from './motion';

/** The script the page runs before its first paint. */
function boot(): void {
  // eslint-disable-next-line sonarjs/code-eval -- It is our own constant, run here the way the page runs it.
  eval(motion.bootScript);
}

describe('Motion', () => {
  afterEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset['motion'];
  });

  it('is Full until somebody chooses otherwise', () => {
    boot();
    expect(motion.level()).toBe('full');
  });

  it('follows the choice the old app saved', () => {
    localStorage.setItem('courseflow_motion', 'calm');
    boot();
    expect(motion.level()).toBe('calm');
  });

  it('is Off before the script has run, so nothing waits for it', () => {
    expect(motion.level()).toBe('off');
  });
});
