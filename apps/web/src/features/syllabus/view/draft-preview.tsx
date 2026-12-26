'use client';

import { TriangleAlert } from 'lucide-react';
import { useTranslations } from 'next-intl';

import type { Draft, DraftUnit, Flag } from '../viewmodel/syllabus-types';
import { syllabusWords as words } from '../viewmodel/syllabus-words';

import { useFlagWords } from './flag-words';

function Flags({ flags }: { readonly flags: readonly Flag[] }) {
  const say = useFlagWords();
  if (flags.length === 0) return null;
  return (
    <div className="mt-1 flex items-start gap-1.5 rounded-md bg-amber-50 px-2 py-1 text-[12.5px] text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
      <TriangleAlert size={13} className="mt-0.5 shrink-0" />
      <span>
        {flags.map((flag, index) => (
          // eslint-disable-next-line @eslint-react/no-array-index-key -- what was read has no ids, and never moves.
          <span key={index} className="mr-1" translate={flag.code === 'NOTE' ? 'no' : undefined}>
            {say(flag)}
          </span>
        ))}
      </span>
    </div>
  );
}

interface DraftPreviewProps {
  readonly units: readonly DraftUnit[];
  readonly skipped?: Draft['skipped'];
  readonly isSplitFromParagraphs?: boolean;
}

function Unit({ unit }: { readonly unit: DraftUnit }) {
  const t = useTranslations('syllabus');
  return (
    <li className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
      <div className="text-[13px] font-medium text-zinc-500">
        <span translate="no">{unit.label}</span>
        {unit.hours !== null && (
          <span className="ml-2 font-normal" translate="no">
            {t('draft.hours', { hours: unit.hours })}
          </span>
        )}
      </div>
      <div className="display leading-snug font-semibold">
        {unit.title === '' ? (
          <span className="font-normal text-zinc-500 italic">{t('draft.noTitle')}</span>
        ) : (
          <span translate="no">{unit.title}</span>
        )}
      </div>
      <Flags flags={unit.flags} />
      <ul className="mt-2 space-y-1">
        {unit.topics.map((topic, index) => (
          // eslint-disable-next-line @eslint-react/no-array-index-key -- what was read has no ids, and never moves.
          <li key={index}>
            {topic.group !== null && topic.group !== unit.topics[index - 1]?.group && (
              <div className="mt-2 mb-0.5 text-[12.5px] font-semibold text-zinc-600 dark:text-zinc-300" translate="no">
                {topic.group}
              </div>
            )}
            <div className="flex gap-2 text-sm leading-snug">
              <span aria-hidden className="text-zinc-400">
                •
              </span>
              <span className="min-w-0 break-words">
                {topic.number !== null && <span className="mr-1.5 text-zinc-500 tabular-nums">{topic.number}</span>}
                <span translate="no">{topic.title}</span>
                {topic.subtopics.length > 0 && (
                  <ul className="mt-0.5 ml-1 space-y-0.5 text-[13px] text-zinc-600 dark:text-zinc-400">
                    {topic.subtopics.map((subtopic, at) => (
                      // eslint-disable-next-line @eslint-react/no-array-index-key -- what was read has no ids, and never moves.
                      <li key={at}>
                        <span aria-hidden>– </span>
                        <span translate="no">{subtopic.title}</span>
                        <Flags flags={subtopic.flags} />
                      </li>
                    ))}
                  </ul>
                )}
                <Flags flags={topic.flags} />
              </span>
            </div>
          </li>
        ))}
      </ul>
    </li>
  );
}

const NONE: Draft['skipped'] = [];

/** Read-only view of an extracted syllabus, exactly as it would be imported. */
export function DraftPreview({ units, skipped = NONE, isSplitFromParagraphs = false }: Readonly<DraftPreviewProps>) {
  const t = useTranslations('syllabus');
  const counts = words.counts(units);
  return (
    <div>
      <p className="text-[13px] text-zinc-600 dark:text-zinc-400">
        {t('counts.summary', {
          units: t('counts.units', { count: counts.units }),
          topics: t('counts.topics', { count: counts.topics }),
          subtopics: t('counts.subtopics', { count: counts.subtopics }),
        })}
        {counts.flagged > 0 && (
          <span className="text-amber-700 dark:text-amber-400"> {t('counts.flagged', { count: counts.flagged })}</span>
        )}
      </p>
      {isSplitFromParagraphs && (
        <p className="mt-2 rounded-md bg-zinc-100 px-2.5 py-1.5 text-[12.5px] text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
          {t('draft.paragraphs')}
        </p>
      )}
      <ol className="mt-3 space-y-3">
        {units.map((unit, index) => (
          // eslint-disable-next-line @eslint-react/no-array-index-key -- what was read has no ids, and never moves.
          <Unit key={index} unit={unit} />
        ))}
      </ol>
      {skipped.length > 0 && (
        <div className="mt-4">
          <h3 className="text-[13px] font-semibold">{t('draft.notImported', { count: skipped.length })}</h3>
          <ul className="mt-1.5 space-y-1">
            {skipped.map((line, index) => (
              // eslint-disable-next-line @eslint-react/no-array-index-key -- what was read has no ids, and never moves.
              <li key={index} className="rounded-md bg-zinc-50 px-2.5 py-1.5 text-[12.5px] dark:bg-zinc-900">
                <span className="break-words text-zinc-800 dark:text-zinc-200" translate="no">
                  {line.text}
                </span>
                <span className="block text-zinc-500">{t(`skipped.${line.reason}`)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
