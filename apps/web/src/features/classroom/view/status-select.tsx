'use client';

import { useTranslations } from 'next-intl';

import { Select } from '@/shared/ui/select';

import { itemStatuses, type LibraryItem } from '../viewmodel/use-library';

interface StatusSelectProps {
  readonly title: string;
  readonly value: LibraryItem['status'];
  onChange(status: LibraryItem['status']): void;
}

export function StatusSelect({ title, value, onChange }: Readonly<StatusSelectProps>) {
  const t = useTranslations('classroom');
  return (
    <Select
      look="small"
      className="h-6 rounded-sm border border-zinc-700 bg-zinc-950 px-1 text-[12px] text-zinc-300 focus:border-accent-600 focus:outline-none"
      value={value}
      aria-label={t('library.statusOf', { title })}
      options={itemStatuses.map((status) => ({ value: status, label: t(`status.${status}`) }))}
      onChange={(next) => {
        const chosen = itemStatuses.find((status) => status === next);
        if (chosen !== undefined) onChange(chosen);
      }}
    />
  );
}
