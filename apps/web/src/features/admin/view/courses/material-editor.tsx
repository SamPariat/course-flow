'use client';

import { useTranslations } from 'next-intl';
import { type RefObject, useEffect, useImperativeHandle, useRef, useState } from 'react';

import type { MaterialDraft } from '@/features/courses/viewmodel/use-kept-material';
import { useMaterialEditor } from '@/features/courses/viewmodel/use-material-editor';
import { type MaterialText, useMaterialItem } from '@/features/courses/viewmodel/use-material-item';
import type { Material } from '@/features/courses/viewmodel/use-material-list';
import { Button } from '@/shared/ui/button';
import { useConfirm } from '@/shared/ui/confirm';
import { SectionCard } from '@/shared/ui/section-card';
import { Segmented } from '@/shared/ui/segmented';
import { Spinner } from '@/shared/ui/spinner';
import { useLeaveGuard } from '@/shared/ui/use-leave-guard';

import { FormText } from './form-text';
import { LinkKindChoice } from './link-kind-choice';
import { ListProblem } from './list-problem';
import { NewerVersion } from './newer-version';
import { NoteFileField } from './note-file-field';
import { NoteText } from './note-text';
import { TroubleNote } from './trouble-note';

export interface EditorStart {
  readonly kind: Material['kind'];
  readonly item?: Material;
  /** Differs each time the editor is opened. */
  readonly key: number;
  /** What was being written when the page was left, to go on with. */
  readonly kept?: MaterialDraft;
}

/** What the editor tells the one who may take it away. */
export interface EditorHandle {
  /** Whether something would be lost. */
  isUnsaved(): boolean;
  /** For when the person says it may be. */
  forget(): void;
}

interface MaterialEditorProps {
  readonly courseId: string;
  readonly start: EditorStart;
  /** Asked before the editor is left for another. */
  readonly handleRef: RefObject<EditorHandle | null>;
  onSaved(title: string): void;
  onClose(): void;
}

/** A note is read with its text before it can be changed. A link has all it needs in the list. */
export function MaterialEditor(props: Readonly<MaterialEditorProps>) {
  const { item, kind, kept } = props.start;
  // What was typed is kept with the version it was typed over, so nothing is read anew.
  if (kept !== undefined) return <EditorForm {...props} {...(kept.base !== undefined && { item: kept.base })} />;
  if (item === undefined) return <EditorForm {...props} />;
  if (kind === 'NOTE') return <OpenedNote {...props} id={item.id} />;
  return <EditorForm {...props} item={{ ...item, markdown: null }} />;
}

function OpenedNote(props: Readonly<MaterialEditorProps & { readonly id: string }>) {
  const t = useTranslations('courses');
  const read = useMaterialItem(props.id);
  if (read.item !== undefined) return <EditorForm {...props} item={read.item} />;
  return (
    <SectionCard title={t('editor.editNote')}>
      <ListProblem code={read.errorCode} onRetry={read.retry} />
      {read.errorCode === undefined && <Spinner />}
      <Button
        variant="ghost"
        onClick={() => {
          props.onClose();
        }}
      >
        {t('editor.close')}
      </Button>
    </SectionCard>
  );
}

function EditorForm(props: Readonly<MaterialEditorProps & { readonly item?: MaterialText }>) {
  const { courseId, start, item, handleRef } = props;
  const t = useTranslations('courses');
  const shouldGoOn = useConfirm();
  const source = {
    kind: start.kind,
    ...(item !== undefined && { item }),
    ...(start.kept !== undefined && { kept: start.kept }),
  };
  const editor = useMaterialEditor(courseId, source, (title) => {
    props.onSaved(title);
  });
  const { form } = editor;
  const isNote = start.kind === 'NOTE';
  const [view, setView] = useState<'preview' | 'write'>('write');
  const titleRef = useRef<HTMLDivElement>(null);

  useImperativeHandle(handleRef, () => ({ isUnsaved: () => editor.isUnsaved, forget: editor.forgetDraft }));
  useLeaveGuard(editor.isUnsaved);
  // Coming back to a page does not move the focus, as opening the editor by a button does.
  const isAsked = start.kept === undefined;
  useEffect(() => {
    if (isAsked) titleRef.current?.querySelector('input')?.focus();
  }, [isAsked]);

  const readFile = async (file: File) => {
    if (form.state.values.markdown.trim() !== '') {
      const isYes = await shouldGoOn({
        title: t('editor.replaceTitle'),
        message: t('editor.replaceBody'),
        confirmLabel: t('editor.replace'),
      });
      if (!isYes) return;
    }
    await editor.readFile(file);
    setView('write');
  };

  const headings = isNote
    ? ({ new: 'editor.newNote', old: 'editor.editNote' } as const)
    : ({ new: 'editor.newLink', old: 'editor.editLink' } as const);
  const heading = editor.isNew ? headings.new : headings.old;
  const save = editor.isNew ? 'editor.add' : 'editor.save';

  return (
    <SectionCard title={t(heading)}>
      <form
        noValidate
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          void form.handleSubmit();
        }}
      >
        <form.Subscribe selector={(state) => state.submissionAttempts}>
          {(attempt) => (
            <>
              {!isNote && (
                <form.Field name="kind">
                  {(field) => <LinkKindChoice field={field} isDisabled={editor.isPending} />}
                </form.Field>
              )}
              <div ref={titleRef}>
                <form.Field name="title">
                  {(field) => (
                    <FormText
                      field={field}
                      label={t('editor.title')}
                      attempt={attempt}
                      translate="no"
                      // Nothing is typed over what is on its way: it would be lost when the editor closes.
                      readOnly={editor.isPending}
                    />
                  )}
                </form.Field>
              </div>
              {isNote ? (
                <>
                  <Segmented<'preview' | 'write'>
                    label={t('editor.view')}
                    value={view}
                    options={[
                      { value: 'write', label: t('editor.write') },
                      { value: 'preview', label: t('editor.preview') },
                    ]}
                    onChange={setView}
                  />
                  <form.Field name="markdown">
                    {(field) => <NoteText field={field} view={view} attempt={attempt} isReadOnly={editor.isPending} />}
                  </form.Field>
                  <NoteFileField problem={editor.fileProblem} isDisabled={editor.isPending} onChoose={readFile} />
                </>
              ) : (
                <form.Field name="url">
                  {(field) => (
                    <FormText
                      field={field}
                      label={t('editor.url')}
                      hint={t('editor.linkWarning')}
                      attempt={attempt}
                      type="url"
                      readOnly={editor.isPending}
                      translate="no"
                    />
                  )}
                </form.Field>
              )}
            </>
          )}
        </form.Subscribe>
        {editor.newer !== undefined && (
          <NewerVersion newer={editor.newer} onUse={editor.takeNewer} onKeep={editor.keepMine} />
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="primary" disabled={editor.isPending || editor.newer !== undefined}>
            {t(editor.isPending ? 'editor.saving' : save)}
          </Button>
          <Button
            variant="ghost"
            disabled={editor.isPending}
            onClick={() => {
              props.onClose();
            }}
          >
            {t('editor.close')}
          </Button>
        </div>
        {/* The newer version above says it in better words. */}
        <TroubleNote trouble={editor.trouble} isSaid={editor.newer !== undefined} />
      </form>
    </SectionCard>
  );
}
