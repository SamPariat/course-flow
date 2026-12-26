'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

import { LostAnswer } from '@/shared/api/lost-answer';
import { Problems } from '@/shared/api/problems';
import type { SyllabusMode } from '@/shared/graphql/documents.gen';
import { useContainer } from '@/shared/providers/container-context';
import { useSettled } from '@/shared/providers/use-settled';

import type { ImportDraft } from '../model/import-draft';
import { SyllabusWords } from '../model/syllabus-words';

import { useSyllabus } from './use-syllabus';

export type Mode = SyllabusMode;

const words = new SyllabusWords();

/** The text of the syllabus: typed, pasted or read from a file. */
function useTextFile(kept: ImportDraft | undefined) {
  const [text, setText] = useState(kept?.text ?? '');
  const [fileName, setFileName] = useState(kept?.fileName);
  const [fileProblem, setFileProblem] = useState<'read' | 'size' | 'type'>();
  /** Two files chosen quickly can be read in the wrong order: only the last one counts. */
  const pickRef = useRef(0);
  return {
    text,
    fileName,
    fileProblem,
    setText: (next: string) => {
      setText(next);
      if (next === '') setFileName(undefined);
    },
    readFile: async (file: File) => {
      pickRef.current += 1;
      const pick = pickRef.current;
      setFileProblem(undefined);
      if (!words.isTextFile(file.name, file.type)) {
        setFileProblem('type');
        return;
      }
      if (file.size > SyllabusWords.maxFileBytes) {
        setFileProblem('size');
        return;
      }
      try {
        const content = words.textOf(await file.arrayBuffer());
        if (pick !== pickRef.current) return;
        if (content === undefined) {
          setFileProblem('type');
          return;
        }
        setText(content);
        setFileName(file.name);
      } catch {
        if (pick === pickRef.current) setFileProblem('read');
      }
    },
  };
}

/** What is sent for a text of one's own. */
function typed(text: string, mode: Mode, label: string, fileName: string | undefined) {
  const named = label.trim();
  return {
    text,
    mode,
    ...(named !== '' && { label: named }),
    ...(fileName !== undefined && { fileName: fileName.slice(0, 255) }),
  };
}

/** Saving the import on top of the version the person has seen. */
function useImportSaving(subjectId: string, seen: number | undefined, version: number | undefined) {
  const { syllabi } = useContainer();
  const queries = useQueryClient();
  const save = useMutation(syllabi.importText());
  const [failure, setFailure] = useState<unknown>(null);
  const [isChecking, setIsChecking] = useState(false);
  /** The answer was lost, and what there is now is neither the import nor what was there before. */
  const [isLost, setIsLost] = useState(false);
  const isSaving = save.isPending || isChecking;
  const code = failure === null ? undefined : Problems.codeOf(failure);
  const isStale = seen !== undefined && seen !== version;

  /** After a lost answer: the syllabus if it is the import, else whether something else has happened. */
  const arrived = async (baseVersion: number, sent: string) => {
    try {
      const { syllabus } = await queries.query({ ...syllabi.read(subjectId), staleTime: 0, retry: false });
      if (syllabus?.version === baseVersion + 1 && syllabus.rawText?.trim() === sent.trim()) return syllabus;
      setIsLost((syllabus?.version ?? 0) !== baseVersion);
    } catch {
      setIsLost(true);
    }
    return undefined;
  };

  /** `sent` is the text the syllabus will have been made from. */
  const send = async (source: Readonly<{ receivedId: string }> | ReturnType<typeof typed>, sent: string) => {
    if (seen === undefined) return undefined;
    setFailure(null);
    setIsLost(false);
    try {
      const { importSyllabus } = await save.mutateAsync({ input: { subjectId, baseVersion: seen, ...source } });
      return importSyllabus;
    } catch (error) {
      if (Problems.isCancelled(error)) return undefined;
      // A lost answer says nothing: what there is now is asked for before anything can be tried again.
      if (new LostAnswer(error).isPossible) {
        setIsChecking(true);
        const imported = await arrived(seen, sent);
        setIsChecking(false);
        if (imported !== undefined) return imported;
      }
      setFailure(error);
      return undefined;
    }
  };

  return {
    send,
    isSaving,
    isLost: !isSaving && isLost,
    isConflict: !isSaving && !isLost && !save.isSuccess && (code === 'CONFLICT' || isStale),
    errorCode: code === 'CONFLICT' || isLost ? undefined : code,
    reset: () => {
      setFailure(null);
      setIsLost(false);
      save.reset();
    },
  };
}

/** Text and file for the import page, how the API reads it, and saving it in place of what there is. */
export function useSyllabusImport(subjectId: string, canEdit: boolean) {
  const { syllabi, importDrafts } = useContainer();
  // What was left of this subject's text. Read once: from here on it is in the fields.
  const [kept] = useState(() => importDrafts.read(subjectId));
  const file = useTextFile(kept);
  const { text, fileName } = file;
  const [label, setLabel] = useState(kept?.label ?? '');
  const [mode, setMode] = useState<Mode>(kept?.mode ?? 'AUTO');
  // The browser's Back button leaves without asking, so the text is kept as it is typed.
  useEffect(() => {
    if (text.trim() === '') importDrafts.drop(subjectId);
    else importDrafts.keep(subjectId, { text, label, mode, fileName });
  }, [importDrafts, subjectId, text, label, mode, fileName]);
  const current = useSyllabus(subjectId);
  const version = current.syllabus === undefined ? undefined : (current.syllabus?.version ?? 0);

  // The version that the person has seen. It only moves on when they ask for the newer one.
  const [seen, setSeen] = useState<number>();
  if (seen === undefined && version !== undefined) setSeen(version);

  const isTooLong = words.isTooLong(text);
  const asked = useSettled(text);
  const isWorthAsking = canEdit && asked.trim() !== '' && !words.isTooLong(asked);
  const options = syllabi.preview({ subjectId, text: isWorthAsking ? asked : '', mode });
  const preview = useQuery({ ...options, enabled: isWorthAsking && options.enabled !== false });
  // Only an answer about the text that is in the field now.
  const isCurrent = isWorthAsking && asked === text;
  const draft = isCurrent ? preview.data?.previewSyllabus : undefined;

  const saving = useImportSaving(subjectId, seen, version);

  return {
    ...file,
    /** Whether there was a text left from before. */
    wasKept: kept !== undefined,
    giveUp: () => {
      importDrafts.drop(subjectId);
    },
    label,
    setLabel,
    mode,
    setMode,
    isTooLong,
    draft,
    isReading: !isTooLong && text.trim() !== '' && draft === undefined && !(isCurrent && preview.isError),
    previewErrorCode: isCurrent ? Problems.codeOfFailure(preview.error) : undefined,
    retryPreview: () => {
      void preview.refetch();
    },
    syllabus: current.syllabus,
    errorCode: current.errorCode,
    retry: current.retry,
    canSend: seen !== undefined && !saving.isSaving && !saving.isConflict && !saving.isLost,
    isLost: saving.isLost,
    isSaving: saving.isSaving,
    isConflict: saving.isConflict,
    sendErrorCode: saving.errorCode,
    loadNewer: () => {
      setSeen(version);
      saving.reset();
    },
    importReceived: async ({ id, rawText }: Readonly<{ id: string; rawText: string }>) =>
      saving.send({ receivedId: id }, rawText),
    importText: async () => {
      const saved = await saving.send(typed(text, mode, label, fileName), text);
      // Also when the page has been left. What was typed since it was sent is another text, and stays.
      if (saved !== undefined && importDrafts.read(subjectId)?.text === text) importDrafts.drop(subjectId);
      return saved;
    },
  };
}
