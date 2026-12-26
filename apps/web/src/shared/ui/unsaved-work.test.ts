import { describe, expect, it } from 'vitest';

import { unsavedWork } from './unsaved-work';

describe('unsavedWork', () => {
  it('has some while anybody holds it, and letting go twice lets go once', () => {
    expect(unsavedWork.isAny).toBe(false);
    const first = unsavedWork.hold();
    const second = unsavedWork.hold();
    first();
    first();
    expect(unsavedWork.isAny).toBe(true);
    second();
    expect(unsavedWork.isAny).toBe(false);
  });
});
