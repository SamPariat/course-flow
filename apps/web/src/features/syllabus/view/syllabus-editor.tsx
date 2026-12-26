'use client';

import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useRef, useState } from 'react';

import { IconButton } from '@/shared/ui/button';
import { useConfirm } from '@/shared/ui/confirm';

import type { Change, Syllabus, Unit } from '../viewmodel/syllabus-types';

import { AddInline } from './add-inline';
import { EditableText } from './editable-text';
import { type EditorActions, type OtherUnit, TopicEditor } from './topic-editor';
import { useLostFocus } from './use-lost-focus';
import { useShownWhenNear } from './use-shown-when-near';

interface Wanted {
  readonly keys: readonly string[];
  /** The version the change gives, after those that wait ahead of it. */
  readonly version: number;
}

/**
 * A change can take the focused control with it, or move it. When the syllabus that follows has left the focus nowhere,
 * it goes to what was asked for.
 */
function useKeptFocus(version: number, pending: number) {
  const rootRef = useRef<HTMLDivElement>(null);
  const wantedRef = useRef<Wanted>(null);
  const shownRef = useRef({ version, pending });
  const focusLost = useLostFocus();
  useEffect(() => {
    shownRef.current = { version, pending };
    const wanted = wantedRef.current;
    if (wanted === null || version < wanted.version) return;
    // The change is through: whatever the focus does later is not its doing.
    wantedRef.current = null;
    focusLost(() => {
      const marked = [...(rootRef.current?.querySelectorAll<HTMLElement>('[data-focus]') ?? [])];
      return wanted.keys
        .map((key) => marked.find((element) => element.dataset['focus'] === key && !element.matches(':disabled')))
        .find((target) => target !== undefined);
    });
  });
  const focus = useMemo(
    () => ({
      want: (keys: readonly string[]) => {
        const shown = shownRef.current;
        wantedRef.current = { keys, version: shown.version + shown.pending + 1 };
      },
      forget: () => {
        wantedRef.current = null;
      },
    }),
    [],
  );
  return { rootRef, ...focus };
}

const NOBODY: readonly OtherUnit[] = [];
const NEW_UNIT = 'add-unit';

/**
 * Up to this many topics the editor is drawn whole, as the old one was. Above it the rows of a unit are drawn once it is
 * come near: 2,000 rows at once make every click slow.
 */
const DRAWN_WHOLE = 300;
/** What a row takes, about. It is also what the row says it takes while it is off the screen. */
const ROW_REM = 7;

/** For each unit, the ones a topic of it can be moved to. */
function otherUnitsOf(units: readonly Unit[]) {
  const all = units.map(({ id, label }) => ({ id, label }));
  return new Map(all.map(({ id }) => [id, all.filter((other) => other.id !== id)]));
}

interface UnitEditorProps {
  readonly unit: Unit;
  readonly index: number;
  readonly units: readonly Unit[];
  readonly otherUnits: readonly OtherUnit[];
  readonly actions: EditorActions;
  /** Whether the rows are drawn from the start. */
  readonly isAtOnce: boolean;
  onDelete(): void;
}

function UnitEditor({ unit, index, units, otherUnits, actions, isAtOnce, onDelete }: Readonly<UnitEditorProps>) {
  const t = useTranslations('syllabus');
  const key = `unit:${unit.id}`;
  const newKey = `${key}:add`;
  const { id } = unit;
  const { ref: listRef, isShown } = useShownWhenNear<HTMLOListElement>(isAtOnce);
  const topicFields = [
    { key: 'title', placeholder: t('editor.topicTitle'), maxLength: 500, isRequired: true },
    { key: 'group', placeholder: t('editor.groupOptional'), maxLength: 500, className: 'w-52' },
  ];
  return (
    <section className="card card-pad">
      <div className="flex flex-wrap items-center gap-1">
        <EditableText
          className="w-28 text-[13px] font-semibold"
          label={t('editor.unitLabel')}
          maxLength={100}
          focusKey={key}
          value={unit.label}
          onCommit={async (label, isOutdated) => actions.save({ updateUnit: { id, label } }, isOutdated)}
        />
        <EditableText
          className="min-w-48 flex-1 font-semibold"
          label={t('editor.unitTitle')}
          placeholder={t('editor.unitTitle')}
          isRequired={false}
          maxLength={500}
          value={unit.title}
          onCommit={async (title, isOutdated) => actions.save({ updateUnit: { id, title } }, isOutdated)}
        />
        <EditableText
          className="w-24 text-[13px]"
          label={t('editor.hours')}
          placeholder={t('editor.hours')}
          isRequired={false}
          maxLength={50}
          value={unit.hours ?? ''}
          onCommit={async (hours, isOutdated) => actions.save({ updateUnit: { id, hours } }, isOutdated)}
        />
        <IconButton
          size="sm"
          label={t('editor.moveUnitUp')}
          data-focus={`${key}:up`}
          disabled={index === 0}
          onClick={() => {
            actions.saveAndFocus({ moveUnit: { id, direction: 'UP' } }, [`${key}:up`, key]);
          }}
        >
          <ArrowUp size={14} />
        </IconButton>
        <IconButton
          size="sm"
          label={t('editor.moveUnitDown')}
          data-focus={`${key}:down`}
          disabled={index === units.length - 1}
          onClick={() => {
            actions.saveAndFocus({ moveUnit: { id, direction: 'DOWN' } }, [`${key}:down`, key]);
          }}
        >
          <ArrowDown size={14} />
        </IconButton>
        <IconButton size="sm" label={t('editor.deleteUnit')} onClick={onDelete}>
          <Trash2 size={14} />
        </IconButton>
      </div>
      <ol
        ref={listRef}
        className="mt-3 space-y-2"
        {...(!isShown && { style: { minHeight: `${String(unit.topics.length * ROW_REM)}rem` } })}
      >
        {(isShown ? unit.topics : []).map((topic, at) => {
          const neighbour = unit.topics[at + 1] ?? unit.topics[at - 1];
          return (
            <TopicEditor
              key={topic.id}
              topic={topic}
              isFirst={at === 0}
              isLast={at === unit.topics.length - 1}
              after={neighbour === undefined ? newKey : `topic:${neighbour.id}`}
              otherUnits={otherUnits}
              actions={actions}
            />
          );
        })}
      </ol>
      <div className="mt-2">
        <AddInline
          label={t('editor.addTopic')}
          focusKey={newKey}
          fields={topicFields}
          onAdd={({ title = '', group = '' }) =>
            void actions.save({ addTopic: { unitId: id, title, ...(group !== '' && { group }) } })
          }
        />
      </div>
    </section>
  );
}

type SyllabusEditorProps = Readonly<{
  /** Null while there is none: the first change starts it. */
  syllabus: Syllabus | null;
  /** How many changes are not saved yet. */
  pending: number;
  /** Stays the same function while the editor is up. */
  save(change: Change, isOutdated?: boolean): Promise<boolean>;
}>;

/** Edit units, topics and subtopics. The imported source text is kept separately. */
export function SyllabusEditor({ syllabus, pending, save }: SyllabusEditorProps) {
  const t = useTranslations('syllabus');
  const shouldGoOn = useConfirm();
  const { rootRef, want, forget } = useKeptFocus(syllabus?.version ?? 0, pending);
  const units = useMemo(() => syllabus?.units ?? [], [syllabus]);

  const actions = useMemo<EditorActions>(() => {
    const saveAndFocus = (change: Change, keys: readonly string[]) => {
      want(keys);
      void save(change).then((isSaved) => {
        if (!isSaved) forget();
      });
    };
    return {
      save,
      saveAndFocus,
      deleteTopic: async (topic, keys) => {
        const isSure = await shouldGoOn({
          title: t('editor.deleteTopicTitle'),
          message: t.rich('editor.deleteTopicMessage', {
            title: topic.title,
            content: (chunks) => <span translate="no">{chunks}</span>,
          }),
          confirmLabel: t('editor.delete'),
          danger: true,
        });
        if (isSure) saveAndFocus({ deleteTopic: topic.id }, keys);
      },
    };
  }, [save, want, forget, shouldGoOn, t]);

  // By what is in it, so that rows are drawn again only when a unit is added, renamed, moved or removed.
  const named = JSON.stringify(units.map(({ id, label }) => [id, label]));
  const [kept, setKept] = useState(() => ({ named, others: otherUnitsOf(units) }));
  if (kept.named !== named) setKept({ named, others: otherUnitsOf(units) });
  const { others } = kept;

  const deleteUnit = async (unit: Unit, index: number) => {
    const isSure = await shouldGoOn({
      title: t('editor.deleteUnitTitle', { label: unit.label }),
      message: t('editor.deleteUnitMessage', { count: unit.topics.length }),
      confirmLabel: t('editor.deleteUnit'),
      danger: true,
    });
    const neighbour = units[index + 1] ?? units[index - 1];
    if (isSure)
      actions.saveAndFocus({ deleteUnit: unit.id }, [
        ...(neighbour === undefined ? [] : [`unit:${neighbour.id}`]),
        NEW_UNIT,
      ]);
  };

  const isWhole = units.reduce((sum, unit) => sum + unit.topics.length, 0) <= DRAWN_WHOLE;
  const unitFields = [
    { key: 'label', placeholder: t('editor.labelExample'), maxLength: 100, isRequired: true, className: 'w-40' },
    { key: 'title', placeholder: t('editor.unitTitle'), maxLength: 500 },
  ];
  return (
    <div ref={rootRef} className="space-y-4">
      {units.map((unit, index) => (
        <UnitEditor
          key={unit.id}
          unit={unit}
          index={index}
          units={units}
          otherUnits={others.get(unit.id) ?? NOBODY}
          actions={actions}
          isAtOnce={isWhole || index === 0}
          onDelete={() => void deleteUnit(unit, index)}
        />
      ))}
      <AddInline
        label={t('editor.addUnit')}
        focusKey={NEW_UNIT}
        fields={unitFields}
        onAdd={({ label = '', title = '' }) => void save({ addUnit: { label, title } })}
      />
    </div>
  );
}
