'use client';

import { useTranslations } from 'next-intl';

import { useMaterialList } from '@/features/courses/viewmodel/use-material-list';
import { Button } from '@/shared/ui/button';
import { Spinner } from '@/shared/ui/spinner';

import { adminWords } from '../../viewmodel/admin-words';

import { ListProblem } from './list-problem';
import type { MaterialChange } from './material-change';
import { TroubleNote } from './trouble-note';

/** What can still be brought back, newest first. */
interface DeletedMaterialProps {
  readonly courseId: string;
  onGone(): void;
  /** What was done, once it is, or nothing while the next is under way. */
  onChanged(change: MaterialChange | undefined): void;
}

export function DeletedMaterial(props: Readonly<DeletedMaterialProps>) {
  const { courseId } = props;
  const t = useTranslations('courses');
  const list = useMaterialList(courseId, true);

  const restore = async (id: string, title: string) => {
    props.onChanged(undefined);
    const sent = await list.restore(id);
    if (sent.outcome !== 'saved') return;
    props.onChanged({ what: 'restored', title });
    props.onGone();
  };

  return (
    <>
      <p className="hint">{t('material.restoredHint')}</p>
      <TroubleNote trouble={list.trouble} />
      <ListProblem code={list.errorCode} onRetry={list.retry} />
      {list.isLoading && <Spinner />}
      {list.items?.length === 0 && <p className="hint">{t('material.noneDeleted')}</p>}
      <ul className="divide-y divide-zinc-800">
        {list.items?.map((item) => (
          <li key={item.id} className="flex flex-wrap items-center gap-2 py-2">
            <span className="min-w-48 flex-1 wrap-anywhere">
              <span translate="no" className="block text-[13px] text-zinc-100">
                {item.title}
              </span>
              {item.deletedAt !== null && (
                <span className="hint">{t('material.deletedOn', { date: adminWords.day(item.deletedAt) })}</span>
              )}
            </span>
            <Button
              size="sm"
              aria-label={t('material.restoreFor', { title: item.title })}
              aria-disabled={list.isPending}
              onClick={() => {
                void restore(item.id, item.title);
              }}
            >
              {t('material.restore')}
            </Button>
          </li>
        ))}
      </ul>
    </>
  );
}
