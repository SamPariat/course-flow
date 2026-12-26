'use client';

import { Check, FileUp, PencilLine } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Tabs as Radix } from 'radix-ui';
import { type Ref, useRef, useState } from 'react';

import { useErrorWords } from '@/features/session/viewmodel/use-error-words';
import { NotFoundContent } from '@/features/shell/view/not-found-content';
import { Badge } from '@/shared/ui/badge';
import { Button, ButtonLink } from '@/shared/ui/button';
import { useConfirm } from '@/shared/ui/confirm';
import { EmptyState } from '@/shared/ui/empty-state';
import { useToast } from '@/shared/ui/toast';
import { useFocusOn } from '@/shared/ui/use-focus-on';
import { useLeaveGuard } from '@/shared/ui/use-leave-guard';

import type { ErrorCode, Syllabus } from '../viewmodel/syllabus-types';
import { syllabusWords as words } from '../viewmodel/syllabus-words';
import { useSubject } from '../viewmodel/use-subject';
import { useReceivedSyllabi, useSyllabus } from '../viewmodel/use-syllabus';
import { useSyllabusActions } from '../viewmodel/use-syllabus-actions';
import { useSyllabusSaving } from '../viewmodel/use-syllabus-saving';

import { ProblemNote } from './problem-note';
import { SavingBanner } from './saving-banner';
import { SourcePanel } from './source-panel';
import { SyllabusEditor } from './syllabus-editor';
import { Repeats, SyllabusTree } from './syllabus-tree';
import { TabStrip } from './tab-strip';
import { useLostFocus } from './use-lost-focus';

const CONTENT = 'content';
const SOURCE = 'source';
const PASTE_CHOICE = { name: 'source', value: 'paste' } as const;

interface SubjectSyllabusProps {
  readonly subjectId: string;
  /** The import page for this subject. It may carry a query. */
  readonly importHref: string;
}

function NoSyllabus({
  subjectId,
  importHref,
  canEdit,
  headingRef,
  onByHand,
}: Readonly<{
  subjectId: string;
  importHref: string;
  canEdit: boolean;
  headingRef: Ref<HTMLDivElement>;
  onByHand(): void;
}>) {
  const t = useTranslations('syllabus');
  const [document] = useReceivedSyllabi(subjectId, canEdit).documents ?? [];
  return (
    <div ref={headingRef} tabIndex={-1} className="card card-pad">
      <EmptyState
        icon={<FileUp size={20} />}
        title={t('page.none')}
        action={
          canEdit ? (
            <>
              {document !== undefined && (
                <ButtonLink variant="primary" href={words.importing(importHref, { name: 'doc', value: document.id })}>
                  {t('page.review')}
                </ButtonLink>
              )}
              <ButtonLink
                variant={document === undefined ? 'primary' : 'secondary'}
                href={words.importing(importHref, document === undefined ? undefined : PASTE_CHOICE)}
              >
                {t('page.pasteOrUpload')}
              </ButtonLink>
              <Button variant="ghost" onClick={onByHand}>
                {t('page.byHand')}
              </Button>
            </>
          ) : undefined
        }
      >
        <p>{t('page.noneBody')}</p>
        {document !== undefined && (
          <p className="mt-2">
            {t.rich('page.noneDocument', {
              label: words.sourceName(document.label),
              content: (chunks) => <span translate="no">{chunks}</span>,
            })}
          </p>
        )}
      </EmptyState>
    </div>
  );
}

/**
 * A subject's syllabus: the units and topics, and for whoever may change it, editing, importing, merging and removing.
 * It needs a `ToastProvider` and a `ConfirmProvider` above it, which every private page has.
 */
export function SubjectSyllabus({ subjectId, importHref }: Readonly<SubjectSyllabusProps>) {
  const t = useTranslations('syllabus');
  const errors = useErrorWords();
  const shouldGoOn = useConfirm();
  const toast = useToast();
  const subject = useSubject(subjectId);
  const { syllabus, errorCode, retry } = useSyllabus(subjectId);
  const saving = useSyllabusSaving(subjectId);
  const actions = useSyllabusActions(subjectId);
  useLeaveGuard(saving.pending > 0 || saving.refused.length > 0 || saving.kept.length > 0);
  const [isEditing, setIsEditing] = useState(false);
  const [view, setView] = useState(CONTENT);
  const focusLost = useLostFocus();
  const emptyRef = useRef<HTMLDivElement>(null);
  const editRef = useRef<HTMLButtonElement>(null);
  const doneRef = useRef<HTMLButtonElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const [merges, setMerges] = useState<number>();
  // Merging takes its own button away.
  const treeRef = useFocusOn<HTMLDivElement>(merges);

  if (errorCode === 'NOT_FOUND' || subject.isMissing) return <NotFoundContent />;
  const failed = subject.errorCode ?? errorCode;
  if (failed !== undefined)
    return (
      <ProblemNote
        code={failed}
        retryLabel={t('tryAgain')}
        onRetry={() => {
          subject.retry();
          retry();
        }}
      />
    );
  if (syllabus === undefined || subject.subject === undefined)
    return (
      <p role="status" className="py-6 text-[13.5px] text-zinc-500">
        {t('loading')}
      </p>
    );

  const { canEdit } = subject;
  const { short } = subject.subject;
  const isBusy = actions.isBusy || saving.pending > 0;
  const shouldShowTabs = canEdit && syllabus !== null;

  /** After a conflict the newer version has been loaded already, so nothing is to be reloaded. */
  const why = (code: ErrorCode) => (code === 'CONFLICT' ? t('page.newer') : errors.of(code));

  const merge = async (present: Syllabus) => {
    const count = present.repeats.length;
    const { version: merged } = await actions.merge(present.version);
    if (merged === undefined) return;
    setMerges((done = 0) => done + 1);
    toast(t('tree.merged', { count }), {
      action: {
        label: t('tree.undo'),
        run: () => {
          // Said in a toast, which is there also after this page was left.
          void actions.undo(merged).then(({ errorCode: code }) => {
            if (code !== undefined) toast(t('tree.undoFailed', { reason: why(code) }), { tone: 'error' });
          });
        },
      },
    });
  };

  const remove = async (present: Syllabus) => {
    const isSure = await shouldGoOn({
      title: t('source.removeTitle', { short }),
      message: t('source.removeMessage'),
      confirmLabel: t('source.remove'),
      danger: true,
    });
    if (!isSure || !(await actions.remove(present.version))) return;
    setIsEditing(false);
    setView(CONTENT);
    focusLost(() => emptyRef.current);
    toast(t('source.removed'));
  };

  /** The button that was pressed goes, and what takes its place gets the focus. */
  const startEditing = () => {
    setIsEditing(true);
    focusLost(() => doneRef.current);
  };

  const startByHand = () => {
    setIsEditing(true);
    focusLost(() => rootRef.current?.querySelector<HTMLElement>('[data-focus="add-unit"]'));
  };

  const content = () => {
    if (isEditing && canEdit)
      return (
        <>
          <p className="mb-3 rounded-md border border-zinc-800 bg-zinc-900 px-3 py-2 text-[12.5px] text-zinc-400">
            {t('page.editing')}
          </p>
          <SyllabusEditor key={saving.epoch} syllabus={syllabus} pending={saving.pending} save={saving.save} />
        </>
      );
    if (syllabus === null)
      return (
        <NoSyllabus
          subjectId={subjectId}
          importHref={importHref}
          canEdit={canEdit}
          headingRef={emptyRef}
          onByHand={startByHand}
        />
      );
    if (syllabus.units.length === 0)
      return (
        <EmptyState
          title={t('page.noUnits')}
          action={canEdit ? <Button onClick={startByHand}>{t('page.addUnits')}</Button> : undefined}
        />
      );
    return (
      <div className="space-y-4">
        {canEdit && <Repeats repeats={syllabus.repeats} isBusy={isBusy} onMerge={() => void merge(syllabus)} />}
        <div ref={treeRef} tabIndex={-1}>
          <SyllabusTree syllabus={syllabus} />
        </div>
      </div>
    );
  };

  return (
    <div ref={rootRef}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="min-w-0 flex-1 basis-64 text-[13px] text-zinc-400">{canEdit ? t('everyone') : t('readOnly')}</p>
        {syllabus?.code !== undefined && syllabus.code !== null && (
          <Badge>
            <span translate="no">{syllabus.code}</span>
          </Badge>
        )}
        {canEdit && isEditing && (
          <Button
            ref={doneRef}
            variant="primary"
            icon={<Check size={15} />}
            onClick={() => {
              setIsEditing(false);
              // With no syllabus there is no button to edit one: the empty state is what is there.
              focusLost(() => editRef.current ?? emptyRef.current);
            }}
          >
            {t('page.done')}
          </Button>
        )}
        {canEdit && !isEditing && syllabus !== null && (
          <Button
            ref={editRef}
            icon={<PencilLine size={15} />}
            onClick={() => {
              setView(CONTENT);
              startEditing();
            }}
          >
            {t('page.edit')}
          </Button>
        )}
      </div>

      <output className="sr-only">
        {saving.pending > 0 && saving.problem === undefined ? t('editor.saving') : ''}
      </output>
      <SavingBanner saving={saving} />
      {actions.errorCode !== undefined && (
        <p role="alert" className="mb-3 text-[13px] text-bad">
          {why(actions.errorCode)}
        </p>
      )}

      {/* The same elements with and without the tabs, so that the editor stays when the first change makes them. */}
      <Radix.Root
        value={view}
        onValueChange={(next) => {
          setIsEditing(false);
          setView(next);
        }}
      >
        {shouldShowTabs && (
          <div className="mb-3">
            <TabStrip
              label={t('page.views')}
              value={view}
              tabs={[
                { value: CONTENT, label: t('page.content') },
                { value: SOURCE, label: t('page.source') },
              ]}
            />
          </div>
        )}
        <Radix.Content
          value={CONTENT}
          {...(!shouldShowTabs && { role: 'presentation', tabIndex: -1, 'aria-labelledby': undefined })}
        >
          {content()}
        </Radix.Content>
        {shouldShowTabs && (
          <Radix.Content value={SOURCE}>
            <SourcePanel
              syllabus={syllabus}
              importHref={importHref}
              isBusy={isBusy}
              onRemove={() => void remove(syllabus)}
            />
          </Radix.Content>
        )}
      </Radix.Root>
    </div>
  );
}
