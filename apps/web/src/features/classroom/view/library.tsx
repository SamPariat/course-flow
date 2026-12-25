'use client';

import { BookOpen, Search } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { ProblemNote } from '@/features/syllabus/view/problem-note';
import { EmptyState } from '@/shared/ui/empty-state';
import { Select } from '@/shared/ui/select';

import { itemKinds, itemStatuses, useLibrary } from '../viewmodel/use-library';

import { LibraryRow } from './library-row';

/** The stylesheet has no empty choice, so "all of them" is written as this. */
const ALL = 'all';

function Filters({ library }: { readonly library: ReturnType<typeof useLibrary> }) {
  const t = useTranslations('classroom');
  const { filters, choose, subjects } = library;
  return (
    <div className="mb-3 flex flex-wrap items-center gap-2">
      <div className="relative min-w-48 flex-1">
        <Search
          size={13}
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-zinc-500"
        />
        <input
          className="field h-8 pl-7"
          placeholder={t('library.searchPlaceholder')}
          aria-label={t('library.search')}
          value={filters.words}
          onChange={(event) => {
            choose({ words: event.target.value });
          }}
        />
      </div>
      <Select
        aria-label={t('library.subject')}
        className="w-auto max-w-full"
        isContent
        isSizedToOptions
        value={filters.subjectId === '' ? ALL : filters.subjectId}
        options={[
          { value: ALL, label: t('library.allSubjects') },
          ...subjects.map((subject) => ({ value: subject.id, label: subject.name })),
        ]}
        onChange={(value) => {
          choose({ subjectId: value === ALL ? '' : value });
        }}
      />
      <Select
        aria-label={t('library.type')}
        className="w-auto"
        isSizedToOptions
        value={filters.kind === '' ? ALL : filters.kind}
        options={[
          { value: ALL, label: t('library.allTypes') },
          ...itemKinds.map((kind) => ({ value: kind, label: t(`kinds.${kind}`) })),
        ]}
        onChange={(value) => {
          choose({ kind: itemKinds.find((kind) => kind === value) ?? '' });
        }}
      />
      <Select
        aria-label={t('library.status')}
        className="w-auto"
        isSizedToOptions
        value={filters.status === '' ? ALL : filters.status}
        options={[
          { value: ALL, label: t('library.anyStatus') },
          ...itemStatuses.map((status) => ({ value: status, label: t(`status.${status}`) })),
        ]}
        onChange={(value) => {
          choose({ status: itemStatuses.find((status) => status === value) ?? '' });
        }}
      />
    </div>
  );
}

/** The course material published to the person. */
export function Library() {
  const t = useTranslations('classroom');
  const library = useLibrary();
  const { total, errorCode, retry, groups, shown } = library;

  if (errorCode === 'FEATURE_OFF')
    return (
      <EmptyState icon={<BookOpen size={22} aria-hidden />} title={t('library.offTitle')}>
        <ProblemNote code={errorCode} />
      </EmptyState>
    );
  if (errorCode !== undefined)
    return <ProblemNote code={errorCode} retryLabel={t('library.tryAgain')} onRetry={retry} />;
  if (total === undefined)
    return (
      <p role="status" className="py-10 text-center text-[13.5px] text-zinc-500">
        {t('library.loading')}
      </p>
    );

  return (
    <div>
      <p className="mb-3 max-w-2xl text-[13px] text-zinc-500">{t('library.intro')}</p>
      <div className="mt-3">
        {total === 0 ? (
          <EmptyState icon={<BookOpen size={22} aria-hidden />} title={t('library.emptyTitle')}>
            {t('library.emptyBody')}
          </EmptyState>
        ) : (
          <>
            <Filters library={library} />
            {/* Said aloud. It is read again only when its words change, not for every letter typed. */}
            <output className="sr-only">{t('library.found', { count: shown })}</output>
            <p className="mb-2 text-[12.5px] text-zinc-500">
              {t.rich('library.count', { count: shown, figure: (chunks) => <span className="num">{chunks}</span> })}
            </p>
            {shown === 0 ? (
              <p className="rounded-md border border-dashed border-zinc-700 px-3 py-4 text-[13px] text-zinc-500">
                {t('library.noMatch')}
              </p>
            ) : (
              <div className="space-y-3">
                {groups.map(({ subject, items }) => (
                  <section key={subject.id} className="card overflow-hidden">
                    <h2 className="flex h-8 items-center gap-2 border-b border-zinc-800 px-3 text-[12.5px] font-semibold text-zinc-200">
                      <span className="truncate" translate="no">
                        {subject.name}
                      </span>
                      <span className="num ml-auto font-normal text-zinc-500">{items.length}</span>
                    </h2>
                    <ul className="divide-y divide-zinc-800">
                      {items.map((item) => (
                        <LibraryRow key={item.id} item={item} />
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
