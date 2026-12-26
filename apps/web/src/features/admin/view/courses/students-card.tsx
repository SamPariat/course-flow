'use client';

import { useTranslations } from 'next-intl';
import { useRef } from 'react';

import { useCourseStudents } from '@/features/courses/viewmodel/use-course-students';
import type { ManagedCourse } from '@/features/courses/viewmodel/use-managed-courses';
import { useErrorWords } from '@/features/session/viewmodel/use-error-words';
import { Button } from '@/shared/ui/button';
import { useConfirm } from '@/shared/ui/confirm';
import { SearchField } from '@/shared/ui/search-field';
import { SectionCard } from '@/shared/ui/section-card';
import { Spinner } from '@/shared/ui/spinner';

import { TroubleNote } from './trouble-note';

export function StudentsCard({ course }: { readonly course: ManagedCourse }) {
  const t = useTranslations('courses');
  const words = useErrorWords();
  const shouldGoOn = useConfirm();
  const list = useCourseStudents(course.id);
  const searchRef = useRef<HTMLInputElement>(null);

  const take = async (person: (typeof list.students)[number]) => {
    const isYes = await shouldGoOn({
      title: t('students.takeTitle', { name: person.displayName }),
      message: t('students.takeBody'),
      confirmLabel: t('students.takeConfirm'),
      danger: true,
    });
    if (!isYes) return;
    const sent = await list.take(person);
    // The row and its button are gone.
    if (sent.outcome === 'saved') searchRef.current?.focus();
  };

  return (
    <SectionCard title={t('students.title')} isSpaced>
      {course.visibility === 'EVERYONE' && <p className="hint">{t('students.open')}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <SearchField
          ref={searchRef}
          label={t('students.search')}
          value={list.search}
          onChange={(text) => {
            list.setSearch(text);
          }}
        />
        {list.total !== undefined && (
          <p role="status" className="hint">
            {t('students.count', { count: list.total })}
          </p>
        )}
      </div>
      <TroubleNote trouble={list.trouble} />
      {list.errorCode !== undefined && (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="text-[12.5px] text-bad">
            {words.of(list.errorCode)}
          </p>
          <Button
            size="sm"
            onClick={() => {
              list.retry();
            }}
          >
            {t('retry')}
          </Button>
        </div>
      )}
      {list.isLoading && <Spinner />}
      {!list.isLoading && list.errorCode === undefined && list.students.length === 0 && (
        <p className="hint">{list.search.trim() === '' ? t('students.none') : t('students.noMatch')}</p>
      )}
      <ul>
        {list.students.map((person) => (
          <li key={person.id} className="flex flex-wrap items-center gap-2 py-1">
            <span translate="no" className="min-w-40 flex-1 wrap-anywhere">
              <span className="block text-[13px] text-zinc-100">{person.displayName}</span>
              <span className="block text-[12px] text-zinc-500">{person.email}</span>
            </span>
            <Button
              size="sm"
              variant="ghost"
              aria-label={t('students.takeFor', { name: person.displayName })}
              aria-disabled={list.isTaking}
              onClick={() => {
                void take(person);
              }}
            >
              {t('students.take')}
            </Button>
          </li>
        ))}
      </ul>
      {list.hasMore && (
        <Button
          disabled={list.isLoadingMore}
          onClick={() => {
            list.loadMore();
          }}
        >
          {list.isLoadingMore ? t('loading') : t('more')}
        </Button>
      )}
    </SectionCard>
  );
}
