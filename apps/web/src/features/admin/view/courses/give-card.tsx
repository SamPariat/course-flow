'use client';

import { useTranslations } from 'next-intl';
import { useRef } from 'react';

import { useGiveCourse } from '@/features/courses/viewmodel/use-give-course';
import { usePeopleList } from '@/features/people/viewmodel/use-people-list';
import { useErrorWords } from '@/features/session/viewmodel/use-error-words';
import { Button } from '@/shared/ui/button';
import { Checkbox } from '@/shared/ui/checkbox';
import { SearchField } from '@/shared/ui/search-field';
import { SectionCard } from '@/shared/ui/section-card';
import { Spinner } from '@/shared/ui/spinner';

import { TroubleNote } from './trouble-note';

/** Gives the course to several people at once. */
export function GiveCard({ courseId }: { readonly courseId: string }) {
  const t = useTranslations('courses');
  const words = useErrorWords();
  const list = usePeopleList();
  const giving = useGiveCourse(courseId);
  const searchRef = useRef<HTMLInputElement>(null);
  const count = giving.chosen.length;

  const give = async () => {
    const sent = await giving.give();
    // The button is disabled again: the next thing is to find who else.
    if (sent.outcome === 'saved') searchRef.current?.focus();
  };

  return (
    <SectionCard title={t('give.title')}>
      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          void give();
        }}
      >
        <SearchField
          ref={searchRef}
          label={t('give.search')}
          value={list.search}
          onChange={(text) => {
            list.setSearch(text);
          }}
          onKeyDown={(event) => {
            // Return in the search field must not give the course to whoever was chosen before.
            if (event.key === 'Enter') event.preventDefault();
          }}
        />
        {list.isLoading && <Spinner />}
        {list.errorCode !== undefined && (
          <p role="alert" className="text-[12.5px] text-bad">
            {words.of(list.errorCode)}
          </p>
        )}
        {!list.isLoading && list.errorCode === undefined && list.people.length === 0 && (
          <p className="hint">{t('give.none')}</p>
        )}
        <ul>
          {list.people.map((person) => {
            const hasIt = person.courses.some(({ id }) => id === courseId);
            return (
              <li key={person.id} className="flex flex-wrap items-center gap-x-3">
                <Checkbox
                  disabled={hasIt}
                  checked={hasIt || giving.chosen.includes(person.id)}
                  onChange={(isChosen) => {
                    giving.choose(person.id, isChosen);
                  }}
                  label={
                    <span translate="no" className="min-w-0 wrap-anywhere">
                      {person.displayName} <span className="text-zinc-500">({person.email})</span>
                    </span>
                  }
                />
                {hasIt && <span className="hint">{t('give.has')}</span>}
              </li>
            );
          })}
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
        <p role="status" className="hint">
          {t('give.chosen', { count })}
        </p>
        {giving.isFull && <p className="hint">{t('give.full')}</p>}
        <Button type="submit" variant="primary" disabled={count === 0 || giving.isPending}>
          {giving.isPending ? t('give.sending') : t('give.send', { count })}
        </Button>
        <TroubleNote trouble={giving.trouble} />
      </form>
    </SectionCard>
  );
}
