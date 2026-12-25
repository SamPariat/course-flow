'use client';

import { useTranslations } from 'next-intl';

import type { Flag } from '../viewmodel/syllabus-types';

/** The sentences for what there is to check. A note is somebody's own words. */
export function useFlagWords() {
  const t = useTranslations('syllabus');
  return (flag: Flag) => (flag.code === 'NOTE' ? (flag.text ?? '') : t(`flags.${flag.code}`));
}
