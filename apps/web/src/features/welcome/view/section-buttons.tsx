'use client';

import { useTranslations } from 'next-intl';

import { SECTIONS, useCurrentSection } from '../viewmodel/use-welcome-view-model';

import { sectionScroll } from './section-scroll';

interface SectionButtonsProps {
  /** For each button. */
  readonly className: string;
  onChoose?(): void;
}

/** One button for each part of the page. */
export function SectionButtons(props: Readonly<SectionButtonsProps>) {
  const t = useTranslations('welcome');
  const current = useCurrentSection();
  return SECTIONS.map((id) => (
    <button
      key={id}
      type="button"
      onClick={() => {
        props.onChoose?.();
        sectionScroll.to(id);
      }}
      aria-current={current === id ? 'true' : undefined}
      className={props.className}
    >
      {t(id)}
    </button>
  ));
}
