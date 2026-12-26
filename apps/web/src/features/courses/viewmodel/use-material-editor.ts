'use client';

import { useForm, useSelector } from '@tanstack/react-form';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

import { ApiError } from '@/shared/api/api-error';
import { type FieldProblems, Problems } from '@/shared/api/problems';
import type { MaterialKind, UpdateMaterialInput } from '@/shared/graphql/documents.gen';
import { AddMaterialInputSchema, UpdateMaterialInputSchema } from '@/shared/graphql/input-schemas.gen';
import { useContainer } from '@/shared/providers/container-context';

import type { MaterialDraft, MaterialValues } from '../model/material-draft';
import { NoteFile, type NoteFileProblem } from '../model/note-file';

import { useCarefulSend } from './use-careful-send';
import type { MaterialText } from './use-material-item';

type Typed = { -readonly [Field in keyof MaterialValues]: MaterialValues[Field] };

const typedOf = (item: MaterialText | undefined, kind: MaterialKind): Typed => ({
  kind: item?.kind ?? kind,
  title: item?.title ?? '',
  url: item?.url ?? '',
  markdown: item?.markdown ?? '',
});

/** What a note or a link carries: its text, or its address. */
function contentOf({ kind, title, url, markdown }: Typed) {
  const named = { kind, title: title.trim() };
  return kind === 'NOTE' ? { ...named, markdown } : { ...named, url: url.trim() };
}

function missingOf(content: ReturnType<typeof contentOf>): FieldProblems | undefined {
  return Problems.missing(
    'url' in content
      ? { title: content.title, url: content.url }
      : { title: content.title, markdown: content.markdown.trim() },
  );
}

/** Writing a new note or link, or changing one. What was typed stays until it is saved or given up. */
export function useMaterialEditor(
  courseId: string,
  start: { item?: MaterialText; kind: MaterialKind; kept?: MaterialDraft },
  onSaved: (title: string) => void,
) {
  const { material, materialDrafts } = useContainer();
  const queries = useQueryClient();
  const careful = useCarefulSend();
  const add = useMutation(material.add());
  const update = useMutation(material.update());
  /** What the form is based on: the version that is sent back, and what counts as changed. */
  const [base, setBase] = useState(start.item);
  /** Somebody else's newer version, or `gone` when they deleted it. */
  const [newer, setNewer] = useState<MaterialText | 'gone'>();
  const [fileProblem, setFileProblem] = useState<NoteFileProblem>();

  /** What a first try made or changed, when it turns out to have arrived. */
  const foundRef = useRef<MaterialText>(undefined);

  const present = async () => {
    const { courseMaterial } = await queries.query({ ...material.list(courseId, false), staleTime: 0 });
    return courseMaterial;
  };
  const fetchItem = async (id: string) => {
    const { materialItem } = await queries.query({ ...material.item(id), staleTime: 0 });
    return materialItem;
  };

  const addNew = async (typed: Typed) => {
    const input = { courseId, ...contentOf(typed) };
    const known = queries.getQueryData(material.list(courseId, false).queryKey)?.courseMaterial ?? [];
    const before = new Set(known.map(({ id }) => id));
    return careful.send({
      key: JSON.stringify(input),
      isForm: true,
      change: async () => add.mutateAsync({ input }),
      arrived: async () => {
        const items = await present();
        const made = items.find(({ id, title }) => !before.has(id) && title === input.title);
        if (made !== undefined) foundRef.current = await fetchItem(made.id);
        return made !== undefined;
      },
    });
  };

  const change = async (item: MaterialText, typed: Typed) => {
    const was = contentOf(typedOf(item, item.kind));
    const changed = Object.entries(contentOf(typed)).filter(([field, value]) => Reflect.get(was, field) !== value);
    if (changed.length === 0) return { outcome: 'saved' } as const;
    const input: UpdateMaterialInput = {
      ...UpdateMaterialInputSchema.partial().parse(Object.fromEntries(changed)),
      id: item.id,
      baseVersion: item.version,
    };
    return careful.send({
      key: JSON.stringify(input),
      isForm: true,
      change: async () => update.mutateAsync({ input }),
      arrived: async () => {
        const now = await fetchItem(item.id);
        foundRef.current = now;
        return changed.every(([field, value]) => Reflect.get(now, field) === value);
      },
    });
  };

  const showNewer = async (error: unknown) => {
    const code = error instanceof ApiError ? error.code : undefined;
    if (base === undefined || (code !== 'CONFLICT' && code !== 'NOT_FOUND')) return;
    try {
      const now = await fetchItem(base.id);
      setNewer(now.deletedAt === null ? now : 'gone');
    } catch (error_) {
      // Otherwise the refusal itself is on the screen already, and saving again asks once more.
      if (Problems.codeOf(error_) === 'NOT_FOUND') setNewer('gone');
    }
  };

  /** Where what is typed is kept until it is saved or given up. */
  const newOne = start.kind === 'NOTE' ? 'new note' : 'new link';
  const draftKey = `${courseId} ${base?.id ?? newOne}`;

  const form = useForm({
    defaultValues: start.kept === undefined ? typedOf(start.item, start.kind) : { ...start.kept.values },
    validators: {
      onSubmit: ({ value }) => {
        const content = contentOf(value);
        const schema = base === undefined ? AddMaterialInputSchema : UpdateMaterialInputSchema;
        const input = { ...content, courseId, id: base?.id, baseVersion: base?.version };
        const found = { ...Problems.ofInput(schema, input), ...missingOf(content) };
        return Object.keys(found).length === 0 ? undefined : Problems.onForm(found);
      },
      onSubmitAsync: async ({ value }) => {
        const sent = base === undefined ? await addNew(value) : await change(base, value);
        if (sent.outcome === 'saved') {
          materialDrafts.drop(draftKey);
          onSaved(value.title.trim());
        }
        // It is there now, so what is on the screen is a change of it, and saving makes no second one.
        else if (sent.outcome === 'earlier') setBase(foundRef.current);
        if (sent.outcome !== 'refused') return;
        await showNewer(sent.error);
        return Problems.onForm(Problems.ofFields(sent.error, ['kind', 'title', 'url', 'markdown']));
      },
    },
  });

  const replaceWith = (item: MaterialText) => {
    const typed = typedOf(item, item.kind);
    for (const field of ['kind', 'title', 'url', 'markdown'] as const) form.setFieldValue(field, typed[field]);
  };

  /** Whether anything differs from what the form started with. */
  const isUnsaved = useSelector(
    form.store,
    ({ values }) => JSON.stringify(contentOf(values)) !== JSON.stringify(contentOf(typedOf(base, start.kind))),
  );

  const values = useSelector(form.store, (state) => state.values);
  const keptAsRef = useRef(draftKey);
  useEffect(() => {
    // A new one that turns out to be there already is from then on a change of it.
    if (keptAsRef.current !== draftKey) materialDrafts.drop(keptAsRef.current);
    keptAsRef.current = draftKey;
    if (isUnsaved) materialDrafts.keep(draftKey, { kind: start.kind, values, base });
    else materialDrafts.drop(draftKey);
  }, [materialDrafts, draftKey, isUnsaved, values, base, start.kind]);

  return {
    form,
    isUnsaved,
    /** For when what was typed is given up. */
    forgetDraft: () => {
      materialDrafts.drop(draftKey);
    },
    isNew: base === undefined,
    newer,
    /** Takes their version into the form. What was typed goes. */
    takeNewer: () => {
      if (newer === undefined || newer === 'gone') return;
      replaceWith(newer);
      setBase(newer);
      setNewer(undefined);
      careful.forget();
    },
    /** Keeps what was typed, so that the next save goes over theirs. */
    keepMine: () => {
      if (newer === undefined || newer === 'gone' || base === undefined) return;
      // Everything that differs from theirs is then a change: what is on the screen is what is saved.
      setBase(newer);
      setNewer(undefined);
      careful.forget();
    },
    readFile: async (file: File) => {
      setFileProblem(undefined);
      const read = await new NoteFile(file).read();
      if ('problem' in read) setFileProblem(read.problem);
      else form.setFieldValue('markdown', read.text);
    },
    fileProblem,
    isPending: careful.isPending,
    trouble: careful.trouble,
  };
}
