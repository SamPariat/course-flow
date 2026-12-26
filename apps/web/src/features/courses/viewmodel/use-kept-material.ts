'use client';

import { useState } from 'react';

import { useContainer } from '@/shared/providers/container-context';

export type { MaterialDraft } from '../model/material-draft';

/** What was being written in this course when its material was last left, if it was never saved. */
export function useKeptMaterial(courseId: string) {
  const { materialDrafts } = useContainer();
  // Read once: what is typed from here on is in the editor.
  const [kept] = useState(() => materialDrafts.latest(`${courseId} `));
  return kept;
}
