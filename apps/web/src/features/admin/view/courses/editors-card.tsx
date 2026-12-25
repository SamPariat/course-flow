'use client';

import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';

import { type Switches, useCourseEditors } from '@/features/courses/viewmodel/use-course-editors';
import { usePeopleList } from '@/features/people/viewmodel/use-people-list';
import { useErrorWords } from '@/features/session/viewmodel/use-error-words';
import { Button } from '@/shared/ui/button';
import { Checkbox } from '@/shared/ui/checkbox';
import { useConfirm } from '@/shared/ui/confirm';
import { SearchField } from '@/shared/ui/search-field';
import { SectionCard } from '@/shared/ui/section-card';
import { Select } from '@/shared/ui/select';
import { Spinner } from '@/shared/ui/spinner';
import { Switch } from '@/shared/ui/switch';

import { TroubleNote } from './trouble-note';

const NAMES = ['material', 'tests', 'grades'] as const;

type Model = ReturnType<typeof useCourseEditors>;

export function EditorsCard({ courseId }: { readonly courseId: string }) {
  const t = useTranslations('courses');
  const words = useErrorWords();
  const shouldGoOn = useConfirm();
  const model = useCourseEditors(courseId);
  const personRef = useRef<HTMLButtonElement>(null);

  const didChange = async (person: { readonly id: string; readonly displayName: string }, switches: Switches) => {
    const isRemoving = NAMES.every((name) => !switches[name]);
    if (isRemoving) {
      const isYes = await shouldGoOn({
        title: t('editors.removeTitle', { name: person.displayName }),
        message: t('editors.removeBody'),
        confirmLabel: t('editors.removeConfirm'),
        danger: true,
      });
      if (!isYes) return false;
    }
    const sent = await model.set(person.id, switches);
    if (isRemoving && sent.outcome === 'saved') personRef.current?.focus();
    return sent.outcome === 'saved';
  };

  return (
    <SectionCard title={t('editors.title')} isSpaced>
      <p className="hint">{t('editors.owner')}</p>
      <TroubleNote trouble={model.trouble} />
      {model.errorCode !== undefined && (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="text-[12.5px] text-bad">
            {words.of(model.errorCode)}
          </p>
          <Button
            size="sm"
            onClick={() => {
              model.retry();
            }}
          >
            {t('retry')}
          </Button>
        </div>
      )}
      {model.isLoading && <Spinner />}
      {model.editors?.length === 0 && <p className="hint">{t('editors.none')}</p>}
      <ul>
        {model.editors?.map(({ person, ...switches }) => (
          <li key={person.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-1">
            <span translate="no" className="min-w-40 flex-1 wrap-anywhere">
              <span className="block text-[13px] text-zinc-100">{person.displayName}</span>
              <span className="block text-[12px] text-zinc-500">{person.email}</span>
            </span>
            {NAMES.map((name) => {
              const what = t(`editors.switches.${name}`);
              return (
                <span key={name} className="flex items-center gap-1">
                  <span aria-hidden className="hint">
                    {what}
                  </span>
                  {/* Not disabled while a change is under way: the focus stays, and a second change is not sent. */}
                  <Switch
                    label={t('editors.switchFor', { what, name: person.displayName })}
                    checked={switches[name]}
                    onChange={(isOn) => {
                      void didChange(person, {
                        material: switches.material,
                        tests: switches.tests,
                        grades: switches.grades,
                        [name]: isOn,
                      });
                    }}
                  />
                </span>
              );
            })}
          </li>
        ))}
      </ul>
      <AddEditor model={model} personRef={personRef} onAdd={didChange} />
    </SectionCard>
  );
}

interface AddEditorProps {
  readonly model: Model;
  readonly personRef: React.RefObject<HTMLButtonElement | null>;
  /** Whether it was saved. */
  onAdd(person: { readonly id: string; readonly displayName: string }, switches: Switches): Promise<boolean>;
}

function AddEditor({ model, personRef, onAdd }: Readonly<AddEditorProps>) {
  const t = useTranslations('courses');
  const list = usePeopleList();
  const [personId, setPersonId] = useState('');
  const [switches, setSwitches] = useState<Switches>({ material: true, tests: false, grades: false });
  const already = new Set(model.editors?.map(({ person }) => person.id));
  const choices = list.people.filter(({ id, role }) => role !== 'OWNER' && !already.has(id));
  const chosen = choices.find(({ id }) => id === personId);
  const hasOne = NAMES.some((name) => switches[name]);

  const add = async (person: NonNullable<typeof chosen>) => {
    // Whoever was chosen stays chosen until the answer says it was done.
    if (!(await onAdd(person, switches))) return;
    setPersonId('');
    // The button that was pressed is disabled again: the next thing to do is choose who else.
    personRef.current?.focus();
  };

  return (
    <form
      className="space-y-2 border-t border-zinc-800 pt-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (chosen !== undefined && hasOne) void add(chosen);
      }}
    >
      <h3 className="label">{t('editors.add')}</h3>
      <div className="flex flex-wrap items-center gap-2">
        <SearchField
          label={t('editors.search')}
          value={list.search}
          onChange={(text) => {
            list.setSearch(text);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.preventDefault();
          }}
        />
        <Select
          ref={personRef}
          aria-label={t('editors.person')}
          className="max-w-full min-w-48 flex-1"
          placeholder={t('editors.choose')}
          isContent
          isSizedToOptions
          value={chosen?.id ?? ''}
          options={choices.map((person) => ({ value: person.id, label: `${person.displayName} (${person.email})` }))}
          onChange={setPersonId}
        />
      </div>
      {list.hasMore && <p className="hint">{t('editors.searchForMore')}</p>}
      <fieldset>
        <legend className="label">{t('editors.may')}</legend>
        <div className="flex flex-wrap gap-x-4">
          {NAMES.map((name) => (
            <Checkbox
              key={name}
              label={t(`editors.switches.${name}`)}
              checked={switches[name]}
              onChange={(isOn) => {
                setSwitches((before) => ({ ...before, [name]: isOn }));
              }}
            />
          ))}
        </div>
      </fieldset>
      <Button type="submit" variant="primary" disabled={chosen === undefined || !hasOne || model.isPending}>
        {t('editors.send')}
      </Button>
    </form>
  );
}
