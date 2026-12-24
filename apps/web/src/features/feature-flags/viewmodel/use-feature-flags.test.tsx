import { act, cleanup, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { renderViewModel, type Reply } from '@/shared/providers/view-model-harness';

import { useFeatureFlags } from './use-feature-flags';

const flag = { name: 'MOCK_TESTS', enabled: false, updatedAt: null, exceptions: [] };
/** A whole answer for the list and for each of the changes. */
const answer = {
  featureFlags: [flag],
  setFeatureFlag: flag,
  setFeatureFlagException: flag,
  removeFeatureFlagException: flag,
};

describe('useFeatureFlags', () => {
  afterEach(cleanup);

  it.each([
    [
      'SetFeatureFlag',
      (m: ReturnType<typeof useFeatureFlags>) => {
        m.set('MOCK_TESTS', true);
      },
    ],
    [
      'SetFeatureFlagException',
      (m: ReturnType<typeof useFeatureFlags>) => {
        m.setException('MOCK_TESTS', 'p', true);
      },
    ],
    [
      'RemoveFeatureFlagException',
      (m: ReturnType<typeof useFeatureFlags>) => {
        m.removeException('MOCK_TESTS', 'p');
      },
    ],
  ])('sends %s and reads the flags again', async (operation, change) => {
    const { result, sent } = renderViewModel(useFeatureFlags, () => ({
      status: 200,
      data: { data: answer },
    }));
    await waitFor(() => {
      expect(result.current.flags).toEqual([flag]);
    });
    act(() => {
      change(result.current);
    });
    await waitFor(() => {
      expect(sent.map((request) => request.operation)).toEqual(['FeatureFlags', operation, 'FeatureFlags']);
    });
  });

  it.each([
    [
      'the same kind',
      (m: ReturnType<typeof useFeatureFlags>) => {
        m.set('MOCK_TESTS', false);
      },
    ],
    [
      'another kind',
      (m: ReturnType<typeof useFeatureFlags>) => {
        m.removeException('MOCK_TESTS', 'p');
      },
    ],
  ])('still says that the first of two quick changes failed, the second being of %s', async (_, second) => {
    const first = Promise.withResolvers<Reply>();
    let changesSent = 0;
    const { result } = renderViewModel(useFeatureFlags, async ({ operation }) => {
      if (operation === 'FeatureFlags') return { status: 200, data: { data: { featureFlags: [flag] } } };
      changesSent += 1;
      return changesSent === 1 ? first.promise : { status: 200, data: { data: answer } };
    });
    await waitFor(() => {
      expect(result.current.flags).toEqual([flag]);
    });
    act(() => {
      result.current.set('MOCK_TESTS', true);
    });
    act(() => {
      second(result.current);
    });
    await act(async () => {
      first.resolve({ status: 200, data: { errors: [{ message: 'm', extensions: { code: 'CONFLICT' } }] } });
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    await waitFor(() => {
      expect(result.current.errorCode).toBe('CONFLICT');
    });
    // The next change, made with nothing under way, starts afresh.
    act(() => {
      result.current.set('MOCK_TESTS', true);
    });
    await waitFor(() => {
      expect(result.current.errorCode).toBeUndefined();
    });
  });
});
