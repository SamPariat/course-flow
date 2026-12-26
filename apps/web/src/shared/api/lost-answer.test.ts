import { describe, expect, it } from 'vitest';

import { ApiError } from './api-error';
import { LostAnswer } from './lost-answer';

const refusal = (code: string) => ApiError.from(new Error(code), 'r', 200, { code, message: 'm', requestId: 'r' });

describe('LostAnswer', () => {
  it('leaves open what may have happened, whatever the status', () => {
    for (const code of ['INTERNAL', 'UNAVAILABLE', 'UNREACHABLE', 'UNEXPECTED_ANSWER', 'UNKNOWN'] as const) {
      expect(new LostAnswer(refusal(code)).isPossible, code).toBe(true);
    }
  });

  it('takes a refusal at its word', () => {
    expect(new LostAnswer(refusal('CONFLICT')).isPossible).toBe(false);
    expect(new LostAnswer(new Error('mistake')).isPossible).toBe(false);
  });
});
