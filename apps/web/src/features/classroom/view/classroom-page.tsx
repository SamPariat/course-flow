'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Tabs as Radix } from 'radix-ui';

import { TabStrip } from '@/features/syllabus/view/tab-strip';
import { EmptyState } from '@/shared/ui/empty-state';

import { useLibrary } from '../viewmodel/use-library';

import { Library } from './library';

const views = ['playlists', 'notes', 'library', 'bookmarks'] as const;

/** Course Classroom. The Library works; the other tabs come with later milestones. */
export function ClassroomPage() {
  const t = useTranslations('classroom');
  const shell = useTranslations('shell');
  const router = useRouter();
  const asked = useSearchParams().get('tab');
  const view = views.find((name) => name === asked) ?? 'library';
  const { total } = useLibrary();

  return (
    <Radix.Root
      value={view}
      onValueChange={(next) => {
        const chosen = views.find((name) => name === next);
        if (chosen !== undefined) router.replace(`/classroom?tab=${chosen}`, { scroll: false });
      }}
    >
      <div className="mb-4">
        <h1 className="page-title mb-2">{t('title')}</h1>
        <TabStrip
          label={t('views')}
          value={view}
          tabs={views.map((name) => ({
            value: name,
            label: t(`tabs.${name}`),
            count: name === 'library' ? total : undefined,
          }))}
        />
      </div>
      {views.map((name) => (
        <Radix.Content key={name} value={name}>
          {name === 'library' ? (
            <Library />
          ) : (
            <EmptyState title={shell('beingBuilt.title')}>{shell('beingBuilt.body')}</EmptyState>
          )}
        </Radix.Content>
      ))}
    </Radix.Root>
  );
}
