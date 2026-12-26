'use client';

import { useTranslations } from 'next-intl';

import { Segmented } from '@/shared/ui/segmented';

type Visibility = 'ASSIGNED' | 'EVERYONE';

interface VisibilityChoiceProps {
  readonly value: Visibility;
  onChange(value: Visibility): void;
}

const CHOICES = ['ASSIGNED', 'EVERYONE'] as const;

export function VisibilityChoice(props: Readonly<VisibilityChoiceProps>) {
  const { value } = props;
  const t = useTranslations('courses');
  return (
    <div>
      <span aria-hidden className="label">
        {t('form.visibility')}
      </span>
      <Segmented<Visibility>
        label={t('form.visibility')}
        value={value}
        options={CHOICES.map((choice) => ({ value: choice, label: t(`visibility.${choice}`) }))}
        onChange={(next) => {
          props.onChange(next);
        }}
      />
    </div>
  );
}
