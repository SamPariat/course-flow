'use client';

import { TriangleAlert } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { Button, ButtonLink } from '@/shared/ui/button';

import type { Flag, Syllabus } from '../viewmodel/syllabus-types';
import { syllabusWords as words } from '../viewmodel/syllabus-words';

import { useFlagWords } from './flag-words';

function flaggedPlaces(syllabus: Syllabus) {
  const places: { key: string; unit: string; topic?: string; subtopic?: string; flags: readonly Flag[] }[] = [];
  for (const unit of syllabus.units) {
    if (unit.flags.length > 0) places.push({ key: unit.id, unit: unit.label, flags: unit.flags });
    for (const topic of unit.topics) {
      if (topic.flags.length > 0)
        places.push({ key: topic.id, unit: unit.label, topic: topic.name, flags: topic.flags });
      for (const subtopic of topic.subtopics) {
        if (subtopic.flags.length > 0)
          places.push({
            key: subtopic.id,
            unit: unit.label,
            topic: topic.title,
            subtopic: subtopic.title,
            flags: subtopic.flags,
          });
      }
    }
  }
  return places;
}

function Flagged({ syllabus }: { readonly syllabus: Syllabus }) {
  const t = useTranslations('syllabus');
  const say = useFlagWords();
  const places = flaggedPlaces(syllabus);
  return (
    <section className="card card-pad">
      <h2 className="section-title flex items-center gap-2">
        <TriangleAlert size={16} className="text-amber-500" /> {t('flagged.title', { count: places.length })}
      </h2>
      {places.length > 0 ? (
        <ul className="mt-3 space-y-2 text-sm">
          {places.map(({ key, unit, topic, subtopic, flags }) => (
            <li key={key} className="rounded-md border border-amber-600/50 bg-amber-600/10 px-3 py-2">
              <div className="font-medium break-words" translate="no">
                {topic === undefined && unit}
                {topic !== undefined && subtopic === undefined && t('flagged.topic', { unit, topic })}
                {subtopic !== undefined && t('flagged.subtopic', { unit, topic: topic ?? '', subtopic })}
              </div>
              {flags.map((flag) => (
                <div
                  key={`${flag.code} ${flag.text ?? ''}`}
                  className="text-zinc-600 dark:text-zinc-300"
                  translate={flag.code === 'NOTE' ? 'no' : undefined}
                >
                  {say(flag)}
                </div>
              ))}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-zinc-500">{t('flagged.none')}</p>
      )}
    </section>
  );
}

interface SourcePanelProps {
  readonly syllabus: Syllabus;
  readonly importHref: string;
  readonly isBusy: boolean;
  onRemove(): void;
}

/** Where the syllabus came from, what there is to check, and the text it was read from. */
export function SourcePanel({ syllabus, importHref, isBusy, onRemove }: Readonly<SourcePanelProps>) {
  const t = useTranslations('syllabus');
  const { label, fileName, kind } = syllabus;

  const name = () => {
    if (label !== null) return words.sourceName(label);
    if (kind === 'MANUAL') return t('source.byHand');
    return fileName === null ? t('import.pasted') : t('import.uploaded', { name: fileName });
  };

  return (
    <div className="space-y-4">
      <section className="card card-pad">
        <h2 className="section-title">{t('source.title')}</h2>
        <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-[10rem_1fr]">
          <dt className="text-zinc-500">{t('source.source')}</dt>
          <dd className="break-words" translate={label === null ? undefined : 'no'}>
            {name()}
          </dd>
          {fileName !== null && (
            <>
              <dt className="text-zinc-500">{t('source.file')}</dt>
              <dd className="break-all" translate="no">
                {fileName}
              </dd>
            </>
          )}
          <dt className="text-zinc-500">{t('source.imported')}</dt>
          <dd>{words.dayAndTime(syllabus.importedAt)}</dd>
          <dt className="text-zinc-500">{t('source.changed')}</dt>
          <dd>
            {words.dayAndTime(syllabus.updatedAt)}
            {syllabus.editedAfterImport && (
              <span className="ml-2 text-amber-700 dark:text-amber-400">{t('source.edited')}</span>
            )}
          </dd>
        </dl>
        <div className="mt-4 flex flex-wrap gap-2">
          <ButtonLink size="sm" href={words.importing(importHref)}>
            {t('source.replace')}
          </ButtonLink>
          <Button
            size="sm"
            variant="ghost"
            className="text-red-600 dark:text-red-400"
            disabled={isBusy}
            onClick={onRemove}
          >
            {t('source.remove')}
          </Button>
        </div>
      </section>

      <Flagged syllabus={syllabus} />

      {syllabus.rawText !== null && syllabus.rawText !== '' && (
        <section className="card card-pad">
          <h2 className="section-title">{t('source.asReceived')}</h2>
          <p className="mt-1 text-[13px] text-zinc-500">{t('source.asReceivedHint')}</p>
          <pre
            // eslint-disable-next-line jsx-a11y-x/no-noninteractive-tabindex -- the keyboard has to be able to scroll it.
            tabIndex={0}
            translate="no"
            className="mt-3 max-h-[32rem] overflow-auto rounded-md border border-zinc-800 bg-zinc-950 p-3 font-mono text-[12.5px] leading-relaxed whitespace-pre-wrap text-zinc-300"
          >
            {syllabus.rawText}
          </pre>
        </section>
      )}
      <p className="text-[12px] text-zinc-400">
        {t('source.topicsInApp', { count: words.counts(syllabus.units).topics })}
      </p>
    </div>
  );
}
