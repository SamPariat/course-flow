'use client';

import { ClipboardPaste, FileUp, Inbox, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Collapsible, Tabs as Radix } from 'radix-ui';
import { useEffect, useRef, useState } from 'react';

import { NotFoundContent } from '@/features/shell/view/not-found-content';
import { Badge } from '@/shared/ui/badge';
import { Button, ButtonLink } from '@/shared/ui/button';
import { useConfirm } from '@/shared/ui/confirm';
import { Field } from '@/shared/ui/field';
import { PageHeader } from '@/shared/ui/page-header';
import { Select } from '@/shared/ui/select';
import { TextArea, TextInput } from '@/shared/ui/text-input';
import { useToast } from '@/shared/ui/toast';
import { useLeaveGuard } from '@/shared/ui/use-leave-guard';

import type { Received, Syllabus } from '../viewmodel/syllabus-types';
import { syllabusWords as words } from '../viewmodel/syllabus-words';
import { useSubject } from '../viewmodel/use-subject';
import { useReceivedSyllabi } from '../viewmodel/use-syllabus';
import { type Mode, useSyllabusImport } from '../viewmodel/use-syllabus-import';

import { DraftPreview } from './draft-preview';
import { ProblemNote } from './problem-note';
import { TabStrip } from './tab-strip';

type Import = ReturnType<typeof useSyllabusImport>;

const RECEIVED = 'received';
const PASTE = 'paste';
const modes: readonly Mode[] = ['AUTO', 'LINES', 'PARAGRAPH', 'JSON'];

function ReceivedDocument({
  document,
  isChosen,
  onChoose,
}: Readonly<{
  document: Received;
  isChosen: boolean;
  onChoose(): void;
}>) {
  const t = useTranslations('syllabus');
  return (
    <label
      className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 ${isChosen ? 'border-accent-400 bg-accent-50/50 dark:border-accent-500/50 dark:bg-accent-500/5' : 'border-zinc-200 dark:border-zinc-800'}`}
    >
      <input
        type="radio"
        name="doc"
        aria-label={document.label}
        className="mt-1 h-4 w-4 accent-accent-600"
        checked={isChosen}
        onChange={onChoose}
      />
      <span className="min-w-0">
        <span className="block font-medium" translate="no">
          {document.label}
        </span>
        <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[13px] text-zinc-500 dark:text-zinc-400">
          <Inbox size={13} /> {t('import.receivedOn', { day: words.day(document.receivedOn) })}
          <Badge>{t(`import.formats.${document.format}`)}</Badge>
          {document.fileName !== null && (
            <span className="break-all" translate="no">
              {document.fileName}
            </span>
          )}
          {document.code !== null && (
            <Badge>
              <span translate="no">{document.code}</span>
            </Badge>
          )}
        </span>
      </span>
    </label>
  );
}

function ReceivedPanel({
  name,
  documents,
  chosen,
  onChoose,
}: Readonly<{
  name: string;
  documents: readonly Received[];
  chosen: Received | undefined;
  onChoose(id: string): void;
}>) {
  const t = useTranslations('syllabus');
  if (documents.length === 0)
    return (
      <div className="rounded-xl border border-dashed border-zinc-300 px-6 py-10 text-center text-sm text-zinc-500 dark:border-zinc-700">
        {t.rich('import.noneReceived', { name, content: (chunks) => <span translate="no">{chunks}</span> })}
      </div>
    );
  return (
    <div className="space-y-4">
      {documents.length > 1 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm dark:border-amber-500/30 dark:bg-amber-500/10">
          {t('import.several')}
        </div>
      )}
      <fieldset className="space-y-2">
        <legend className="sr-only">{t('import.document')}</legend>
        {documents.map((document) => (
          <ReceivedDocument
            key={document.id}
            document={document}
            isChosen={chosen?.id === document.id}
            onChoose={() => {
              onChoose(document.id);
            }}
          />
        ))}
      </fieldset>

      {chosen !== undefined && (
        <>
          <p className="max-w-[80ch] text-[13px] leading-relaxed text-zinc-600 dark:text-zinc-400">
            <span className="font-medium text-zinc-800 dark:text-zinc-200">{t('import.method')}</span>{' '}
            <span translate="no">{chosen.method}</span>
          </p>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <section className="card card-pad min-w-0">
              <h2 className="section-title">{t('import.asReceived')}</h2>
              <pre
                // eslint-disable-next-line jsx-a11y-x/no-noninteractive-tabindex -- the keyboard has to be able to scroll it.
                tabIndex={0}
                translate="no"
                className="mt-3 max-h-[36rem] overflow-auto rounded-lg bg-zinc-50 p-3 font-mono text-[12.5px] leading-relaxed whitespace-pre-wrap dark:bg-zinc-900"
              >
                {chosen.rawText}
              </pre>
            </section>
            <section className="card card-pad min-w-0">
              <h2 className="section-title">{t('import.willImport')}</h2>
              <div
                // eslint-disable-next-line jsx-a11y-x/no-noninteractive-tabindex -- the keyboard has to be able to scroll it.
                tabIndex={0}
                role="region"
                aria-label={t('import.asRead')}
                className="mt-2 max-h-[36rem] overflow-auto pr-1"
              >
                <DraftPreview units={chosen.units} />
              </div>
            </section>
          </div>
          {chosen.readings.length > 0 && (
            <section className="card card-pad">
              <h3 className="section-title">{t('import.readings')}</h3>
              <p className="hint mt-0.5">{t('import.readingsHint')}</p>
              <ol className="mt-3 list-decimal space-y-1 pl-10 text-[13px] text-zinc-600 dark:text-zinc-400">
                {chosen.readings.map((reading) => (
                  <li key={reading} translate="no">
                    {reading}
                  </li>
                ))}
              </ol>
            </section>
          )}
        </>
      )}
    </div>
  );
}

function Problem({ text }: { readonly text: string }) {
  return (
    <p role="alert" className="flex items-start gap-1.5 text-sm text-red-600 dark:text-red-400">
      <TriangleAlert size={15} className="mt-0.5 shrink-0" /> {text}
    </p>
  );
}

function PreviewBody({ form }: { readonly form: Import }) {
  const t = useTranslations('syllabus');
  if (form.isTooLong) return <Problem text={t('import.tooLong')} />;
  if (form.previewErrorCode !== undefined)
    return <ProblemNote code={form.previewErrorCode} retryLabel={t('tryAgain')} onRetry={form.retryPreview} />;
  const { draft } = form;
  if (draft === undefined)
    return (
      <p className="py-8 text-center text-sm text-zinc-500">
        <ClipboardPaste className="mx-auto mb-2 text-zinc-400" size={20} />
        {form.isReading ? t('import.reading') : t('import.empty')}
      </p>
    );
  return draft.problem === null ? (
    <DraftPreview units={draft.units} skipped={draft.skipped} isSplitFromParagraphs={draft.splitFromParagraphs} />
  ) : (
    <Problem text={t(`problems.${draft.problem}`)} />
  );
}

/** Says aloud that the text is being read, and then what was found. */
function Announcement({ form }: { readonly form: Import }) {
  const t = useTranslations('syllabus');
  const { draft, isReading } = form;
  const counts = draft?.problem === null ? words.counts(draft.units) : undefined;
  const found =
    counts === undefined
      ? ''
      : t('counts.summary', {
          units: t('counts.units', { count: counts.units }),
          topics: t('counts.topics', { count: counts.topics }),
          subtopics: t('counts.subtopics', { count: counts.subtopics }),
        });
  return (
    <output className="sr-only" data-testid="read">
      {isReading ? t('import.reading') : found}
    </output>
  );
}

function PastePanel({ form }: { readonly form: Import }) {
  const t = useTranslations('syllabus');
  const inputRef = useRef<HTMLInputElement>(null);
  const [picks, setPicks] = useState(0);
  const { draft, mode, fileName } = form;
  const found = draft === undefined || draft.mode === 'AUTO' ? undefined : draft.mode;
  const modeLabel = (value: Mode) =>
    value === 'AUTO' && mode === 'AUTO' && found !== undefined
      ? t('import.modes.autoFound', { found: t(`import.found.${found}`) })
      : t(`import.modes.${value}`);
  const fileProblems = {
    type: t('import.fileType'),
    size: t('import.fileSize'),
    read: t('import.fileRead'),
  };
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <section className="card card-pad min-w-0 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" icon={<FileUp size={14} />} onClick={() => inputRef.current?.click()}>
            {t('import.upload')}
          </Button>
          <input
            // A new one for each file, so that the same one can be chosen again.
            key={picks}
            ref={inputRef}
            type="file"
            accept=".txt,.md,.markdown,.json,.csv,text/plain,application/json"
            aria-label={t('import.file')}
            className="hidden"
            onChange={(event) => {
              const [file] = event.target.files ?? [];
              if (file === undefined) return;
              setPicks((count) => count + 1);
              void form.readFile(file);
            }}
          />
          {fileName !== undefined && (
            <Badge tone="blue" className="max-w-full">
              <span className="truncate" translate="no">
                {fileName}
              </span>
            </Badge>
          )}
          <span className="text-[12px] text-zinc-500">{t('import.orPaste')}</span>
        </div>
        {form.fileProblem !== undefined && (
          <p role="alert" className="flex items-start gap-1.5 text-[13px] text-red-600 dark:text-red-400">
            <TriangleAlert size={14} className="mt-0.5 shrink-0" /> {fileProblems[form.fileProblem]}
          </p>
        )}
        <Field label={t('import.text')} hint={t('import.textHint')}>
          {(control) => (
            <TextArea
              {...control}
              className="font-mono text-[13px] leading-relaxed"
              rows={16}
              translate="no"
              value={form.text}
              onChange={(event) => {
                form.setText(event.target.value);
              }}
            />
          )}
        </Field>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label={t('import.mode')}>
            {(control) => (
              <Select
                {...control}
                value={mode}
                options={modes.map((value) => ({ value, label: modeLabel(value) }))}
                onChange={(next) => {
                  const chosen = modes.find((value) => value === next);
                  if (chosen !== undefined) form.setMode(chosen);
                }}
              />
            )}
          </Field>
          <Field label={t('import.name')}>
            {(control) => (
              <TextInput
                {...control}
                maxLength={200}
                placeholder={fileName === undefined ? t('import.pasted') : t('import.uploaded', { name: fileName })}
                value={form.label}
                onChange={(event) => {
                  form.setLabel(event.target.value);
                }}
              />
            )}
          </Field>
        </div>
        <Collapsible.Root className="text-[13px] text-zinc-500">
          {/* Looks like the browser's own disclosure: its marker is on the span, and the text stays at the top. */}
          <Collapsible.Trigger className="group flex w-full cursor-pointer flex-col text-left font-medium text-zinc-700 sm:min-h-0 dark:text-zinc-300">
            <span className="list-item list-inside [list-style-type:disclosure-closed] group-data-[state=open]:[list-style-type:disclosure-open]">
              {t('import.jsonFormat')}
            </span>
          </Collapsible.Trigger>
          <Collapsible.Content>
            <pre
              // eslint-disable-next-line jsx-a11y-x/no-noninteractive-tabindex -- the keyboard has to be able to scroll it.
              tabIndex={0}
              translate="no"
              className="mt-2 overflow-auto rounded-lg bg-zinc-50 p-3 font-mono text-[12px] dark:bg-zinc-900"
            >
              {words.jsonExample}
            </pre>
          </Collapsible.Content>
        </Collapsible.Root>
      </section>
      <section className="card card-pad min-w-0">
        <h2 className="section-title">{t('import.willImport')}</h2>
        <div
          // eslint-disable-next-line jsx-a11y-x/no-noninteractive-tabindex -- the keyboard has to be able to scroll it.
          tabIndex={0}
          role="region"
          aria-label={t('import.willImport')}
          className="mt-2 max-h-[40rem] overflow-auto pr-1"
        >
          <PreviewBody form={form} />
        </div>
        <Announcement form={form} />
      </section>
    </div>
  );
}

/** A text that was left is what they come back to, unless the address asks for a document. */
function firstSource(params: Pick<URLSearchParams, 'get' | 'has'>, wasKept: boolean, documents: number) {
  const isPasting = params.get('source') === PASTE || (wasKept && !params.has('doc')) || documents === 0;
  return isPasting ? PASTE : RECEIVED;
}

function ImportForm({
  subjectId,
  name,
  short,
  courseId,
}: {
  readonly subjectId: string;
  readonly name: string;
  readonly short: string;
  readonly courseId: string | undefined;
}) {
  const t = useTranslations('syllabus');
  const router = useRouter();
  const shouldGoOn = useConfirm();
  const toast = useToast();
  const params = useSearchParams();
  const received = useReceivedSyllabi(subjectId, true);
  const form = useSyllabusImport(subjectId, true);
  const [chosenSource, setChosenSource] = useState<'paste' | 'received'>();
  const [chosenDocument, setChosenDocument] = useState<string>();
  useLeaveGuard(form.text.trim() !== '');
  /** An import can finish after the person went elsewhere. They stay there. */
  const isHereRef = useRef(true);
  useEffect(() => {
    isHereRef.current = true;
    return () => {
      isHereRef.current = false;
    };
  }, []);

  const failed = form.errorCode ?? received.errorCode;
  if (failed !== undefined)
    return (
      <ProblemNote
        code={failed}
        retryLabel={t('tryAgain')}
        onRetry={() => {
          form.retry();
          received.retry();
        }}
      />
    );
  const { documents } = received;
  if (documents === undefined || form.syllabus === undefined)
    return (
      <p role="status" className="py-6 text-[13.5px] text-zinc-500">
        {t('loading')}
      </p>
    );

  const source = chosenSource ?? firstSource(params, form.wasKept, documents.length);
  const documentId = chosenDocument ?? params.get('doc') ?? (documents.length === 1 ? documents[0]?.id : undefined);
  const document = documents.find(({ id }) => id === documentId);
  const isReplacing = form.syllabus !== null;
  const back = words.back(courseId);
  const read = form.draft?.problem === null ? form.draft.units : undefined;
  const units = source === RECEIVED ? document?.units : read;
  const hasUnits = units !== undefined && units.length > 0;
  const counts = hasUnits ? words.counts(units) : undefined;
  const countWords = (of: { readonly units: number; readonly topics: number }) => ({
    units: t('counts.units', { count: of.units }),
    topics: t('counts.topics', { count: of.topics }),
  });

  const save = async () => {
    if (!hasUnits) return;
    if (isReplacing) {
      const isSure = await shouldGoOn({
        title: t('import.confirmTitle', { short }),
        message: t('import.confirmMessage'),
        confirmLabel: t('import.confirm'),
        danger: true,
      });
      if (!isSure) return;
    }
    let saved: Pick<Syllabus, 'units'> | undefined;
    if (source === PASTE) saved = await form.importText();
    else if (document !== undefined) saved = await form.importReceived(document);
    if (saved === undefined) return;
    toast(t('import.imported', countWords(words.counts(saved.units))));
    if (isHereRef.current) router.push(back);
  };

  const steps = [
    t('import.stepAdd'),
    t('import.stepCheck'),
    isReplacing ? t('import.stepReplace') : t('import.stepImport'),
  ];

  return (
    <div>
      <PageHeader
        eyebrow={
          <span className="flex items-center gap-1.5">
            <Link href={back} className="min-w-0 break-words hover:underline">
              <span translate="no">{name}</span>
            </Link>
            <span aria-hidden>{t('import.crumbSeparator')}</span> {t('import.crumb')}
          </span>
        }
        title={
          <span className="break-words">
            {isReplacing ? t('import.titleReplace', { short }) : t('import.titleImport', { short })}
          </span>
        }
        description={
          <>
            {t('import.intro')} {t('everyone')}
          </>
        }
      />

      {/* Add, check, save: the step you are on follows what is on screen. */}
      <ol aria-label={t('import.steps')} className="mb-5 flex flex-wrap gap-x-6 gap-y-2 text-[13px]">
        {steps.map((step, index) => {
          const isNow = index === (hasUnits ? 1 : 0);
          return (
            <li
              key={step}
              aria-current={isNow ? 'step' : undefined}
              className={`flex items-center gap-2 ${isNow ? 'font-medium text-zinc-100' : 'text-zinc-500'}`}
            >
              <span
                className={`num flex h-6 w-6 items-center justify-center rounded-full border text-xs ${isNow ? 'border-accent-600 bg-accent-600 text-zinc-100' : 'border-zinc-700'}`}
              >
                {index + 1}
              </span>
              {step}
            </li>
          );
        })}
      </ol>

      <Radix.Root
        value={source}
        onValueChange={(next) => {
          setChosenSource(next === RECEIVED ? RECEIVED : PASTE);
        }}
      >
        <div className="mb-5">
          <TabStrip
            label={t('import.ways')}
            value={source}
            tabs={[
              { value: RECEIVED, label: t('import.received'), count: documents.length },
              { value: PASTE, label: t('import.paste') },
            ]}
          />
        </div>
        <Radix.Content value={RECEIVED}>
          <ReceivedPanel name={name} documents={documents} chosen={document} onChoose={setChosenDocument} />
        </Radix.Content>
        <Radix.Content value={PASTE}>
          <PastePanel form={form} />
        </Radix.Content>
      </Radix.Root>

      {(form.isConflict || form.isLost || form.sendErrorCode !== undefined) && (
        <div className="mt-4 space-y-2">
          {form.isConflict || form.isLost ? (
            <div role="alert" className="flex flex-wrap items-center gap-3 text-[13.5px] text-zinc-100">
              <p>{form.isLost ? t('import.lost') : t('import.conflict')}</p>
              <Button size="sm" onClick={form.loadNewer}>
                {t('import.load')}
              </Button>
            </div>
          ) : (
            <ProblemNote code={form.sendErrorCode} />
          )}
        </div>
      )}

      <div className="sticky bottom-0 z-10 -mx-3 mt-6 flex flex-wrap items-center justify-end gap-2 border-t border-zinc-200 bg-white/90 px-3 py-3 backdrop-blur sm:-mx-5 sm:px-5 lg:-mx-8 lg:px-8 dark:border-zinc-800 dark:bg-zinc-950/90">
        {counts !== undefined && (
          <span className="mr-auto text-[13px] text-zinc-500">{t('counts.unitsAndTopics', countWords(counts))}</span>
        )}
        {/* A link, so that it asks like every other way out. */}
        <ButtonLink
          href={back}
          onClick={(event) => {
            // Opened in another tab, this page and its text stay.
            if (!(event.metaKey || event.ctrlKey || event.shiftKey)) form.giveUp();
          }}
        >
          {t('import.cancel')}
        </ButtonLink>
        <Button variant="primary" onClick={() => void save()} disabled={!hasUnits || !form.canSend}>
          {isReplacing ? t('import.submitReplace') : t('import.submit')}
        </Button>
      </div>
    </div>
  );
}

/** Import or replace a subject's syllabus: `?subject=…&course=…`, where the course is only the way back. */
export function SyllabusImportPage() {
  const t = useTranslations('syllabus');
  const params = useSearchParams();
  const subjectId = params.get('subject') ?? '';
  const subject = useSubject(subjectId);
  if (subject.isMissing) return <NotFoundContent />;
  if (subject.errorCode !== undefined)
    return <ProblemNote code={subject.errorCode} retryLabel={t('tryAgain')} onRetry={subject.retry} />;
  if (subject.subject === undefined)
    return (
      <p role="status" className="py-6 text-[13.5px] text-zinc-500">
        {t('loading')}
      </p>
    );
  if (!subject.canEdit) return <p className="py-6 text-[13.5px] text-zinc-400">{t('readOnly')}</p>;
  const { name, short } = subject.subject;
  const courseId = params.get('course') ?? undefined;
  return <ImportForm key={subjectId} subjectId={subjectId} name={name} short={short} courseId={courseId} />;
}
