'use client';

import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';

import { useKeptMaterial } from '@/features/courses/viewmodel/use-kept-material';
import type { Material } from '@/features/courses/viewmodel/use-material-list';
import { Button } from '@/shared/ui/button';
import { useConfirm } from '@/shared/ui/confirm';
import { SectionCard } from '@/shared/ui/section-card';
import { Segmented } from '@/shared/ui/segmented';

import { DeletedMaterial } from './deleted-material';
import type { MaterialChange } from './material-change';
import { type EditorHandle, type EditorStart, MaterialEditor } from './material-editor';
import { MaterialList } from './material-list';

export function MaterialTab({ courseId }: { readonly courseId: string }) {
  const t = useTranslations('courses');
  const shouldGoOn = useConfirm();
  type Show = 'current' | 'deleted';
  const [show, setShow] = useState<Show>('current');
  const kept = useKeptMaterial(courseId);
  const [open, setOpen] = useState<EditorStart | undefined>(
    kept === undefined ? undefined : { kind: kept.kind, key: 0, kept },
  );
  const editorRef = useRef<EditorHandle>(null);
  const newNoteRef = useRef<HTMLButtonElement>(null);
  /** The button that opened the editor, which gets the focus back. */
  const openerRef = useRef<HTMLButtonElement>(null);
  const timesRef = useRef(0);
  /** The title of what was saved last, until something else is opened. */
  const [savedTitle, setSavedTitle] = useState<string>();
  /** The last change to a row, for those who cannot see the list change. */
  const [change, setChange] = useState<MaterialChange>();

  /** Whether the editor can be left: there is none, or nothing in it would be lost, or the person says so. */
  const canLeave = async () => {
    if (open === undefined || editorRef.current?.isUnsaved() !== true) return true;
    const isYes = await shouldGoOn({
      title: t('editor.discardTitle'),
      message: t('editor.discardBody'),
      confirmLabel: t('editor.discard'),
      danger: true,
    });
    if (isYes) editorRef.current.forget();
    return isYes;
  };

  const start = async (kind: Material['kind'], opener: HTMLButtonElement, item?: Material) => {
    if (!(await canLeave())) return;
    openerRef.current = opener;
    timesRef.current += 1;
    setSavedTitle(undefined);
    setOpen({ kind, key: timesRef.current, ...(item !== undefined && { item }) });
  };

  const close = () => {
    setOpen(undefined);
    const opener = openerRef.current;
    (opener?.isConnected === true ? opener : newNoteRef.current)?.focus();
  };

  return (
    <>
      {open !== undefined && (
        <MaterialEditor
          key={open.key}
          courseId={courseId}
          start={open}
          handleRef={editorRef}
          onSaved={(title) => {
            setSavedTitle(title);
            // Another editor may have been opened while this one's save was under way. It stays.
            if (timesRef.current === open.key) close();
          }}
          onClose={() => {
            void canLeave().then((isYes) => {
              if (isYes) close();
            });
          }}
        />
      )}
      <SectionCard title={t('material.title')} isSpaced>
        <div className="flex flex-wrap items-center gap-2">
          <Segmented<Show>
            label={t('material.show')}
            value={show}
            options={[
              { value: 'current', label: t('material.current') },
              { value: 'deleted', label: t('material.deleted') },
            ]}
            onChange={(next) => {
              setChange(undefined);
              setShow(next);
            }}
          />
          <Button
            ref={newNoteRef}
            variant="primary"
            onClick={(event) => {
              void start('NOTE', event.currentTarget);
            }}
          >
            {t('material.addNote')}
          </Button>
          <Button
            onClick={(event) => {
              void start('PDF', event.currentTarget);
            }}
          >
            {t('material.addLink')}
          </Button>
        </div>
        <p role="status" className="hint empty:hidden">
          {savedTitle !== undefined &&
            t.rich('material.saved', { title: () => <span translate="no">{savedTitle}</span> })}
        </p>
        <p role="status" className="sr-only">
          {change !== undefined &&
            t.rich(`material.said.${change.what}`, {
              title: () => <span translate="no">{change.title}</span>,
              // Only the words for a move have places in them.
              place: change.what === 'moved' ? change.place : 0,
              count: change.what === 'moved' ? change.count : 0,
            })}
        </p>
        {show === 'current' ? (
          <MaterialList
            courseId={courseId}
            onEdit={(item, opener) => {
              void start(item.kind, opener, item);
            }}
            onChanged={setChange}
            onGone={() => {
              newNoteRef.current?.focus();
            }}
          />
        ) : (
          <DeletedMaterial
            courseId={courseId}
            onChanged={setChange}
            onGone={() => {
              newNoteRef.current?.focus();
            }}
          />
        )}
      </SectionCard>
    </>
  );
}
