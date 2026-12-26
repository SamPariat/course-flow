'use client';

import { ArrowDown, ArrowUp } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';

import { type Material, useMaterialList } from '@/features/courses/viewmodel/use-material-list';
import { Badge } from '@/shared/ui/badge';
import { Button, IconButton } from '@/shared/ui/button';
import { useConfirm } from '@/shared/ui/confirm';
import { Spinner } from '@/shared/ui/spinner';

import { ListProblem } from './list-problem';
import type { MaterialChange } from './material-change';
import { TroubleNote } from './trouble-note';

interface MaterialListProps {
  readonly courseId: string;
  onEdit(item: Material, opener: HTMLButtonElement): void;
  /** What was done, once it is, or nothing while the next is under way. */
  onChanged(change: MaterialChange | undefined): void;
  /** After something left the list, with the button that did it. */
  onGone(): void;
}

interface Moved {
  readonly id: string;
  readonly direction: 'DOWN' | 'UP';
  /** Where it was before. */
  readonly from: number;
}

/** In the order students see it. */
export function MaterialList(props: Readonly<MaterialListProps>) {
  const { courseId } = props;
  const t = useTranslations('courses');
  const shouldGoOn = useConfirm();
  const list = useMaterialList(courseId, false);
  const listRef = useRef<HTMLUListElement>(null);
  const [moved, setMoved] = useState<Moved>();
  /** The move whose row has had the focus already. */
  const followedRef = useRef<Moved>(undefined);

  // At an end of the list the arrow that was pressed is disabled, and the focus would be lost with it.
  useEffect(() => {
    if (moved === undefined || followedRef.current === moved) return;
    const rows = [...(listRef.current?.children ?? [])];
    const place = rows.findIndex((child) => child instanceof HTMLElement && child.dataset['id'] === moved.id);
    // The new order is not on the screen yet.
    if (place === moved.from) return;
    followedRef.current = moved;
    const row = rows[place];
    // Only when the focus was lost with the arrow or is still in the row: not out of what is being written elsewhere.
    if (row === undefined || !(document.activeElement === document.body || row.contains(document.activeElement)))
      return;
    const arrows = [...row.querySelectorAll<HTMLButtonElement>('[data-move]')];
    const pressed = arrows.find((arrow) => arrow.dataset['move'] === moved.direction && !arrow.disabled);
    (pressed ?? arrows.find((arrow) => !arrow.disabled))?.focus();
  }, [moved, list.items]);

  const move = async (item: Material, direction: 'DOWN' | 'UP', from: number) => {
    const { id, title } = item;
    const count = list.items?.length ?? 0;
    props.onChanged(undefined);
    const sent = await list.move(id, direction);
    if (sent.outcome !== 'saved') return;
    setMoved({ id, direction, from });
    // Places are counted from 1.
    props.onChanged({ what: 'moved', title, place: from + (direction === 'UP' ? 0 : 2), count });
  };

  const publish = async ({ id, title, published }: Material) => {
    props.onChanged(undefined);
    const sent = await list.setPublished(id, !published);
    if (sent.outcome === 'saved') props.onChanged({ what: published ? 'unpublished' : 'published', title });
  };

  const remove = async (item: Material) => {
    const isYes = await shouldGoOn({
      title: t('material.deleteTitle', { title: item.title }),
      message: t('material.deleteBody'),
      confirmLabel: t('material.delete'),
      danger: true,
    });
    if (!isYes) return;
    props.onChanged(undefined);
    const sent = await list.remove(item.id);
    if (sent.outcome !== 'saved') return;
    props.onChanged({ what: 'deleted', title: item.title });
    props.onGone();
  };

  return (
    <>
      <TroubleNote trouble={list.trouble} />
      <ListProblem code={list.errorCode} onRetry={list.retry} />
      {list.isLoading && <Spinner />}
      {list.items?.length === 0 && <p className="hint">{t('material.none')}</p>}
      <ul ref={listRef} className="divide-y divide-zinc-800">
        {list.items?.map((item, place) => {
          const { title } = item;
          return (
            <li key={item.id} data-id={item.id} className="flex flex-wrap items-center gap-2 py-2">
              <span className="min-w-48 flex-1 wrap-anywhere">
                <span translate="no" className="block text-[13px] text-zinc-100">
                  {title}
                </span>
                <span className="flex flex-wrap items-center gap-2">
                  <Badge>{t(`material.kinds.${item.kind}`)}</Badge>
                  <Badge tone={item.published ? 'green' : 'amber'}>
                    {item.published ? t('material.published') : t('material.draft')}
                  </Badge>
                </span>
                {item.url !== null && (
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    translate="no"
                    className="block text-[12px] break-all text-zinc-400 underline"
                  >
                    {item.url}
                  </a>
                )}
              </span>
              <span className="flex flex-wrap items-center gap-1">
                <IconButton
                  label={t('material.up', { title })}
                  data-move="UP"
                  disabled={place === 0}
                  aria-disabled={list.isPending}
                  onClick={() => {
                    void move(item, 'UP', place);
                  }}
                >
                  <ArrowUp size={15} aria-hidden />
                </IconButton>
                <IconButton
                  label={t('material.down', { title })}
                  data-move="DOWN"
                  disabled={place === (list.items?.length ?? 0) - 1}
                  aria-disabled={list.isPending}
                  onClick={() => {
                    void move(item, 'DOWN', place);
                  }}
                >
                  <ArrowDown size={15} aria-hidden />
                </IconButton>
                <Button
                  size="sm"
                  aria-label={t('material.editFor', { title })}
                  onClick={(event) => {
                    props.onEdit(item, event.currentTarget);
                  }}
                >
                  {t('material.edit')}
                </Button>
                <Button
                  size="sm"
                  aria-label={t(item.published ? 'material.unpublishFor' : 'material.publishFor', { title })}
                  aria-disabled={list.isPending}
                  onClick={() => {
                    void publish(item);
                  }}
                >
                  {item.published ? t('material.unpublish') : t('material.publish')}
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  aria-label={t('material.deleteFor', { title })}
                  aria-disabled={list.isPending}
                  onClick={() => {
                    void remove(item);
                  }}
                >
                  {t('material.delete')}
                </Button>
              </span>
            </li>
          );
        })}
      </ul>
    </>
  );
}
