'use client';

import { useTranslations } from 'next-intl';

import { Problems } from '@/shared/api/problems';

/** The sentences for what went wrong. Pages that use it send `errors` to the browser. */
export function useErrorWords() {
  const t = useTranslations('errors');
  return {
    /** For an `errorCode` or an error, with the seconds to wait where a refusal said them. */
    of: (problem: unknown, retryAfter = Problems.retryAfterOf(problem)) => {
      const code = Problems.codeOf(problem);
      if (code !== 'TOO_MANY_REQUESTS' || retryAfter === undefined) return t(code);
      return retryAfter < 60
        ? t('wait.seconds', { seconds: retryAfter })
        : t('wait.minutes', { minutes: Math.ceil(retryAfter / 60) });
    },
    /** For the errors a form field holds, which are message keys: the first one, or nothing while there is none. */
    field: ([first]: readonly unknown[]) =>
      first === undefined ? undefined : t(Problems.fieldKeys.find((key) => key === first) ?? 'field.invalid'),
  };
}
