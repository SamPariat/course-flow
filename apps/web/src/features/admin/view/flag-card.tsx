'use client';

import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';

import type { useFeatureFlags } from '@/features/feature-flags/viewmodel/use-feature-flags';
import { usePeopleList } from '@/features/people/viewmodel/use-people-list';
import { Button } from '@/shared/ui/button';
import { SearchField } from '@/shared/ui/search-field';
import { SectionCard } from '@/shared/ui/section-card';
import { Select } from '@/shared/ui/select';
import { Switch } from '@/shared/ui/switch';

/** A select speaks in text. */
const VALUES = { on: 'true', off: 'false' };

type FlagsModel = ReturnType<typeof useFeatureFlags>;

interface FlagCardProps {
  readonly flag: NonNullable<FlagsModel['flags']>[number];
  readonly model: FlagsModel;
}

/** One switch and the people for whom it is different. */
export function FlagCard({ flag, model }: Readonly<FlagCardProps>) {
  const t = useTranslations('admin');
  const name = t(`switches.names.${flag.name}`);
  const isBusy = model.pendingName === flag.name;

  return (
    <SectionCard
      title={name}
      action={
        <Switch
          label={t('switches.toggle', { name })}
          checked={flag.enabled}
          disabled={isBusy}
          onChange={(isOn) => {
            model.set(flag.name, isOn);
          }}
        />
      }
      isSpaced
    >
      <p className="hint">{flag.enabled ? t('switches.on') : t('switches.off')}</p>
      <div>
        <h3 className="label">{t('switches.exceptions')}</h3>
        {flag.exceptions.length === 0 && <p className="hint">{t('switches.none')}</p>}
        <ul>
          {flag.exceptions.map(({ person, enabled }) => (
            <li key={person.id} className="flex flex-wrap items-center gap-2">
              <span className="min-w-40 flex-1 break-words">
                <span translate="no" className="block text-[13px] text-zinc-100">
                  {person.displayName}
                </span>
                <span translate="no" className="block text-[12px] text-zinc-500">
                  {person.email}
                </span>
              </span>
              <span className="hint">{enabled ? t('switches.valueOn') : t('switches.valueOff')}</span>
              <Switch
                label={t('switches.exceptionSwitch', { name, person: person.displayName })}
                checked={enabled}
                disabled={isBusy}
                onChange={(isOn) => {
                  model.setException(flag.name, person.id, isOn);
                }}
              />
              <Button
                size="sm"
                variant="ghost"
                aria-label={t('switches.removeFor', { name: person.displayName })}
                disabled={isBusy}
                onClick={() => {
                  model.removeException(flag.name, person.id);
                }}
              >
                {t('switches.remove')}
              </Button>
            </li>
          ))}
        </ul>
      </div>
      <AddException flag={flag} model={model} />
    </SectionCard>
  );
}

/** Closed until asked for, so that nine cards do not each show a form. */
function AddException(props: Readonly<FlagCardProps>) {
  const [isOpen, setIsOpen] = useState(false);
  const t = useTranslations('admin');
  const name = t(`switches.names.${props.flag.name}`);
  if (!isOpen) {
    return (
      <Button
        size="sm"
        aria-label={t('switches.addTo', { name })}
        onClick={() => {
          setIsOpen(true);
        }}
      >
        {t('switches.add')}
      </Button>
    );
  }
  return <ExceptionForm {...props} />;
}

function ExceptionForm({ flag, model }: Readonly<FlagCardProps>) {
  const t = useTranslations('admin');
  const list = usePeopleList();
  const personRef = useRef<HTMLButtonElement>(null);
  const [personId, setPersonId] = useState('');
  const [isOn, setIsOn] = useState(!flag.enabled);
  const name = t(`switches.names.${flag.name}`);
  const already = new Set(flag.exceptions.map(({ person }) => person.id));
  const choices = list.people.filter(({ id }) => !already.has(id));
  const chosen = choices.some(({ id }) => id === personId) ? personId : '';

  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (chosen === '') return;
        model.setException(flag.name, chosen, isOn);
        setPersonId('');
        // The button that was pressed is disabled again: the next thing to do is choose who else.
        personRef.current?.focus();
      }}
    >
      <SearchField
        // eslint-disable-next-line jsx-a11y-x/no-autofocus -- Opened by the person, who wants to type here next.
        autoFocus
        label={t('switches.search', { name })}
        value={list.search}
        onChange={(text) => {
          list.setSearch(text);
        }}
      />
      <Select
        ref={personRef}
        aria-label={t('switches.person')}
        className="max-w-full min-w-48 flex-1"
        placeholder={t('switches.choosePerson')}
        isContent
        isSizedToOptions
        value={chosen}
        options={choices.map((person) => ({ value: person.id, label: `${person.displayName} (${person.email})` }))}
        onChange={setPersonId}
      />
      <Select
        aria-label={t('switches.value')}
        className="w-auto"
        isSizedToOptions
        value={isOn ? VALUES.on : VALUES.off}
        options={[
          { value: VALUES.on, label: t('switches.valueOn') },
          { value: VALUES.off, label: t('switches.valueOff') },
        ]}
        onChange={(next) => {
          setIsOn(next === VALUES.on);
        }}
      />
      <Button type="submit" variant="primary" disabled={chosen === '' || model.pendingName === flag.name}>
        {t('switches.add')}
      </Button>
    </form>
  );
}
