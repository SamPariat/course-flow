'use client';

import { ChevronDown } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { Button } from '@/shared/ui/button';

import type { Syllabus, Unit } from '../viewmodel/syllabus-types';
import { syllabusWords as words } from '../viewmodel/syllabus-words';

function UnitCard({ unit, isOpen, onToggle }: Readonly<{ unit: Unit; isOpen: boolean; onToggle(): void }>) {
  const t = useTranslations('syllabus');
  return (
    <li data-unit className="card">
      <h3>
        <button
          type="button"
          aria-expanded={isOpen}
          onClick={onToggle}
          className="flex min-h-16 w-full items-center gap-4 rounded-xl px-4 py-3.5 text-left hover:bg-white/[0.03] sm:px-5"
        >
          <span className="min-w-0 flex-1">
            <span
              className="block font-[family-name:var(--font-display)] text-[19px] leading-snug break-words text-zinc-50"
              translate="no"
            >
              {unit.title === '' ? unit.label : `${unit.label}: ${unit.title}`}
            </span>
            <span className="num mt-0.5 block text-[13px] text-zinc-400">
              {t('counts.topics', { count: unit.topics.length })}
            </span>
            {/* Some syllabi number their units and give no names: say what is inside. */}
            {unit.title === '' && !isOpen && (
              <span className="mt-0.5 block truncate text-[13px] text-zinc-500" translate="no">
                {unit.topics
                  .slice(0, 4)
                  .map((topic) => topic.name)
                  .join(', ')}
              </span>
            )}
          </span>
          <ChevronDown
            size={18}
            aria-hidden
            className={`shrink-0 text-zinc-400 transition-transform ${isOpen ? 'rotate-180' : ''}`}
          />
        </button>
      </h3>
      {isOpen && (
        <div className="px-4 pb-4 sm:px-5 sm:pb-5">
          <div className="space-y-3">
            {words.byHeading(unit.topics).map((group) => (
              <section key={group.topics[0]?.id} aria-label={group.heading}>
                {group.heading !== undefined && (
                  <h4 className="mb-1.5 text-[13px] font-medium text-zinc-300" translate="no">
                    {group.heading}
                  </h4>
                )}
                <ul className="rounded-lg border border-zinc-800">
                  {group.topics.map((topic) => (
                    <li
                      key={topic.id}
                      className="group/row flex min-h-11 items-center gap-2 border-t border-zinc-800/70 pr-2 pl-4 first:border-t-0"
                    >
                      <span className="min-w-0 flex-1 py-2 text-[14px] break-words text-zinc-100" translate="no">
                        {group.heading === undefined ? words.label(topic) : words.underHeading(topic)}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </div>
      )}
    </li>
  );
}

/** Units, one open at a time, so that a long syllabus stays short. */
export function SyllabusTree({ syllabus }: { readonly syllabus: Syllabus }) {
  const t = useTranslations('syllabus');
  const [open, setOpen] = useState<string | undefined>(syllabus.units[0]?.id);
  return (
    <ul className="space-y-3" aria-label={t('tree.units')}>
      {syllabus.units.map((unit) => (
        <UnitCard
          key={unit.id}
          unit={unit}
          isOpen={open === unit.id}
          onToggle={() => {
            setOpen(open === unit.id ? undefined : unit.id);
          }}
        />
      ))}
    </ul>
  );
}

/** Topics the syllabus lists more than once. Only for whoever may change it. */
export function Repeats({
  repeats,
  isBusy,
  onMerge,
}: Readonly<{
  repeats: Syllabus['repeats'];
  isBusy: boolean;
  onMerge(): void;
}>) {
  const t = useTranslations('syllabus');
  if (repeats.length === 0) return null;
  let names = '';
  for (const { keep } of repeats) names = names === '' ? keep.name : t('tree.and', { first: names, next: keep.name });
  return (
    <section
      aria-label={t('tree.repeated')}
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-700 px-4 py-3 sm:px-5"
    >
      <p className="min-w-0 flex-1 basis-64 text-[13.5px] break-words text-zinc-300">
        {t.rich('tree.repeats', { names, content: (chunks) => <span translate="no">{chunks}</span> })}
      </p>
      <Button size="sm" disabled={isBusy} onClick={onMerge}>
        {t('tree.merge')}
      </Button>
    </section>
  );
}
