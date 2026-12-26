'use client';

import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { memo, useState } from 'react';

import { Badge } from '@/shared/ui/badge';
import { IconButton } from '@/shared/ui/button';
import { Select } from '@/shared/ui/select';

import type { Change, Topic } from '../viewmodel/syllabus-types';

import { AddInline } from './add-inline';
import { EditableText } from './editable-text';

/** What the editor's rows can do. It stays the same object, so that unchanged rows are not drawn again. */
export type EditorActions = Readonly<{
  save(change: Change, isOutdated?: boolean): Promise<boolean>;
  /** Saves, and if the focus is lost by that, moves it to the first of these that is there. */
  saveAndFocus(change: Change, keys: readonly string[]): void;
  deleteTopic(topic: Topic, keys: readonly string[]): Promise<void>;
}>;

export interface OtherUnit {
  readonly id: string;
  readonly label: string;
}

const NONE: readonly { readonly value: string; readonly label: string }[] = [];

/** A list of every unit in every row would be 200,000 options, so it is filled when the row's list is reached for. */
function MoveToUnit({ units, onMove }: Readonly<{ units: readonly OtherUnit[]; onMove(unitId: string): void }>) {
  const t = useTranslations('syllabus');
  const [isReached, setIsReached] = useState(false);
  const reach = () => {
    setIsReached(true);
  };
  return (
    <Select
      look="small"
      isContent
      aria-label={t('editor.moveTopic')}
      title={t('editor.moveTo')}
      className="h-7 max-w-28 rounded-md border border-zinc-200 bg-transparent px-1 text-[12px] text-zinc-600 dark:border-zinc-700 dark:text-zinc-300"
      value=""
      placeholder={t('editor.moveToShort')}
      options={isReached ? units.map((unit) => ({ value: unit.id, label: unit.label })) : NONE}
      onFocus={reach}
      onPointerDown={reach}
      onChange={onMove}
    />
  );
}

interface TopicEditorProps {
  readonly topic: Topic;
  readonly isFirst: boolean;
  readonly isLast: boolean;
  /** Where the focus goes when this row goes. */
  readonly after: string;
  /** Empty while there is one unit only. */
  readonly otherUnits: readonly OtherUnit[];
  readonly actions: EditorActions;
}

function Subtopics({ topic, actions }: { readonly topic: Topic; readonly actions: EditorActions }) {
  const t = useTranslations('syllabus');
  const newKey = `topic:${topic.id}:add`;
  const fields = [{ key: 'title', placeholder: t('editor.subtopic'), maxLength: 500, isRequired: true }];
  return (
    <ul className="mt-1 space-y-0.5 pl-6">
      {topic.subtopics.map((subtopic, index) => {
        const key = `subtopic:${subtopic.id}`;
        const neighbour = topic.subtopics[index + 1] ?? topic.subtopics[index - 1];
        return (
          <li key={subtopic.id} className="flex items-center gap-1">
            <span aria-hidden className="text-zinc-400">
              {t('editor.bullet')}
            </span>
            <EditableText
              className="min-w-40 flex-1 text-[13px]"
              label={t('editor.subtopic')}
              maxLength={500}
              focusKey={key}
              value={subtopic.title}
              onCommit={async (title, isOutdated) =>
                actions.save({ updateSubtopic: { id: subtopic.id, title } }, isOutdated)
              }
            />
            <IconButton
              size="sm"
              label={t('editor.moveSubtopicUp')}
              data-focus={`${key}:up`}
              disabled={index === 0}
              onClick={() => {
                actions.saveAndFocus({ moveSubtopic: { id: subtopic.id, direction: 'UP' } }, [`${key}:up`, key]);
              }}
            >
              <ArrowUp size={13} />
            </IconButton>
            <IconButton
              size="sm"
              label={t('editor.moveSubtopicDown')}
              data-focus={`${key}:down`}
              disabled={index === topic.subtopics.length - 1}
              onClick={() => {
                actions.saveAndFocus({ moveSubtopic: { id: subtopic.id, direction: 'DOWN' } }, [`${key}:down`, key]);
              }}
            >
              <ArrowDown size={13} />
            </IconButton>
            <IconButton
              size="sm"
              label={t('editor.deleteSubtopic')}
              onClick={() => {
                actions.saveAndFocus({ deleteSubtopic: subtopic.id }, [
                  ...(neighbour === undefined ? [] : [`subtopic:${neighbour.id}`]),
                  newKey,
                ]);
              }}
            >
              <Trash2 size={13} />
            </IconButton>
          </li>
        );
      })}
      <li>
        <AddInline
          label={t('editor.addSubtopic')}
          focusKey={newKey}
          fields={fields}
          onAdd={({ title = '' }) => void actions.save({ addSubtopic: { topicId: topic.id, title } })}
        />
      </li>
    </ul>
  );
}

function TopicRow({ topic, isFirst, isLast, after, otherUnits, actions }: Readonly<TopicEditorProps>) {
  const t = useTranslations('syllabus');
  const key = `topic:${topic.id}`;
  const { id } = topic;
  return (
    <li className="rounded-lg border border-zinc-200 bg-zinc-50/60 p-2 [contain-intrinsic-size:auto_7rem] [content-visibility:auto] dark:border-zinc-800 dark:bg-zinc-950/40">
      <div className="flex flex-wrap items-center gap-1">
        <EditableText
          className="w-16"
          label={t('editor.number')}
          placeholder={t('editor.numberShort')}
          isRequired={false}
          maxLength={50}
          value={topic.number ?? ''}
          onCommit={async (number, isOutdated) => actions.save({ updateTopic: { id, number } }, isOutdated)}
        />
        <EditableText
          className="min-w-48 flex-1 font-medium"
          label={t('editor.topicTitle')}
          maxLength={500}
          focusKey={key}
          value={topic.title}
          onCommit={async (title, isOutdated) => actions.save({ updateTopic: { id, title } }, isOutdated)}
        />
        <div className="flex items-center">
          <IconButton
            size="sm"
            label={t('editor.moveTopicUp')}
            data-focus={`${key}:up`}
            disabled={isFirst}
            onClick={() => {
              actions.saveAndFocus({ moveTopic: { id, direction: 'UP' } }, [`${key}:up`, key]);
            }}
          >
            <ArrowUp size={14} />
          </IconButton>
          <IconButton
            size="sm"
            label={t('editor.moveTopicDown')}
            data-focus={`${key}:down`}
            disabled={isLast}
            onClick={() => {
              actions.saveAndFocus({ moveTopic: { id, direction: 'DOWN' } }, [`${key}:down`, key]);
            }}
          >
            <ArrowDown size={14} />
          </IconButton>
          {otherUnits.length > 0 && (
            <MoveToUnit
              units={otherUnits}
              onMove={(unitId) => {
                // The unit it goes to may not have its rows drawn: then its own name is where it is looked for.
                actions.saveAndFocus({ moveTopicToUnit: { id, unitId } }, [key, `unit:${unitId}`]);
              }}
            />
          )}
          <IconButton
            size="sm"
            label={t('editor.deleteTopic')}
            onClick={() => void actions.deleteTopic(topic, [after])}
          >
            <Trash2 size={14} />
          </IconButton>
        </div>
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-2 pl-1">
        <span className="text-[12px] text-zinc-500">{t('editor.group')}</span>
        <EditableText
          className="min-w-40 flex-1 text-[13px]"
          label={t('editor.group')}
          placeholder={t('editor.groupNone')}
          isRequired={false}
          maxLength={500}
          value={topic.group ?? ''}
          onCommit={async (group, isOutdated) => actions.save({ updateTopic: { id, group } }, isOutdated)}
        />
        {topic.addedByHand && <Badge tone="blue">{t('editor.addedByYou')}</Badge>}
      </div>
      <Subtopics topic={topic} actions={actions} />
    </li>
  );
}

/** One topic. Drawn again only when something of it changed. */
export const TopicEditor = memo(TopicRow);
