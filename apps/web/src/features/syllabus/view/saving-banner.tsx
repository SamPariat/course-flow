'use client';

import { useTranslations } from 'next-intl';

import { useErrorWords } from '@/features/session/viewmodel/use-error-words';
import { Button } from '@/shared/ui/button';

import type { useSyllabusSaving } from '../viewmodel/use-syllabus-saving';

function Words({ label, words }: Readonly<{ label: string; words: readonly string[] }>) {
  if (words.length === 0) return null;
  return (
    <ul aria-label={label} className="mt-2 list-disc pl-5 text-zinc-300">
      {words.map((text, index) => (
        // eslint-disable-next-line @eslint-react/no-array-index-key -- the same words can be typed twice.
        <li key={index} className="break-words" translate="no">
          {text}
        </li>
      ))}
    </ul>
  );
}

/** Says why changes are not being saved, shows what was typed in them, and offers what can be done. */
export function SavingBanner({ saving }: { readonly saving: ReturnType<typeof useSyllabusSaving> }) {
  const t = useTranslations('syllabus');
  const errors = useErrorWords();
  const { problem, code, unsaved, refused, kept, retry, load, discard, dismiss } = saving;
  if (problem === undefined && refused.length === 0 && kept.length === 0) return null;
  const isRetryable = problem === 'unsent' || problem === 'unchecked';
  return (
    // Below the top bar, so that it is seen from anywhere in a long syllabus.
    <div
      role="alert"
      className="sticky top-[4.5rem] z-10 mb-3 max-h-[45vh] overflow-auto rounded-xl border border-amber-600/50 bg-zinc-950 px-4 py-3 text-[13.5px]"
    >
      {refused.map((change, index) => (
        // eslint-disable-next-line @eslint-react/no-array-index-key -- two can be refused alike, and they never move.
        <div key={index} className="mb-2">
          <p className="text-zinc-100">{t('saving.refused')}</p>
          <p className="mt-1 text-zinc-300">{errors.of(change.code)}</p>
          <Words label={t('saving.notSaved')} words={change.words} />
        </div>
      ))}
      {kept.length > 0 && (
        <div className="mb-2">
          <p className="text-zinc-100">{t('saving.kept')}</p>
          <Words label={t('saving.yourWords')} words={kept} />
        </div>
      )}
      {problem !== undefined && (
        <>
          <p className="text-zinc-100">{t(`saving.${problem}`)}</p>
          {isRetryable && code !== undefined && <p className="mt-1 text-zinc-300">{errors.of(code)}</p>}
          <Words label={t(problem === 'lost' ? 'saving.toCheck' : 'saving.notSaved')} words={unsaved} />
        </>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {isRetryable && (
          <>
            <Button size="sm" variant="primary" onClick={retry}>
              {t('saving.retry')}
            </Button>
            <Button size="sm" onClick={discard}>
              {t('saving.discard')}
            </Button>
          </>
        )}
        {(problem === 'conflict' || problem === 'lost') && (
          <Button size="sm" onClick={load}>
            {t('saving.load')}
          </Button>
        )}
        {(refused.length > 0 || kept.length > 0) && (
          <Button size="sm" variant="ghost" onClick={dismiss}>
            {t('saving.dismiss')}
          </Button>
        )}
      </div>
    </div>
  );
}
