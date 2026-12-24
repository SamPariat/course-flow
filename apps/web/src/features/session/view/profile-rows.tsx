'use client';

import { useTranslations } from 'next-intl';
import { useId } from 'react';

import { Select } from '@/shared/ui/select';
import { TextInput } from '@/shared/ui/text-input';

import { useErrorWords } from '../viewmodel/use-error-words';
import { useProfile } from '../viewmodel/use-profile';

import { SettingRow } from './setting-row';

const HOURS = ['midnight', 'am1', 'am2', 'am3', 'am4', 'am5', 'am6'] as const;

/** Name, time zone and when the study day ends. Each is saved as soon as it is changed. */
export function ProfileRows() {
  const t = useTranslations('session.settings');
  const words = useErrorWords();
  const errorId = useId();
  const { form, save, timeZones, isSaving, isSaved, errorCode } = useProfile();
  return (
    <form
      noValidate
      className="divide-y divide-zinc-800"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <form.Field name="displayName">
        {(field) => {
          const error = words.field(field.state.meta.errors);
          return (
            <SettingRow label={t('nameLabel')} isWide>
              <div className="w-full sm:w-80">
                <TextInput
                  aria-label={t('nameLabel')}
                  aria-invalid={error !== undefined}
                  aria-describedby={error === undefined ? undefined : errorId}
                  className="h-9 w-full text-[13.5px]"
                  placeholder={t('namePlaceholder')}
                  autoComplete="name"
                  translate="no"
                  value={field.state.value}
                  onChange={(event) => {
                    field.handleChange(event.target.value);
                  }}
                  onBlur={save}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') event.currentTarget.blur();
                  }}
                />
                {error !== undefined && (
                  <p id={errorId} role="alert" className="mt-1 text-[12.5px] text-bad">
                    {error}
                  </p>
                )}
              </div>
            </SettingRow>
          );
        }}
      </form.Field>
      <form.Field name="timeZone">
        {(field) => (
          <SettingRow label={t('zoneLabel')} isWide>
            <Select
              aria-label={t('zoneLabel')}
              className="w-full sm:w-80"
              isContent
              value={field.state.value}
              options={timeZones.map((zone) => ({ value: zone, label: zone }))}
              onChange={(zone) => {
                field.handleChange(zone);
                save();
              }}
            />
          </SettingRow>
        )}
      </form.Field>
      <form.Field name="dayEndsHour">
        {(field) => (
          <SettingRow label={t('dayLabel')} hint={t('dayHint')}>
            <Select
              aria-label={t('dayLabel')}
              className="w-auto"
              isSizedToOptions
              value={String(field.state.value)}
              options={HOURS.map((hour, index) => ({ value: String(index), label: t(hour) }))}
              onChange={(index) => {
                field.handleChange(Number(index));
                save();
              }}
            />
          </SettingRow>
        )}
      </form.Field>
      <div>
        <p role="status" className="py-2 text-[12.5px] text-zinc-500 empty:hidden">
          {isSaving ? t('saving') : isSaved && t('saved')}
        </p>
        {/* Read out, and no more: the save ran by itself, and the person may be typing elsewhere by now. */}
        {errorCode !== undefined && (
          <p role="alert" className="text-[12.5px] text-bad">
            {words.of(errorCode)}
          </p>
        )}
      </div>
    </form>
  );
}
